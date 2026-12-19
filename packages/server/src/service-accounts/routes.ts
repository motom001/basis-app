// From Ablago (motom001/dms), server/src/konten/konten-benutzer.routen.ts (system accounts, #673).
/**
 * JSON routes of the service accounts (#72) on the Web Fetch types (ADR 0001, decision 1). `undefined` = not mine.
 * Admins only.
 *
 * - `GET  {prefix}`              `{ summary, accounts }`, packages first
 * - `GET  {prefix}/:id`          one account (the id URL-encoded, for example `package%3Aorg.example.notes`)
 * - `POST {prefix}/:id/pause`    pause it; the app stops the package's code
 * - `POST {prefix}/:id/resume`   resume it (needs a fresh sign-in: 403 with `fresh: true`)
 * - `GET  {prefix}/:id/log`      what it did, newest first; `?before=<seq>&limit=<n>` (needs `log`)
 */
import type { Actor } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { type ServiceAccounts, serviceAccountsSummary } from "./service-accounts.js";
import { type Locale, type TextKey, text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

export interface ServiceAccountRoutesOptions {
  accounts: ServiceAccounts;
  /** Who is asking; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** For `/:id/log`; without it that route answers 404. */
  log?: AuditLog;
  /** The asker's language; default from `Accept-Language`. */
  locale?(request: Request): Locale;
  /** Default `/api/service-accounts`. */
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

export const localeOf = (request: Request): Locale =>
  (request.headers.get("accept-language") ?? "en").trim().toLowerCase().startsWith("de")
    ? "de"
    : "en";

const number = (v: string | null): number | undefined => {
  if (v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Refused("invalid");
  return n;
};

/** The routes as one `handle(request)`. */
export function serviceAccountRoutes(
  options: ServiceAccountRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = withoutSlash(options.prefix ?? "/api/service-accounts");
  const { accounts } = options;

  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/$/, "$1");
    const rest =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (rest === null) return undefined;
    const m = /^(?:\/([^/]+)(?:\/(pause|resume|log))?)?$/.exec(rest);
    if (!m) return undefined;
    const [, rawId, verb] = m;
    const method = request.method.toUpperCase();
    const want = verb === "pause" || verb === "resume" ? "POST" : "GET";
    const locale = (options.locale ?? localeOf)(request);
    const error = (status: number, key: TextKey, extra: Record<string, unknown> = {}) =>
      json({ error: text(locale, key), ...extra }, status);
    if (method !== want) return new Response(null, { status: 405, headers: { allow: want } });

    const actor = await options.authenticate(request);
    if (!actor) return error(401, "signInRequired");

    try {
      if (rawId === undefined) {
        const list = await accounts.list(actor);
        return json({ summary: serviceAccountsSummary(list), accounts: list });
      }
      let id: string;
      try {
        id = decodeURIComponent(rawId);
      } catch {
        return error(400, "invalidRequest");
      }
      if (verb === undefined) return json(await accounts.get(actor, id));
      if (verb === "pause") return json(await accounts.pause(actor, id));
      if (verb === "resume") return json(await accounts.resume(actor, id));
      // log
      if (!options.log) return error(404, "notFound");
      await accounts.get(actor, id);
      if (!actor.account) return error(403, "adminOnly");
      const before = number(url.searchParams.get("before"));
      const limit = number(url.searchParams.get("limit"));
      const entries = await options.log.read(
        actor.account,
        accounts.logQuery(id, {
          ...(before !== undefined ? { before } : {}),
          ...(limit !== undefined ? { limit } : {}),
        }),
      );
      return json({ entries });
    } catch (e) {
      if (e instanceof NotFresh) return error(403, "freshSignIn", { fresh: true });
      if (e instanceof Refused) {
        if (e.code === "forbidden") return error(403, "adminOnly");
        if (e.code === "not-found") return error(404, "notFound");
        if (e.code === "invalid") return error(400, "invalidRequest");
      }
      throw e;
    }
  };
}
