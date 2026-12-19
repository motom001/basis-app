// From Ablago (motom001/dms), server/src/mappen/mappen-papierkorb.routen.ts and werkbank/werkbank.routen.ts (data settings).
/**
 * JSON routes of the recycle bin (#34) on the Web Fetch types (ADR 0001, decision 1). `undefined` = not mine.
 *
 * - `GET    {prefix}`              own entries; `?all=1` (admins) everything, with `search`, `kind`, `deletedBy`,
 *                                  `since`, `until` (ms)
 * - `DELETE {prefix}`              empty own bin; `?all=1` (admins) the whole bin
 * - `GET    {prefix}/:id`          one entry (`?all=1` for admins)
 * - `POST   {prefix}/restore`      `{ ids, all? }`, each with its batch
 * - `POST   {prefix}/purge`        `{ ids, all? }`, delete for good, each with its batch
 * - `GET    {prefix}/settings`     admins: `{ retentionDays, count, oldest }`
 * - `PUT    {prefix}/settings`     admins: `{ retentionDays, confirm? }`
 * - `GET    {prefix}/me`           `{ emptyOnSignOut, retentionDays }`
 * - `PUT    {prefix}/me`           `{ emptyOnSignOut }`
 */
import type { BatchResult, RecycleBin } from "./recycle-bin.js";
import { text } from "./texts.js";
import { type Actor, RecycleBinError } from "./types.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

export interface RecycleBinRoutesOptions {
  bin: RecycleBin;
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/recycle-bin`. */
  prefix?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...signInHeaders(status) },
  });

const localeOf = (request: Request) =>
  (request.headers.get("accept-language") ?? "en").trim().toLowerCase().startsWith("de")
    ? "de"
    : "en";

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const b: unknown = await request.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {
    // falls through
  }
  throw new RecycleBinError(400, "invalidRequest");
}

const ids = (b: Record<string, unknown>): string[] => {
  if (!Array.isArray(b.ids) || !b.ids.every((x) => typeof x === "string"))
    throw new RecycleBinError(422, "nothingSelected");
  return b.ids;
};

const number = (v: string | null): number | undefined => {
  if (v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new RecycleBinError(400, "invalidRequest");
  return n;
};

/** The routes as one `handle(request)`. */
export function recycleBinRoutes(options: RecycleBinRoutesOptions) {
  const prefix = withoutSlash(options.prefix ?? "/api/recycle-bin");
  const { bin } = options;

  async function route(request: Request, rest: string, actor: Actor): Promise<Response> {
    const url = new URL(request.url);
    const all = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
    const m = request.method;
    const locale = localeOf(request);
    const batch = (r: BatchResult) => ({
      done: r.done,
      failed: r.failed.map((f) => ({ ...f, error: text(locale, f.key, f.values) })),
    });
    const admin = () => {
      if (actor.role !== "admin") throw new RecycleBinError(403, "adminOnly");
    };

    if (rest === "") {
      if (m === "GET") {
        const q = url.searchParams;
        const list = await bin.list(actor, {
          all,
          ...(q.get("search") ? { search: q.get("search")! } : {}),
          ...(q.get("kind") ? { kind: q.get("kind")! } : {}),
          ...(q.get("deletedBy") ? { deletedBy: q.get("deletedBy")! } : {}),
          ...(number(q.get("since")) !== undefined ? { since: number(q.get("since"))! } : {}),
          ...(number(q.get("until")) !== undefined ? { until: number(q.get("until"))! } : {}),
        });
        return json({ retentionDays: await bin.retentionDays(), entries: list });
      }
      if (m === "DELETE") return json({ purged: await bin.empty(actor, { all }) });
    }
    if (rest === "/restore" && m === "POST") {
      const b = await body(request);
      return json(batch(await bin.restore(ids(b), actor, { all: b.all === true })));
    }
    if (rest === "/purge" && m === "POST") {
      const b = await body(request);
      return json(batch(await bin.purge(ids(b), actor, { all: b.all === true })));
    }
    if (rest === "/settings") {
      admin();
      if (m === "GET") {
        const s = await bin.summary();
        return json({ retentionDays: s.retentionDays, count: s.count, oldest: s.oldest });
      }
      if (m === "PUT") {
        const b = await body(request);
        return json(
          await bin.setRetentionDays(b.retentionDays, actor, { confirm: b.confirm === true }),
        );
      }
    }
    if (rest === "/me") {
      if (m === "GET")
        return json({
          emptyOnSignOut: await bin.emptyOnSignOut(actor.id),
          retentionDays: await bin.retentionDays(),
        });
      if (m === "PUT") {
        const b = await body(request);
        return json({ emptyOnSignOut: await bin.setEmptyOnSignOut(actor.id, b.emptyOnSignOut) });
      }
    }
    const one = /^\/([^/]+)$/.exec(rest);
    if (one && m === "GET") return json(await bin.get(decodeURIComponent(one[1]!), actor, { all }));
    throw new RecycleBinError(404, "notFound");
  }

  return {
    async handle(request: Request): Promise<Response | undefined> {
      const path = new URL(request.url).pathname;
      if (path !== prefix && !path.startsWith(`${prefix}/`)) return undefined;
      const locale = localeOf(request);
      try {
        const actor = await options.authenticate(request);
        if (!actor) throw new RecycleBinError(401, "signInRequired");
        return await route(request, withoutSlash(path.slice(prefix.length)), actor);
      } catch (error) {
        if (!(error instanceof RecycleBinError)) throw error;
        return json(
          {
            error: text(locale, error.key, error.values),
            ...(error.code ? { code: error.code } : {}),
            ...error.values,
          },
          error.status,
        );
      }
    },
  };
}
