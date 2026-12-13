// From Ablago (motom001/dms), server/src/wartung/wartung.routen.ts (maintenance mode part).
import {
  type Actor,
  type Maintenance,
  MaintenanceError,
  type SwitchOnInput,
} from "./maintenance.js";
import { type Locale, type TextKey, localeOf, text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";

export interface MaintenanceRoutesOptions {
  /** Who is asking; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** The asker's session, which stays when all others are signed out; default none. */
  sessionId?(request: Request): string | null | Promise<string | null>;
  /** The asker's language; default from `Accept-Language`. */
  locale?(request: Request): Locale;
  /** Prefix of the admin routes; default `/api/maintenance`. */
  prefix?: string;
}

/**
 * The JSON routes of maintenance mode, on Web `Request` → `Response` (ADR 0001). Returns
 * undefined for requests that are not its own.
 *
 * - `GET  /api/status` (the maintenance's `statusPath`): public status, no sign-in needed
 * - `GET  {prefix}`: full state (admins)
 * - `POST {prefix}/on`: switch on, body `{ text, start, leadMinutes, end, lockNow }` (admins)
 * - `POST {prefix}/now`: "Sign everyone out now" (admins)
 * - `POST {prefix}/off`: switch off (admins)
 */
export function maintenanceRoutes(
  maintenance: Maintenance,
  options: MaintenanceRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/maintenance").replace(/\/$/, "");
  const localeFor = options.locale ?? localeOf;

  return async (request) => {
    const path = new URL(request.url).pathname.replace(/(.)\/$/, "$1");
    const method = request.method.toUpperCase();
    const locale = localeFor(request);

    if (path === maintenance.statusPath) {
      if (method !== "GET" && method !== "HEAD") return notAllowed("GET, HEAD");
      await maintenance.check();
      const status = maintenance.status();
      return json(status, 200, status.maintenance === "active" ? maintenance.retryAfter() : null);
    }

    const sub =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (sub === null) return undefined;
    const allowed: Record<string, string> = {
      "": "GET",
      "/on": "POST",
      "/now": "POST",
      "/off": "POST",
    };
    const allow = allowed[sub];
    if (!allow) return undefined;
    if (method !== allow) return notAllowed(allow);

    const actor = await options.authenticate(request);
    if (!actor) return error(401, "signInRequired", locale);
    if (!maintenance.isAdmin(actor)) return error(403, "adminsOnly", locale);
    const sessionId = (await options.sessionId?.(request)) ?? null;

    try {
      if (sub === "") {
        await maintenance.check();
        return json({ ...maintenance.state, ...maintenance.status() });
      }
      if (sub === "/now") return json(await maintenance.activateNow(actor, sessionId));
      if (sub === "/off") return json(await maintenance.switchOff(actor));
      let body: SwitchOnInput;
      try {
        const raw = await request.text();
        body = raw.trim() ? (JSON.parse(raw) as SwitchOnInput) : {};
      } catch {
        return error(400, "invalidJson", locale);
      }
      if (typeof body !== "object" || body === null) return error(400, "invalidJson", locale);
      return json(await maintenance.switchOn(body, actor, sessionId));
    } catch (e) {
      if (e instanceof MaintenanceError) return error(e.status, e.key, locale);
      throw e;
    }
  };
}

function json(body: unknown, status = 200, retryAfter: number | null = null): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (retryAfter !== null) headers["retry-after"] = String(retryAfter);
  Object.assign(headers, signInHeaders(status));
  return new Response(JSON.stringify(body), { status, headers });
}

function error(status: number, key: TextKey, locale: Locale): Response {
  return json({ error: key, message: text(locale, key) }, status);
}

function notAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { allow } });
}
