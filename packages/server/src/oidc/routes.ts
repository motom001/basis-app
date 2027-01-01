// From Ablago (motom001/dms), server/src/anmeldung/anmeldung.routen.ts (anbieterRouten, sign-out at the provider).
import { type Actor, isAdmin } from "../accounts/accounts.js";
import type { AdminAreas } from "../accounts/admin-areas.js";
import type { RequestInfo } from "../http/node.js";
import { html, layout } from "../pages/html.js";
import type { Session } from "../store/types.js";
import { type FailureCode, OidcError } from "./id-token.js";
import { type Oidc, failureCode } from "./oidc.js";
import { PRESETS } from "./presets.js";
import { type Locale, type TextKey, localeOf, text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { normalBase, withinBase } from "../pages/respond.js";

export interface OidcRoutesOptions {
  /** Who is asking, for the admin routes; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** The installation's name on the page after a failed sign-in. */
  site: string;
  /** The public address of the app (`https://app.example.org`); default the request's origin. */
  baseUrl?: string;
  /**
   * Admin rights per Workbench area: with it, only full administration saves the settings. The provider decides who
   * signs in as whom and may give the admin role, so saving reaches every account.
   */
  adminAreas?: Pick<AdminAreas, "isFull">;
  /** Prefix of the admin routes; default `/api/oidc`. */
  prefix?: string;
  /** The path the sign-in pages are served under (#160), as `PageOptions.base`; default none. */
  base?: string;
  /** The asker's language; default from `Accept-Language`. */
  locale?(request: Request): Locale;
  /** For `POST /signin/provider/signout`: the session of the request and how to end it. */
  session?(request: Request): Promise<Session | null>;
  signOut?(session: Session): Promise<void>;
  /** Session length of the cookie in seconds; default 30 days (as the sign-in pages). */
  maxAgeSeconds?: number;
}

export const START_PATH = "/signin/provider";
export const CALLBACK_PATH = "/signin/provider/callback";
export const SIGNOUT_PATH = "/signin/provider/signout";
/** Carries a pending second step from the provider to `/signin/code`. */
export const PENDING_COOKIE = "bas_pending";
const BINDING_COOKIE = "bas_oidc";
const MARKER_COOKIE = "bas_oidc_signed_in";
const CSP =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'";

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

function cookie(name: string, value: string, path: string, maxAge: number, https: boolean) {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

/** A path on this site, never another site (`//evil`, `/\evil`). */
function localPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\"))
    return "/";
  return value.slice(0, 500);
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

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
}

/**
 * The routes of the provider sign-in, on Web `Request` → `Response` (ADR 0001); undefined for requests that are
 * not its own.
 *
 * - `GET  /signin/provider?next=/path`: start, redirects to the provider; with `&fresh=1` the provider must ask
 *   again (fresh sign-in, #42), and the new session replaces the request's session
 * - `GET  /signin/provider/callback`: back from the provider; session cookie and redirect, the app's second
 *   factor for whoever has one (`/signin/code`), or a page with a fixed sentence
 * - `POST /signin/provider/signout`: signs out, and at the provider when switched on
 * - `GET  {prefix}`: settings, redirect URI, post-logout URI and presets (admins)
 * - `PUT  {prefix}`: save settings (full administration, fresh sign-in, JSON); without a fresh one 403 `not-fresh`
 * - `POST {prefix}/test`: "Test connection" (admins)
 */
export function oidcRoutes(
  oidc: Oidc,
  options: OidcRoutesOptions,
): (request: Request, info?: RequestInfo) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/oidc").replace(/\/$/u, "");
  const localeFor = options.locale ?? localeOf;
  const maxAge = options.maxAgeSeconds ?? 30 * 24 * 3600;
  const mount = normalBase(options.base);

  return async (request, info) => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/$/u, "$1");
    // The provider's pages live under `mount`; the admin routes under `prefix` stay where they are.
    const inside = withinBase(path, mount);
    const method = request.method.toUpperCase();
    const locale = localeFor(request);
    const base = (options.baseUrl ?? info?.origin ?? url.origin).replace(/\/$/u, "");
    const https = info?.https ?? base.startsWith("https:");
    const redirectUri = `${base}${mount}${CALLBACK_PATH}`;
    const postLogoutUri = `${base}/`;
    const sessionCookie = (value: string, age: number) =>
      cookie(https ? "__Host-bas_session" : "bas_session", value, "/", age, https);
    const failed = (code: FailureCode, cookies: string[]) => {
      const body = html`<h1>${text(locale, "failedTitle")}</h1>
        <p class="ba-notice ba-notice--bad" role="alert">
          ${text(locale, `failure.${code}` as TextKey, { app: options.site })}
        </p>
        <p><a class="ba-button" href="${mount}/signin">${text(locale, "backToSignIn")}</a></p>`;
      const headers = new Headers({
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": CSP,
        "x-content-type-options": "nosniff",
        "referrer-policy": "same-origin",
      });
      for (const c of cookies) headers.append("set-cookie", c);
      return new Response(
        layout(locale, text(locale, "failedTitle"), options.site, body, { base: mount }),
        {
          status: 400,
          headers,
        },
      );
    };

    if (inside === START_PATH) {
      if (method !== "GET") return undefined;
      try {
        const s = await oidc.start(redirectUri, localPath(url.searchParams.get("next")), {
          reauth: url.searchParams.get("fresh") === "1",
        });
        return redirect(s.url, [
          cookie(BINDING_COOKIE, s.binding, `${mount}${START_PATH}`, 600, https),
        ]);
      } catch (e) {
        if (!(e instanceof OidcError)) throw e;
        return failed(failureCode(e), []);
      }
    }

    if (inside === CALLBACK_PATH) {
      if (method !== "GET") return undefined;
      const clear = cookie(BINDING_COOKIE, "", `${mount}${START_PATH}`, 0, https);
      const query = Object.fromEntries(url.searchParams);
      try {
        const r = await oidc.complete(query, readCookie(request, BINDING_COOKIE), {
          address: info?.address ?? "unknown",
          userAgent: request.headers.get("user-agent") ?? "",
        });
        // A fresh sign-in starts a new (fresh) session: the one it replaces ends.
        if (r.reauth && options.session && options.signOut) {
          const old = await options.session(request);
          if (old && old.id !== r.session?.id) await options.signOut(old);
        }
        // The second factor of the app comes next, on the page that asks for it after a password too.
        if (r.pending !== undefined)
          return redirect(`${mount}/signin/code?next=${encodeURIComponent(r.next)}`, [
            clear,
            cookie(PENDING_COOKIE, r.pending, `${mount}/signin`, 300, https),
            cookie(MARKER_COOKIE, "1", "/", maxAge, https),
          ]);
        return redirect(r.next, [
          clear,
          sessionCookie(r.token, maxAge),
          cookie(MARKER_COOKIE, "1", "/", maxAge, https),
        ]);
      } catch (e) {
        return failed(failureCode(e), [clear]);
      }
    }

    if (inside === SIGNOUT_PATH) {
      if (!options.session || !options.signOut) return undefined;
      if (method !== "POST") return undefined;
      const origin = request.headers.get("origin");
      const site = request.headers.get("sec-fetch-site");
      if (origin !== null ? origin !== new URL(base).origin : site === "cross-site")
        return json({}, 403);
      const session = await options.session(request);
      if (session) await options.signOut(session);
      const after = await afterSignOut(oidc, request, {
        base,
        https,
        signInPath: `${mount}/signin`,
      });
      return redirect(after.location, [sessionCookie("", 0), ...after.cookies]);
    }

    const sub =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (sub !== "" && sub !== "/test") return undefined;
    const allow = sub === "" ? ["GET", "PUT"] : ["POST"];
    if (!allow.includes(method))
      return new Response(null, { status: 405, headers: { allow: allow.join(", ") } });

    const actor = await options.authenticate(request);
    if (!actor) return error(401, "signInRequired", locale);
    if (!isAdmin(actor)) return error(403, "adminsOnly", locale);
    const page = async () => ({
      ...(await oidc.view()),
      redirectUri,
      postLogoutUri,
      presets: PRESETS.map((p) => ({ ...p, guide: text(locale, p.guide) })),
    });
    try {
      if (sub === "/test") {
        const r = await oidc.test();
        return json({
          ...r,
          message: text(locale, "testWorks", {
            issuer: r.issuer,
            keys: r.keys,
            logout: text(locale, r.logout ? "testLogout" : "testNoLogout"),
          }),
        });
      }
      if (method === "GET") return json(await page());
      if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
        return error(415, "invalidJson", locale);
      if (options.adminAreas && !(await options.adminAreas.isFull(actor)))
        return error(403, "fullAdminOnly", locale);
      if (!actor.account || !actor.fresh) return error(403, "notFresh", locale, {}, "not-fresh");
      let body: unknown;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return error(400, "invalidJson", locale);
      }
      if (typeof body !== "object" || body === null) return error(400, "invalidJson", locale);
      await oidc.save(body, actor);
      return json(await page());
    } catch (e) {
      if (e instanceof OidcError) return error(e.status, e.key, locale, e.values);
      throw e;
    }
  };
}

function error(
  status: number,
  key: TextKey,
  locale: Locale,
  values: Record<string, string | number> = {},
  code?: string,
): Response {
  return json(
    { error: key, message: text(locale, key, values), ...(code ? { code } : {}) },
    status,
  );
}

/**
 * After a sign-out (#39): where to send the person, and the cookie that forgets the provider sign-in. Whoever
 * signed in through the provider goes to its sign-out (RP-initiated logout) when "sign out at the provider too"
 * is on and the provider offers it, then back to `{base}/`; everyone else to `/signin`. The sign-in pages
 * (`PageOptions.provider`) and `POST /signin/provider/signout` both use it; the session itself the caller ends.
 */
export async function afterSignOut(
  oidc: Oidc,
  request: Request,
  at: { base: string; https: boolean; signInPath?: string },
): Promise<{ location: string; cookies: string[] }> {
  const base = at.base.replace(/\/$/u, "");
  const atProvider =
    readCookie(request, MARKER_COOKIE) === "1" ? await oidc.logoutUrl(`${base}/`) : null;
  return {
    location: atProvider ?? at.signInPath ?? "/signin",
    cookies: [cookie(MARKER_COOKIE, "", "/", 0, at.https)],
  };
}
