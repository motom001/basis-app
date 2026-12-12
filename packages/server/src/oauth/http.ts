import { OAuthError, type OAuthServer } from "./server.js";

/**
 * The OAuth endpoints as a Web `Request` → `Response` handler (ADR 0001, decision 1): any framework and the
 * node adapter can call it. Answers `null` for every other path. The consent page and the connected apps are
 * pages of their own (#23, #24).
 *
 *   GET  /.well-known/oauth-protected-resource[/mcp]   RFC 9728
 *   GET  /.well-known/oauth-authorization-server       RFC 8414
 *   POST /oauth/register                               RFC 7591 (JSON)
 *   GET  /oauth/authorize                              code with PKCE, then the consent page
 *   POST /oauth/token                                  form encoded
 *   POST /oauth/revoke                                 RFC 7009
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Access-Control-Max-Age": "600",
};
const MAX_BODY = 16 * 1024;

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extra,
    },
  });
}

function oauthError(status: number, error: string, description: string): Response {
  return json(status, { error, error_description: description });
}

/** The body as text, or null when it is larger than the limit. */
async function text(req: Request): Promise<string | null> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return null;
  const body = await req.text();
  return body.length > MAX_BODY ? null : body;
}

/** A form body; JSON with string values is taken too, as some apps send it. */
async function form(req: Request): Promise<URLSearchParams | null> {
  const type = req.headers.get("content-type") ?? "";
  const body = await text(req);
  if (body === null) return null;
  if (type.startsWith("application/x-www-form-urlencoded")) return new URLSearchParams(body);
  if (type.startsWith("application/json")) {
    try {
      const data = JSON.parse(body) as Record<string, unknown>;
      return new URLSearchParams(
        Object.entries(data).flatMap(([k, v]) =>
          typeof v === "string" ? [[k, v] as [string, string]] : [],
        ),
      );
    } catch {
      return null;
    }
  }
  return null;
}

/** client_id and secret from `Authorization: Basic …` (RFC 6749 2.3.1). */
export function basicAuth(req: Request): { id: string; secret: string } | undefined {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return undefined;
  const decoded = Buffer.from(auth.slice(6).trim(), "base64").toString("utf8");
  const at = decoded.indexOf(":");
  if (at < 0) return undefined;
  try {
    return {
      id: decodeURIComponent(decoded.slice(0, at)),
      secret: decodeURIComponent(decoded.slice(at + 1)),
    };
  } catch {
    return undefined;
  }
}

/** The bearer token of a request, or null. */
export function bearerOf(req: Request): string | null {
  const auth = req.headers.get("authorization");
  const match = auth ? /^Bearer\s+(\S+)$/iu.exec(auth) : null;
  return match?.[1] ?? null;
}

/** The 401 an MCP endpoint answers without a valid token: it tells the app where to sign in. */
export function unauthorized(oauth: OAuthServer, invalid = false): Response {
  return json(
    401,
    { error: invalid ? "invalid_token" : "unauthorized" },
    { "WWW-Authenticate": oauth.challenge(invalid ? "invalid_token" : undefined) },
  );
}

/** The 403 for a token without the scope a tool needs (step-up, MCP authorization 2025-11-25). */
export function insufficientScope(oauth: OAuthServer, needed: readonly string[]): Response {
  return json(
    403,
    { error: "insufficient_scope" },
    { "WWW-Authenticate": oauth.challenge("insufficient_scope", needed) },
  );
}

export function oauthRoutes(oauth: OAuthServer): (req: Request) => Promise<Response | null> {
  const resourcePath = new URL(oauth.resource).pathname;
  return async (req) => {
    const url = new URL(req.url);
    const path = url.pathname;
    const open = path.startsWith("/.well-known/oauth-") || path.startsWith("/oauth/");
    const own = [
      "/.well-known/oauth-protected-resource",
      `/.well-known/oauth-protected-resource${resourcePath}`,
      "/.well-known/oauth-authorization-server",
      "/oauth/register",
      "/oauth/authorize",
      "/oauth/token",
      "/oauth/revoke",
    ];
    if (!open || !own.includes(path)) return null;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (
      path === "/.well-known/oauth-protected-resource" ||
      path === `/.well-known/oauth-protected-resource${resourcePath}`
    ) {
      return json(200, oauth.resourceMetadata(), { "Cache-Control": "max-age=300" });
    }
    if (path === "/.well-known/oauth-authorization-server") {
      return json(200, oauth.metadata(), { "Cache-Control": "max-age=300" });
    }
    if (path === "/oauth/register") {
      if (req.method !== "POST") return oauthError(405, "invalid_request", "POST only");
      const body = await text(req);
      let data: unknown;
      try {
        data = body === null ? undefined : JSON.parse(body);
      } catch {
        data = undefined;
      }
      if (data === undefined) return oauthError(400, "invalid_client_metadata", "Send JSON");
      try {
        return json(201, await oauth.register(data));
      } catch (error) {
        if (!(error instanceof OAuthError)) throw error;
        return oauthError(error.status, error.error, error.description);
      }
    }
    if (path === "/oauth/authorize") {
      if (req.method !== "GET") return new Response("GET only", { status: 405 });
      try {
        const { redirect } = await oauth.authorize(url.searchParams);
        return new Response(null, {
          status: 302,
          headers: { Location: redirect, "Cache-Control": "no-store" },
        });
      } catch (error) {
        if (!(error instanceof OAuthError)) throw error;
        // Never redirect to an address that is not known: a plain page instead.
        return new Response(error.description, {
          status: 400,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
    }
    if (path === "/oauth/token") {
      if (req.method !== "POST") return oauthError(405, "invalid_request", "POST only");
      const params = await form(req);
      if (!params) return oauthError(400, "invalid_request", "Send a form");
      const answer = await oauth.token(params, basicAuth(req));
      if (!answer.ok) {
        return json(
          answer.status,
          { error: answer.error, error_description: answer.description },
          answer.status === 401 ? { "WWW-Authenticate": 'Basic realm="oauth"' } : {},
        );
      }
      return json(200, answer.body, { Pragma: "no-cache" });
    }
    if (path === "/oauth/revoke") {
      if (req.method !== "POST") return oauthError(405, "invalid_request", "POST only");
      const params = await form(req);
      if (!params) return oauthError(400, "invalid_request", "Send a form");
      const answer = await oauth.revoke(params, basicAuth(req));
      if (!answer.ok) return oauthError(answer.status, answer.error, "Unknown app or wrong secret");
      return new Response(null, { status: 200, headers: { ...CORS, "Cache-Control": "no-store" } });
    }
    // Other paths, such as the consent page (`/oauth/consent`), belong to other handlers.
    return null;
  };
}

/** The form reader of the token endpoint, for handlers in front of it (single sign-on, #32). */
export const readForm = form;
