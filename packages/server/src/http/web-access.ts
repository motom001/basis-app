import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { type Locale, pickLocale, text } from "../pages/texts.js";
import type { SettingsRepo } from "../store/types.js";
import { type Gateways, isPrivate, normalizeAddress, ownGateways } from "./address.js";
import { signInHeaders } from "./sign-in.js";
import type { Handler, RequestInfo } from "./node.js";

/**
 * Web interface from the local network only (#301). An admin chooses whether the web interface (Workbench,
 * account pages, sign-in) answers everyone or only the local network, while what AI assistants and other apps
 * need from outside stays reachable: the MCP endpoint, the OAuth metadata, registration, token, revocation and
 * the provider's keys and userinfo (`OUTSIDE_PATHS`).
 *
 * "Local" is the client address the server already believes (`RequestInfo.address`: `X-Forwarded-For` only
 * from trusted proxies, `address.ts`): loopback, link-local, home networks and IPv6 ULA, **but never a gateway
 * of the server's own networks**. In some Docker setups requests from the internet arrive with the gateway's
 * address; counting it as local would open the interface to everyone. A reverse proxy on the host itself is
 * named in `TRUST_PROXY` so the real address comes through. `TRUST_PROXY=true` lets anyone forge their address:
 * do not combine it with "local network only".
 *
 * Note for people: approving a new AI assistant opens the sign-in and consent pages in the person's own
 * browser. With "local network only" that works from home (or through a VPN into it) only; connections already
 * approved keep working from anywhere.
 */
export type WebAccessMode = "everywhere" | "local";

const SETTING = "http.web-access";

/** What stays reachable from outside, also with "local network only". */
export const OUTSIDE_PATHS: readonly string[] = [
  "/mcp",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-authorization-server",
  "/.well-known/openid-configuration",
  "/oauth/register",
  "/oauth/token",
  "/oauth/revoke",
  "/oauth/jwks",
  "/oauth/userinfo",
];

/** The path itself or below it (`/mcp`, `/mcp/…`; `/.well-known/oauth-protected-resource/mcp`). */
export function reachableFromOutside(
  path: string,
  open: readonly string[] = OUTSIDE_PATHS,
): boolean {
  return open.some((p) => path === p || path.startsWith(`${p}/`));
}

/** A client in the local network: private, and not a gateway of the server's own networks. */
export function isLocalClient(address: string, gateways: Gateways = ownGateways): boolean {
  const a = normalizeAddress(address);
  return isPrivate(a) && !gateways.has(a);
}

export class WebAccess {
  private cached: WebAccessMode | null = null;

  constructor(
    private readonly settings: SettingsRepo,
    private readonly log: AuditLog,
    private readonly gateways: Gateways = ownGateways,
  ) {}

  async mode(): Promise<WebAccessMode> {
    if (this.cached === null)
      this.cached =
        (await this.settings.get<WebAccessMode>(SETTING)) === "local" ? "local" : "everywhere";
    return this.cached;
  }

  isLocal(address: string): boolean {
    return isLocalClient(address, this.gateways);
  }

  /**
   * Switches the mode: admins with a fresh sign-in. "local" is refused from outside the local network
   * (`Refused("self")`), so nobody locks themselves out.
   */
  async set(actor: Actor, mode: WebAccessMode, from: RequestInfo): Promise<WebAccessMode> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    if (mode !== "everywhere" && mode !== "local") throw new Refused("invalid");
    if (mode === "local" && !this.isLocal(from.address)) throw new Refused("self");
    const before = await this.mode();
    await this.settings.set(SETTING, mode);
    this.cached = mode;
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "http.web-access",
      target: null,
      result: "ok",
      details: { before, after: mode },
    });
    return mode;
  }
}

const PAGE: Record<Locale, { title: string; body: string }> = {
  en: {
    title: "Only in the local network",
    body: "This web interface can only be opened from the local network. AI assistants that are already connected keep working.",
  },
  de: {
    title: "Nur im lokalen Netz",
    body: "Diese Weboberfläche lässt sich nur aus dem lokalen Netz öffnen. Bereits verbundene KI-Assistenten arbeiten weiter.",
  },
};

/**
 * Put it first in `chain(…)`: with "local network only" it answers every request from outside with 403, except
 * `OUTSIDE_PATHS` (and `open`, if given); otherwise it passes (null).
 */
export function webAccessGuard(
  access: WebAccess,
  options: { open?: readonly string[] } = {},
): Handler {
  const open = options.open ?? OUTSIDE_PATHS;
  return async (request, info) => {
    if ((await access.mode()) !== "local") return null;
    if (access.isLocal(info.address)) return null;
    if (reachableFromOutside(new URL(request.url).pathname, open)) return null;
    const locale = pickLocale(undefined, request.headers.get("accept-language"));
    const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
    const headers = { "cache-control": "no-store", "x-robots-tag": "noindex" };
    if (wantsJson)
      return new Response(JSON.stringify({ error: PAGE[locale].body, code: "local-only" }), {
        status: 403,
        headers: { ...headers, "content-type": "application/json; charset=utf-8" },
      });
    const { title, body } = PAGE[locale];
    return new Response(
      `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p></body></html>`,
      {
        status: 403,
        headers: {
          ...headers,
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
        },
      },
    );
  };
}

export interface WebAccessAnswer {
  mode: WebAccessMode;
  /** Is this request from the local network? Only then can "local" be chosen. */
  local: boolean;
}

/**
 * `GET {path}` → `WebAccessAnswer`; `PUT {path}` `{ mode }` (admins, fresh sign-in; "local" only from the local
 * network, else 409 `self`). Default path `/api/web-access`.
 */
export function webAccessRoutes(options: {
  access: WebAccess;
  authenticate(request: Request): Promise<Actor | null>;
  path?: string;
}): Handler {
  const path = options.path ?? "/api/web-access";
  return async (request, info) => {
    if (new URL(request.url).pathname !== path) return null;
    const actor = await options.authenticate(request);
    const locale = pickLocale(actor?.account?.locale, request.headers.get("accept-language"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
          ...signInHeaders(status),
        },
      });
    const fail = (status: number, code: string, key: Parameters<typeof text>[1]) =>
      json({ error: text(locale, key), code }, status);
    if (!actor?.account || actor.via !== "session") return fail(401, "sign-in", "api.sign-in");
    if (!isAdmin(actor)) return fail(403, "forbidden", "api.forbidden");
    const answer = async (): Promise<WebAccessAnswer> => ({
      mode: await options.access.mode(),
      local: options.access.isLocal(info.address),
    });
    try {
      if (request.method === "GET") return json(await answer());
      if (request.method !== "PUT") return fail(404, "not-found", "api.not-found");
      if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
        return fail(415, "invalid", "api.invalid");
      const body = (await request.json().catch(() => null)) as { mode?: unknown } | null;
      await options.access.set(actor, body?.mode as WebAccessMode, info);
      return json(await answer());
    } catch (error) {
      if (error instanceof NotFresh) return fail(403, "not-fresh", "api.not-fresh");
      if (error instanceof Forbidden) return fail(403, "forbidden", "api.forbidden");
      if (error instanceof Refused && error.code === "self")
        return fail(409, "self", "api.web-access-self");
      if (error instanceof Refused) return fail(400, "invalid", "api.invalid");
      throw error;
    }
  };
}
