// From Ablago (motom001/dms), server/src/werkbank/verschluesselung.routen.ts and server/src/notfall/notfall.routen.ts.
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { MIN_LENGTH } from "../signin/password-policy.js";
import { type Safe, button, html, layout, notice } from "../pages/html.js";
import type { EmergencyAccess, EmergencyAccount } from "./emergency.js";
import { type Encryption, EncryptionError } from "./encryption.js";
import { type TrustedPeople, TrustedPeopleError } from "./trusted-people.js";
import { type Locale, type TextKey, localeFrom, localeOf, text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";

export interface EncryptionRoutesOptions {
  /** Who is asking; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** The emergency code at `/emergency`; without it that page is not served. */
  emergency?: EmergencyAccess;
  /**
   * The client address after the proxy rules, when the routes are called without `RequestInfo` (the second
   * argument, as `nodeListener` passes it). Without either, the emergency page answers "home network only".
   */
  clientAddress?(request: Request): string;
  /** The asker's language; default the account's language, else `Accept-Language`. */
  locale?(request: Request, actor: Actor | null): Locale;
  /** Prefix of the admin routes; default `/api/encryption`. */
  prefix?: string;
  /** Path of the emergency page; default `/emergency`. */
  emergencyPath?: string;
  /** Name of the app on pages and in texts; default "basis-app". */
  app?: string;
  /** Trusted people on the emergency sheet (#350); without them `{prefix}/trusted-people` is not served. */
  trustedPeople?: TrustedPeople;
}

/**
 * The JSON routes of the Workbench page "Encryption" (admins) and the emergency page, on Web `Request` →
 * `Response` (ADR 0001). Returns undefined for requests that are not its own.
 *
 * - `GET  {prefix}`: state, fingerprint, volume, check word, kinds with counts, issues, emergency sheet, notice
 * - `POST {prefix}/key`: create a key (no restart)
 * - `POST {prefix}/change`: change the key, body `{ "confirm": true }`
 * - `GET  {prefix}/sheet`: the emergency sheet as PDF, in the asker's language, with a new emergency code
 * - `PUT  {prefix}/emergency`: `{ "internet": boolean }` – the emergency code also from the internet
 * - `GET  {prefix}/trusted-people`: trusted people, the limit, mail set up?, sheet out of date? (#350)
 * - `POST {prefix}/trusted-people`: `{ name, email, note }`; `PUT`/`DELETE {prefix}/trusted-people/:id`
 * - `GET/POST /emergency`: the page for the emergency code (no script needed)
 */
export function encryptionRoutes(
  encryption: Encryption,
  options: EncryptionRoutesOptions,
): (request: Request, info?: { address: string }) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/encryption").replace(/\/$/u, "");
  const emergencyPath = options.emergencyPath ?? "/emergency";
  const app = options.app ?? "basis-app";
  const localeFor = (request: Request, actor: Actor | null): Locale =>
    options.locale?.(request, actor) ??
    (actor?.account?.locale ? localeFrom(actor.account.locale) : localeOf(request));
  const t = (locale: Locale, key: TextKey, values: Record<string, string | number> = {}) =>
    text(locale, key, { app, ...values });

  const error = (status: number, key: TextKey, locale: Locale, values = {}) =>
    json({ error: key, message: t(locale, key, values) }, status);

  return async (request, info) => {
    const path = new URL(request.url).pathname.replace(/(.)\/$/u, "$1");
    const method = request.method.toUpperCase();

    if (path === emergencyPath) {
      if (!options.emergency) return undefined;
      if (method !== "GET" && method !== "POST") return notAllowed("GET, POST");
      const address = info?.address ?? options.clientAddress?.(request) ?? "";
      return emergencyPage(request, method, address, options.emergency, localeOf(request));
    }

    const sub =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (sub === null) return undefined;
    const allowed: Record<string, string> = {
      "": "GET",
      "/key": "POST",
      "/change": "POST",
      "/sheet": "GET",
      "/emergency": "PUT",
    };
    const trusted = options.trustedPeople;
    const one = /^\/trusted-people\/([\w-]{1,100})$/u.exec(sub);
    const allow =
      allowed[sub] ??
      (trusted && sub === "/trusted-people" ? "GET, POST" : undefined) ??
      (trusted && one ? "PUT, DELETE" : undefined);
    if (!allow) return undefined;
    if (!allow.split(", ").includes(method)) return notAllowed(allow);
    const actor = await options.authenticate(request);
    const locale = localeFor(request, actor);
    if (!actor) return error(401, "signInRequired", locale);
    // The emergency sheet never opens while an admin is signed in as another person (#347).
    if (actor.account !== null && actor.signedInBy) return error(403, "signedInAs", locale);
    if (!isAdmin(actor)) return error(403, "adminsOnly", locale);
    const actorId = actor.account?.id ?? null;

    try {
      // The key, the sheet and the emergency setting open everything: only after a fresh sign-in (#42).
      // Reading the trusted people needs none; adding, changing and removing them does.
      if (sub !== "" && !(sub === "/trusted-people" && method === "GET")) requireFresh(actor);
      if (sub === "") {
        return json({
          ...(await encryption.status(locale)),
          ...(options.emergency ? { emergency: await options.emergency.setting() } : {}),
        });
      }
      if (sub === "/key") {
        await encryption.create(actorId);
        return json(await encryption.status(locale));
      }
      if (trusted && (sub === "/trusted-people" || one)) {
        if (method === "GET") return json(await trusted.state(actor));
        if (method === "DELETE") return json(await trusted.remove(actor, one![1]!));
        const input = await readJson(request);
        if (input === undefined) return error(400, "invalidJson", locale);
        return method === "POST"
          ? json(await trusted.add(actor, input), 201)
          : json(await trusted.change(actor, one![1]!, input));
      }
      if (sub === "/sheet") {
        const pdf = await encryption.sheet(
          { id: actorId, name: actor.account?.name ?? "system" },
          locale,
          trusted ? { trusted: await trusted.forSheet() } : {},
        );
        await trusted?.sheetPrinted();
        const name = locale === "de" ? "notfallblatt.pdf" : "emergency-sheet.pdf";
        return new Response(new Uint8Array(pdf), {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${name}"`,
            "cache-control": "no-store",
          },
        });
      }
      const body = await readJson(request);
      if (body === undefined) return error(400, "invalidJson", locale);
      if (sub === "/change") {
        if (body.confirm !== true) return error(400, "confirmChange", locale);
        return json(await encryption.changeKey(actorId));
      }
      if (!options.emergency) return undefined;
      return json(await options.emergency.setInternet(actor, body.internet === true));
    } catch (e) {
      if (e instanceof NotFresh) return error(403, "freshSignIn", locale);
      if (e instanceof EncryptionError) return error(e.status, e.key, locale, e.values);
      if (e instanceof TrustedPeopleError) return error(e.status, e.key, locale, e.values);
      throw e;
    }
  };

  async function emergencyPage(
    request: Request,
    method: string,
    address: string,
    emergency: EmergencyAccess,
    locale: Locale,
  ): Promise<Response> {
    const page = (status: number, body: Safe) =>
      new Response(layout(locale, t(locale, "emergencyTitle"), app, body), {
        status,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy":
            "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
          "x-frame-options": "DENY",
          "referrer-policy": "same-origin",
        },
      });
    const title = html`<h1>${t(locale, "emergencyTitle")}</h1>`;
    const codeForm = (message?: Safe) =>
      page(
        message ? 400 : 200,
        html`${title}
          <p>${t(locale, "emergencyLead")}</p>
          ${message}
          <form method="post" action="${emergencyPath}">
            <label class="bas-field"
              >${t(locale, "emergencyCode")}<input
                name="code"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                required
                autofocus
            /></label>
            <div class="ba-button-row">${button(t(locale, "emergencyNext"), "primary")}</div>
          </form>`,
      );
    const accountForm = (code: string, accounts: EmergencyAccount[], message?: Safe) =>
      page(
        message ? 400 : 200,
        html`${title}
          <p>${t(locale, "emergencyAccount")}</p>
          ${message}
          <form method="post" action="${emergencyPath}">
            <input type="hidden" name="code" value="${code}" />
            ${accounts.map(
              (a, i) =>
                html`<label class="bas-check"
                  ><input
                    type="radio"
                    name="account"
                    value="${a.id}"
                    ${i === 0 ? html`checked` : ""}
                    required
                  />${a.name} (${a.email})</label
                >`,
            )}
            <label class="bas-field"
              >${t(locale, "emergencyPassword")}<input
                name="password"
                type="password"
                autocomplete="new-password"
                minlength="${MIN_LENGTH}"
                required
            /></label>
            <label class="bas-field"
              >${t(locale, "emergencyRepeat")}<input
                name="repeat"
                type="password"
                autocomplete="new-password"
                required
            /></label>
            <p class="bas-muted">${t(locale, "emergencyEffects")}</p>
            <div class="ba-button-row">${button(t(locale, "emergencySubmit"), "primary")}</div>
          </form>`,
      );
    const refusal = (e: EncryptionError) => notice("bad", t(locale, e.key, e.values));

    if (!(await emergency.allowed(request, address)))
      return page(403, html`${title}${notice("warn", t(locale, "emergencyHome"))}`);
    if (method === "GET") return codeForm();
    if (!sameOrigin(request)) return codeForm(notice("bad", t(locale, "emergencyForeign")));
    const form = new URLSearchParams(await request.text());
    const code = form.get("code") ?? "";
    try {
      if (!form.has("account"))
        return accountForm(code, await emergency.check(request, address, code));
      const password = form.get("password") ?? "";
      if (password !== (form.get("repeat") ?? "")) {
        const accounts = await emergency.check(request, address, code);
        return accountForm(code, accounts, notice("bad", t(locale, "emergencyMismatch")));
      }
      const account = await emergency.redeem(request, address, {
        code,
        account: form.get("account"),
        password,
      });
      return page(
        200,
        html`${title}${notice("good", t(locale, "emergencyDone", { email: account.email }))}
          <p>
            <a class="ba-button ba-button--primary" href="/signin"
              ><span class="ba-button__label">${t(locale, "emergencySignIn")}</span></a
            >
          </p>`,
      );
    } catch (e) {
      if (!(e instanceof EncryptionError)) throw e;
      if (e.key === "emergencyWeak" || e.key === "emergencyAccountWrong") {
        const accounts = await emergency.check(request, address, code).catch(() => null);
        if (accounts) return accountForm(code, accounts, refusal(e));
      }
      return codeForm(refusal(e));
    }
  }
}

/** A form must come from this origin (or the browser sent no Origin at all). */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown> | undefined> {
  try {
    const raw = await request.text();
    const body: unknown = raw.trim() ? JSON.parse(raw) : {};
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });
}

function notAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { allow } });
}
