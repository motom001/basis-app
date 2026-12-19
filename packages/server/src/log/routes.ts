/**
 * JSON routes of the log (#27), on the Web Fetch types (ADR 0001). `undefined` = not mine.
 *
 * - `GET {prefix}?action=&actor=&target=&before=&limit=`  entries, newest first; admins see all, everyone else
 *   only their own; `before` (a `seq`) pages backwards
 * - `GET {prefix}/verify`                                admins: `{ ok, brokenAt }` from the hash chain
 * - `GET {prefix}/retention`, `PUT {prefix}/retention`  admins: `{ days }` (null = keep everything; fresh sign-in)
 */
import type { Actor } from "../accounts/accounts.js";
import { isAdmin } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { type Locale, pickLocale, text } from "../pages/texts.js";
import type { LogQuery } from "../store/types.js";
import type { AuditLog } from "./audit.js";
import { type LogRetention, MAX_RETENTION_DAYS, MIN_RETENTION_DAYS } from "./retention.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

export interface LogRoutesOptions {
  log: AuditLog;
  retention?: LogRetention;
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/log`. */
  prefix?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

export function logRoutes(
  options: LogRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = withoutSlash(options.prefix ?? "/api/log");
  const { log, retention } = options;
  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/+$/u, "$1");
    if (path !== prefix && !path.startsWith(`${prefix}/`)) return undefined;
    const actor = await options.authenticate(request);
    const locale: Locale = pickLocale(
      actor?.account?.locale,
      request.headers.get("accept-language"),
    );
    const fail = (status: number, code: string, key: Parameters<typeof text>[1]) =>
      json({ error: text(locale, key), code }, status);
    if (!actor?.account || actor.via !== "session") return fail(401, "sign-in", "api.sign-in");
    const rest = path.slice(prefix.length);
    const m = request.method;
    try {
      if (rest === "" && m === "GET") {
        const p = url.searchParams;
        const num = (k: string) => {
          const v = p.get(k);
          return v !== null && /^\d+$/u.test(v) ? Number(v) : undefined;
        };
        const q: LogQuery = {};
        for (const k of ["action", "actor", "target"] as const) {
          const v = p.get(k);
          if (v) q[k] = v.slice(0, 200);
        }
        const before = num("before");
        const limit = num("limit");
        if (before !== undefined) q.before = before;
        if (limit !== undefined) q.limit = limit;
        const entries = await log.read(actor.account, q);
        return json({ entries, mine: !isAdmin(actor) });
      }
      if (!isAdmin(actor)) return fail(403, "forbidden", "api.forbidden");
      if (rest === "/verify" && m === "GET") {
        const brokenAt = await log.verify();
        return json({ ok: brokenAt === null, brokenAt });
      }
      if (rest === "/retention" && retention) {
        if (m === "GET")
          return json({
            days: await retention.days(),
            min: MIN_RETENTION_DAYS,
            max: MAX_RETENTION_DAYS,
          });
        if (m === "PUT") {
          if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
            return fail(415, "json-only", "api.json-only");
          const b = (await request.json().catch(() => null)) as { days?: unknown } | null;
          const days = b?.days === null ? null : typeof b?.days === "number" ? b.days : NaN;
          return json({ days: await retention.setDays(actor, days) });
        }
      }
      return fail(404, "not-found", "api.not-found");
    } catch (error) {
      if (error instanceof NotFresh) return fail(403, "not-fresh", "api.not-fresh");
      if (error instanceof Refused)
        return error.code === "forbidden"
          ? fail(403, "forbidden", "api.forbidden")
          : fail(400, "invalid", "api.invalid");
      throw error;
    }
  };
}
