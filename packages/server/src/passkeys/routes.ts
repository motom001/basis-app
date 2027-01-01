// From Ablago (motom001/dms), server/src/anmeldung/anmeldung.routen.ts and server/src/konten/passkeys.ts.
import { type Actor, SignedInAs, isAdmin } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import type { Handler, RequestInfo } from "../http/node.js";
import { ASSETS, type Safe, button, html, layout, notice } from "../pages/html.js";
import { anySessionOf, freshSignIn, sessionCookieFor } from "../pages/routes.js";
import { pickLocale } from "../pages/texts.js";
import type { PasskeyAnswer, SignInFlow, SignInStep } from "../signin/flow.js";
import { Blocked } from "../signin/guard.js";
import { HashBusy } from "../signin/password-hash.js";
import type { Sessions } from "../signin/sessions.js";
import type { Account, Session } from "../store/types.js";
import { PASSKEY_NAME_MAX, PasskeyRefused, type PasskeyView, type Passkeys } from "./passkeys.js";
import { PASSKEY_SCRIPT } from "./script.js";
import { type Locale, type TextKey, text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { normalBase, withinBase } from "../pages/respond.js";
import { withoutSlash } from "../trim.js";

/**
 * Routes and pages of passkeys (#44). Add them to `chain(…)` next to `pageRoutes`.
 *
 * Pages (HTML, with the small script `/_basis/passkeys.js`):
 *
 *   GET  /signin/passkey               sign in with a passkey, without e-mail address and password
 *   POST /signin/passkey/second        second step after the password (the code page sends `pending` here)
 *   GET  /signin/passkey/fresh         fresh sign-in (#42) with a passkey instead of password and code
 *   GET  /account/passkeys             one's own passkeys: add (script), rename and remove (forms)
 *   POST /account/passkeys             rename or remove (`action`, `id`, `name`)
 *
 * JSON (prefix default `/api/passkeys`):
 *
 *   GET    {prefix}                         own passkeys, whether passkeys work here, the requirement state
 *   POST   {prefix}/register/options        options for `navigator.credentials.create()` (fresh sign-in)
 *   POST   {prefix}/register                `{ response, name }` → the new passkey
 *   PATCH  {prefix}/<id>                    `{ name }`
 *   DELETE {prefix}/<id>                    remove one (fresh sign-in)
 *   POST   {prefix}/signin/options          `{}` → `{ challenge, options }`
 *   POST   {prefix}/signin                  `{ challenge, response, next? }` → cookie and `{ next }`
 *   POST   {prefix}/second-step/options     `{ pending }`
 *   POST   {prefix}/second-step             `{ pending, challenge, response, next? }` → cookie and `{ next }`
 *   POST   {prefix}/fresh/options           for the signed-in session
 *   POST   {prefix}/fresh                   `{ challenge, response, next? }` → `{ next }`
 *   GET    {prefix}/accounts/<accountId>    an account's passkeys (admins)
 *   DELETE {prefix}/accounts/<accountId>    reset: remove all of them (admins, fresh sign-in)
 *   GET    {prefix}/requirement             the requirement per role
 *   PUT    {prefix}/requirement             `{ admin?, person? }` (admins, fresh sign-in)
 *
 * JSON is accepted only as `application/json` from the same origin; refusals answer `{ error, message }` with a
 * fixed sentence in the person's language.
 */

export interface PasskeyRoutesOptions {
  passkeys: Passkeys;
  flow: SignInFlow;
  sessions: Sessions;
  /** The name of the installation, shown on every page. */
  site: string;
  /** Path prefix of the JSON routes, default `/api/passkeys`. */
  prefix?: string;
  /** The path the sign-in pages are served under (#160), as `PageOptions.base`; default none. */
  base?: string;
  /** Where to go after sign-in when nothing else was asked for. Default `/`. */
  home?: string;
}

export const PASSKEY_SCRIPT_PATH = `${ASSETS}/passkeys.js`;

const CSP =
  "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const BODY_MAX = 32 * 1024;

const STATUS: Record<string, number> = {
  forbidden: 403,
  "not-found": 404,
  invalid: 400,
  conflict: 409,
  blocked: 429,
  "not-fresh": 403,
};

/** A path on this site, never another site. */
function localPath(value: unknown, fallback: string): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  )
    return fallback;
  return value;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function page(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    },
  });
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

/** True when the request comes from this site. */
function sameOrigin(req: Request, info: RequestInfo): boolean {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (origin === "null") return site === "same-origin";
  if (origin !== null) return origin === info.origin;
  return site === null || site === "same-origin" || site === "none";
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return null;
  const body = await req.text();
  if (body.length > BODY_MAX) return null;
  try {
    const value = JSON.parse(body || "{}") as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function readForm(req: Request): Promise<URLSearchParams> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/x-www-form-urlencoded"))
    return new URLSearchParams();
  const body = await req.text();
  return new URLSearchParams(body.length > 16_384 ? "" : body);
}

const answerOf = (body: Record<string, unknown>): PasskeyAnswer => ({
  challenge: typeof body.challenge === "string" ? body.challenge : "",
  response: body.response,
});

export function passkeyRoutes(options: PasskeyRoutesOptions): Handler {
  const { passkeys, flow, sessions, site } = options;
  const prefix = withoutSlash(options.prefix ?? "/api/passkeys");
  const home = options.home ?? "/";
  const b = normalBase(options.base);
  const t = (locale: Locale, key: TextKey, values: Record<string, string | number> = {}) =>
    text(locale, key, { app: site, ...values });
  const localeOf = (req: Request, account?: Account | null): Locale =>
    pickLocale(account?.locale, req.headers.get("accept-language"));

  /** A refusal as JSON with a fixed sentence. */
  const refusal = (locale: Locale, error: unknown): Response => {
    if (error instanceof Blocked) {
      const message =
        error.minutes === null
          ? t(locale, "error.blocked-forever")
          : t(locale, "error.blocked", { minutes: Math.max(1, error.minutes) });
      return json(429, { error: "blocked", message });
    }
    if (error instanceof HashBusy)
      return json(503, { error: "busy", message: t(locale, "error.busy") }, { "Retry-After": "5" });
    if (error instanceof PasskeyRefused) {
      const status = error.reason === "wrong" ? 401 : (STATUS[error.code] ?? 400);
      return json(status, {
        error: error.reason,
        message: t(locale, `error.${error.reason}`, error.values),
        ...(error.reason === "too-many" ? { count: error.values.count } : {}),
      });
    }
    if (error instanceof NotFresh)
      return json(403, { error: "not-fresh", message: t(locale, "error.not-fresh") });
    if (error instanceof SignedInAs)
      return json(403, { error: "signed-in-as", message: t(locale, "error.signed-in-as") });
    if (error instanceof Refused) {
      const status = STATUS[error.code] ?? 400;
      return json(status, {
        error: error.code,
        message: t(locale, status === 403 ? "error.forbidden" : "error.invalid"),
      });
    }
    throw error;
  };

  /** Texts for the script, so that it holds none itself. */
  const scriptTexts = (locale: Locale) =>
    html` data-msg-wait="${t(locale, "wait")}" data-msg-cancelled="${t(locale, "error.cancelled")}"
    data-msg-exists="${t(locale, "error.exists")}" data-msg-address="${t(locale, "error.address")}"
    data-msg-unsupported="${t(locale, "error.unsupported")}"`;
  const status = html`<p data-passkey-status hidden></p>`;
  const script = html`<script src="${b}${PASSKEY_SCRIPT_PATH}" defer></script>`;
  const show = (status: number, locale: Locale, title: TextKey, body: Safe) =>
    page(status, layout(locale, t(locale, title), site, html`${body}${script}`, { base: b }));

  const signInPage = (locale: Locale, next: string) =>
    show(
      200,
      locale,
      "signin.title",
      html`<h1>${t(locale, "signin.title")}</h1>
        <p class="bas-muted">${t(locale, "signin.lead")}</p>
        <form
          method="post"
          action="${b}/signin/passkey"
          data-passkey="signin"
          data-options="${prefix}/signin/options"
          data-verify="${prefix}/signin"
          ${scriptTexts(locale)}
        >
          <input type="hidden" name="next" value="${next}" />
          ${status}
          <div class="ba-button-row">${button(t(locale, "signin.button"), "primary")}</div>
        </form>
        <p>
          <a href="${b}/signin?next=${encodeURIComponent(next)}"
            >${t(locale, "signin.or-password")}</a
          >
        </p>`,
    );

  const secondPage = (locale: Locale, pending: string, next: string) =>
    show(
      200,
      locale,
      "second.title",
      html`<h1>${t(locale, "second.title")}</h1>
        <p class="bas-muted">${t(locale, "second.lead")}</p>
        <form
          method="post"
          action="${b}/signin/passkey/second"
          data-passkey="second-step"
          data-options="${prefix}/second-step/options"
          data-verify="${prefix}/second-step"
          ${scriptTexts(locale)}
        >
          <input type="hidden" name="pending" value="${pending}" />
          <input type="hidden" name="next" value="${next}" />
          ${status}
          <div class="ba-button-row">${button(t(locale, "second.button"), "primary")}</div>
        </form>
        <p>
          <a href="${b}/signin?next=${encodeURIComponent(next)}"
            >${t(locale, "signin.or-password")}</a
          >
        </p>`,
    );

  const freshPage = (locale: Locale, next: string) =>
    show(
      200,
      locale,
      "fresh.title",
      html`<h1>${t(locale, "fresh.title")}</h1>
        <p class="bas-muted">${t(locale, "fresh.lead")}</p>
        <form
          method="post"
          action="${b}/signin/passkey/fresh"
          data-passkey="fresh"
          data-options="${prefix}/fresh/options"
          data-verify="${prefix}/fresh"
          ${scriptTexts(locale)}
        >
          <input type="hidden" name="next" value="${next}" />
          ${status}
          <div class="ba-button-row">${button(t(locale, "fresh.button"), "primary")}</div>
        </form>
        <p>
          <a href="${b}/signin/fresh?next=${encodeURIComponent(next)}"
            >${t(locale, "fresh.or-password")}</a
          >
        </p>`,
    );

  const accountPage = async (
    locale: Locale,
    me: { account: Account; actor: Actor; session: Session },
    info: RequestInfo,
    message?: Safe,
    /** Where to go on once a passkey is there, when a page sent the person here for one. */
    next = "",
  ): Promise<Response> => {
    const list = await passkeys.list(me.actor, me.account.id, info.origin);
    const rp = passkeys.rp(info.origin);
    const date = (at: number) =>
      new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(at);
    const required = (await passkeys.requirement())[
      me.account.role === "admin" ? "admin" : "person"
    ];
    const state = await passkeys.state(me.account, me.session.createdAt);
    return show(
      200,
      locale,
      "account.title",
      html`<h1>${t(locale, "account.title")}</h1>
        <p class="bas-muted">${t(locale, "account.lead")}</p>
        ${message} ${state !== "ok" ? notice("warn", t(locale, "account.missing")) : ""}
        ${
          list.length
            ? html`<ul class="ba-entries">
                  ${list.map(
                    (p: PasskeyView) =>
                      html`<li class="ba-entry ba-card">
                        <div class="ba-entry__head">
                          <strong class="ba-entry__title">${p.name}</strong>
                          ${p.multiDevice ? html`<span class="bas-muted">${t(locale, "account.multi-device")}</span>` : ""}
                        </div>
                        <p class="ba-entry__sub">
                          ${t(locale, "account.since", { date: date(p.createdAt) })},
                          ${p.lastUsedAt === null ? t(locale, "account.never") : t(locale, "account.used", { date: date(p.lastUsedAt) })}
                        </p>
                        ${
                          p.fits
                            ? ""
                            : notice(
                                "warn",
                                rp
                                  ? t(locale, "account.not-fitting", { old: p.rpId, new: rp.rpId })
                                  : t(locale, "account.not-fitting-https", { old: p.rpId }),
                              )
                        }
                        <form method="post" action="${b}/account/passkeys">
                          <input type="hidden" name="id" value="${p.id}" />
                          <label class="bas-field"
                            >${t(locale, "account.name")}<input
                              name="name"
                              value="${p.name}"
                              maxlength="${PASSKEY_NAME_MAX}"
                          /></label>
                          <div class="ba-button-row">
                            ${button(t(locale, "account.rename"), "secondary", "action", "rename")}${button(t(locale, "account.remove"), "danger", "action", "remove")}
                          </div>
                        </form>
                      </li>`,
                  )}
                </ul>
                <p class="bas-muted">${t(locale, "account.remove-hint")}</p>`
            : html`<p>${t(locale, "account.none")}</p>`
        }
        ${
          rp
            ? html`<form
                method="post"
                action="${b}/account/passkeys"
                data-passkey="register"
                data-options="${prefix}/register/options"
                data-verify="${prefix}/register"
                ${scriptTexts(locale)}
              >
                ${next ? html`<input type="hidden" name="next" value="${next}" />` : ""}
                <h2>${t(locale, "account.add")}</h2>
                <label class="bas-field"
                  >${t(locale, "account.name")}<input
                    name="name"
                    maxlength="${PASSKEY_NAME_MAX}"
                    placeholder="${t(locale, "name.default", { nr: list.length + 1 })}"
                /></label>
                <p class="bas-muted">
                  ${t(locale, "account.name-hint")} ${t(locale, "account.flow")}
                </p>
                ${status}
                <div class="ba-button-row">${button(t(locale, "account.add"), "primary")}</div>
              </form>`
            : notice("info", t(locale, "error.https"))
        }
        ${required ? html`<p class="bas-muted">${t(locale, "account.required")}</p>` : ""}
        <p class="bas-muted">${t(locale, "account.lost")}</p>`,
    );
  };

  /** A finished sign-in as JSON: the cookie and where to go. */
  const signedIn = (
    locale: Locale,
    info: RequestInfo,
    result: SignInStep,
    next: string,
  ): Response => {
    if (result.status === "signed-in")
      return json(200, { next }, { "Set-Cookie": sessionCookieFor(info, result.token) });
    return json(401, { error: "wrong", message: t(locale, "error.wrong") });
  };

  const api = async (
    req: Request,
    info: RequestInfo,
    path: string,
    method: string,
  ): Promise<Response> => {
    const me = await anySessionOf(sessions, req, info);
    const locale = localeOf(req, me?.account);
    const write = method !== "GET";
    let body: Record<string, unknown> = {};
    if (write) {
      if (!sameOrigin(req, info))
        return json(403, { error: "foreign", message: t(locale, "error.foreign") });
      if (method !== "DELETE") {
        const read = await readJson(req);
        if (!read) return json(400, { error: "invalid", message: t(locale, "error.invalid") });
        body = read;
      }
    }
    const context = { address: info.address, userAgent: req.headers.get("user-agent") ?? "" };
    const rest = path.slice(prefix.length);
    try {
      // Without a session.
      if (rest === "/signin/options" && method === "POST")
        return json(200, await passkeys.beginSignIn(info.origin, info.address));
      if (rest === "/signin" && method === "POST") {
        const result = await passkeys.signIn(answerOf(body), context);
        return signedIn(locale, info, result, localPath(body.next, home));
      }
      if (rest === "/second-step/options" && method === "POST")
        return json(
          200,
          await passkeys.beginSecondStep(String(body.pending ?? ""), info.origin, info.address),
        );
      if (rest === "/second-step" && method === "POST") {
        const result = await flow.withPasskey(String(body.pending ?? ""), answerOf(body), context);
        return signedIn(locale, info, result, localPath(body.next, home));
      }
      if (!me)
        return json(
          401,
          { error: "signed-out", message: t(locale, "error.forbidden") },
          signInHeaders(401),
        );
      const { actor, account, session } = me;
      // Until a required passkey or second factor is there, only one's own passkeys are open.
      if (me.setUp.state === "missing" && /^\/(?:requirement|accounts)(?:\/|$)/u.test(rest))
        return json(403, { error: "set-up-first", message: t(locale, "error.set-up-first") });
      if (rest === "" && method === "GET") {
        return json(200, {
          available: passkeys.rp(info.origin) !== null,
          passkeys: await passkeys.list(actor, account.id, info.origin),
          state: await passkeys.state(account, session.createdAt),
        });
      }
      if (rest === "/fresh/options" && method === "POST")
        return json(200, await passkeys.beginFresh(actor, info.origin));
      if (rest === "/fresh" && method === "POST") {
        const ok = await flow.confirmFresh(session, "", "", context, answerOf(body));
        if (!ok) return json(401, { error: "wrong", message: t(locale, "error.wrong") });
        return json(200, { next: localPath(body.next, home) });
      }
      if (rest === "/register/options" && method === "POST")
        return json(200, { options: await passkeys.beginRegistration(actor, info.origin) });
      if (rest === "/register" && method === "POST") {
        const added = await passkeys.finishRegistration(actor, body.response, body.name);
        return json(200, {
          passkey: added,
          message: t(locale, "account.added", { name: added.name }),
          ...(body.next ? { next: localPath(body.next, home) } : {}),
        });
      }
      if (rest === "/requirement") {
        if (!isAdmin(actor) || !(await flow.managesProtection(actor)))
          return json(403, { error: "forbidden", message: t(locale, "error.forbidden") });
        const address = passkeys.requirementRp()?.origin ?? null;
        if (method === "GET")
          return json(200, {
            requirement: await passkeys.requirement(),
            address,
            own: await passkeys.fulfils(account.id),
          });
        if (method === "PUT") {
          const change = {
            ...(typeof body.admin === "boolean" ? { admin: body.admin } : {}),
            ...(typeof body.person === "boolean" ? { person: body.person } : {}),
          };
          return json(200, { requirement: await passkeys.setRequirement(actor, change), address });
        }
      }
      const other = /^\/accounts\/([\w-]{1,100})$/u.exec(rest);
      if (other) {
        if (!isAdmin(actor))
          return json(403, { error: "forbidden", message: t(locale, "error.forbidden") });
        if (method === "GET")
          return json(200, { passkeys: await passkeys.list(actor, other[1]!, info.origin) });
        if (method === "DELETE")
          return json(200, { removed: await passkeys.reset(actor, other[1]!) });
      }
      const one = /^\/([\w-]{1,100})$/u.exec(rest);
      if (one && method === "PATCH") {
        await passkeys.rename(actor, one[1]!, body.name);
        return json(200, { passkeys: await passkeys.list(actor, account.id, info.origin) });
      }
      if (one && method === "DELETE") {
        await passkeys.remove(actor, account.id, one[1]!);
        return json(200, { passkeys: await passkeys.list(actor, account.id, info.origin) });
      }
      return json(404, { error: "not-found", message: t(locale, "error.unknown") });
    } catch (error) {
      return refusal(locale, error);
    }
  };

  return async (req, info) => {
    const url = new URL(req.url);
    const full = url.pathname;
    const method = req.method;
    if (full === prefix || full.startsWith(`${prefix}/`)) return api(req, info, full, method);
    const path = withinBase(full, b);
    if (path === null) return null;
    if (path === PASSKEY_SCRIPT_PATH && method === "GET")
      return new Response(PASSKEY_SCRIPT, {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });

    const pages = [
      "/signin/passkey",
      "/signin/passkey/second",
      "/signin/passkey/fresh",
      "/account/passkeys",
    ];
    if (!pages.includes(path)) return null;
    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405 });
    const me = await anySessionOf(sessions, req, info);
    const locale = localeOf(req, me?.account);
    if (method === "POST" && !sameOrigin(req, info))
      return show(
        403,
        locale,
        "signin.title",
        html`<h1>${t(locale, "signin.title")}</h1>
          ${notice("bad", t(locale, "error.foreign"))}`,
      );
    if (path === "/signin/passkey") {
      const next = localPath(url.searchParams.get("next"), home);
      if (me) return redirect(next);
      return signInPage(locale, next);
    }
    if (path === "/signin/passkey/second") {
      // The code page sends the pending sign-in here; without one there is nothing to confirm.
      const form = method === "POST" ? await readForm(req) : new URLSearchParams();
      const pending = form.get("pending") ?? "";
      const next = localPath(form.get("next"), home);
      if (!pending) return redirect(`${b}/signin?next=${encodeURIComponent(next)}`);
      return secondPage(locale, pending, next);
    }
    if (path === "/signin/passkey/fresh") {
      const next = localPath(url.searchParams.get("next"), home);
      if (!me) return redirect(`${b}/signin?next=${encodeURIComponent(next)}`);
      return freshPage(locale, next);
    }
    // /account/passkeys
    if (!me) return redirect(`${b}/signin?next=${encodeURIComponent(b + path)}`);
    if (method === "GET")
      return accountPage(locale, me, info, undefined, localPath(url.searchParams.get("next"), ""));
    const form = await readForm(req);
    const id = form.get("id") ?? "";
    try {
      if (form.get("action") === "remove") {
        await passkeys.remove(me.actor, me.account.id, id);
        return accountPage(locale, me, info, notice("good", t(locale, "account.removed")));
      }
      await passkeys.rename(me.actor, id, form.get("name"));
      return accountPage(locale, me, info, notice("good", t(locale, "account.renamed")));
    } catch (error) {
      if (error instanceof NotFresh) return freshSignIn(path);
      if (error instanceof PasskeyRefused)
        return accountPage(
          locale,
          me,
          info,
          notice("bad", t(locale, `error.${error.reason}`, error.values)),
        );
      throw error;
    }
  };
}
