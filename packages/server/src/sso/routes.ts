import type { Actor } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { bearerOf, readForm } from "../oauth/http.js";
import type { OAuthServer } from "../oauth/server.js";
import type { IdentityProvider } from "./provider.js";
import { type Locale, type TextKey, localeFrom, localeOf, text } from "./texts.js";

type Handler = (request: Request) => Promise<Response | null | undefined>;

export interface SsoRoutesOptions {
  /** The OAuth server behind `oauthRoutes`, for reading a code before it is redeemed. */
  oauth: OAuthServer;
  /** The handler of the OAuth endpoints, `oauthRoutes(oauth)`; these routes stand in front of it. */
  oauthRoutes: Handler;
  /** Who is asking at the admin routes; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Prefix of the admin routes; default `/api/sso`. */
  prefix?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "600",
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extra,
    },
  });
}

/**
 * The identity provider on Web `Request` → `Response` (ADR 0001 decision 1). Put it in place of
 * `oauthRoutes(oauth)`: it answers its own paths and passes everything else on to the OAuth handler.
 *
 *   GET       /.well-known/openid-configuration   OpenID Connect Discovery 1.0
 *   GET       /oauth/jwks                         the public signing keys
 *   GET|POST  /oauth/userinfo                     the person's claims for an access token
 *   GET       /oauth/authorize                    keeps the nonce, then the OAuth handler
 *   POST      /oauth/token                        the OAuth handler, plus `id_token` for apps of this home
 *   GET       {prefix}                            admins: issuer, keys, fixed apps with their flag
 *   PUT       {prefix}/apps/{id}                  admins: `{ "homeApp": boolean }`
 *   POST      {prefix}/keys/rotate                admins: a new signing key
 */
export function ssoRoutes(
  idp: IdentityProvider,
  options: SsoRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/sso").replace(/\/$/u, "");
  const inner = async (request: Request) => (await options.oauthRoutes(request)) ?? undefined;
  const t = (locale: Locale, key: TextKey) => text(locale, key);

  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (path === "/.well-known/openid-configuration") {
      if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      return json(200, idp.discovery(), { ...CORS, "Cache-Control": "max-age=300" });
    }
    if (path === "/oauth/jwks") {
      if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      return json(200, await idp.jwks(), { ...CORS, "Cache-Control": "max-age=300" });
    }
    if (path === "/oauth/userinfo") {
      if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (method !== "GET" && method !== "POST") return json(405, { error: "invalid_request" });
      const answer = await idp.userinfo(bearerOf(request));
      if (!answer.ok) {
        return json(
          answer.status,
          { error: answer.error },
          { ...CORS, "WWW-Authenticate": `Bearer error="${answer.error}"` },
        );
      }
      return json(200, answer.claims, CORS);
    }
    if (path === "/oauth/authorize" && method === "GET") {
      const changed = await idp.beforeAuthorize(url.searchParams);
      if (!changed) return inner(request);
      const next = new URL(url);
      next.search = changed.toString();
      return inner(new Request(next, { headers: request.headers }));
    }
    if (path === "/oauth/token" && method === "POST") {
      const form = await readForm(request.clone());
      const code =
        form?.get("grant_type") === "authorization_code"
          ? await options.oauth.codeInfo(form.get("code") ?? "")
          : null;
      const res = await inner(request);
      if (!code || !res || res.status !== 200) return res;
      const body = (await res.clone().json()) as Record<string, unknown>;
      const idToken =
        typeof body.access_token === "string" ? await idp.idToken(code, body.access_token) : null;
      if (!idToken) return res;
      return new Response(JSON.stringify({ ...body, id_token: idToken }), {
        status: 200,
        headers: res.headers,
      });
    }

    const sub =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (sub === null) return inner(request);
    const appMatch = /^\/apps\/([^/]+)$/u.exec(sub);
    const route = sub === "" ? "view" : sub === "/keys/rotate" ? "rotate" : appMatch ? "app" : null;
    if (!route) return undefined;
    const want = route === "view" ? "GET" : route === "rotate" ? "POST" : "PUT";
    if (method !== want) return json(405, { error: "method" }, { Allow: want });

    const actor = await options.authenticate(request);
    const locale = actor?.account?.locale ? localeFrom(actor.account.locale) : localeOf(request);
    const fail = (status: number, key: TextKey) =>
      json(status, { error: key, message: t(locale, key) });
    if (!actor) return fail(401, "signInRequired");
    try {
      if (route === "view") {
        return json(200, {
          issuer: idp.issuer,
          discovery: `${idp.issuer}/.well-known/openid-configuration`,
          keys: await idp.keyInfo(actor),
          apps: await idp.apps(actor),
        });
      }
      if (route === "rotate") {
        await idp.rotateKey(actor);
        return json(200, { keys: await idp.keyInfo(actor) });
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return fail(400, "invalidJson");
      }
      const on = (body as { homeApp?: unknown } | null)?.homeApp;
      if (typeof on !== "boolean") return fail(400, "invalidJson");
      await idp.setHomeApp(actor, decodeURIComponent(appMatch![1]!), on);
      return json(200, { apps: await idp.apps(actor) });
    } catch (error) {
      if (error instanceof NotFresh) return fail(403, "freshSignIn");
      if (error instanceof Refused) {
        if (error.code === "not-found") return fail(404, "notFound");
        if (error.code === "invalid") return fail(400, "notFixed");
        return fail(403, "adminsOnly");
      }
      throw error;
    }
  };
}
