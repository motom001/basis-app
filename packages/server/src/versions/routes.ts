/**
 * JSON routes of the versions (#625) on the Web Fetch types (ADR 0001, decision 1). `undefined` = not mine.
 *
 * - `GET  {prefix}/deleted?kind=…`                   deleted items, of one or several kinds
 * - `GET  {prefix}/:kind/:item`                      `{ versions, state }`, newest first
 * - `GET  {prefix}/:kind/:item/compare?from=&to=`    `{ changes }`
 * - `GET  {prefix}/:kind/:item/:number`              what restoring would change: `{ changes, warnings, state }`
 * - `POST {prefix}/:kind/:item/:number/restore`      `{ state, confirmed? }`; answers with the new list, or with
 *                                                    409 and `question` when the app wants to ask first
 */
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";
import { text } from "./texts.js";
import { RestoreRefused, VersionsError, type VersionsActor } from "./types.js";
import type { Versions } from "./versions.js";

export interface VersionsRoutesOptions {
  versions: Versions;
  authenticate(request: Request): Promise<VersionsActor | null>;
  /** Default `/api/versions`. */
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

const localeOf = (request: Request) =>
  (request.headers.get("accept-language") ?? "en").trim().toLowerCase().startsWith("de")
    ? "de"
    : "en";

function part(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new VersionsError(400, "invalidRequest");
  }
}

const numberOf = (value: string | null | undefined): number => {
  if (!value || !/^\d{1,9}$/.test(value)) throw new VersionsError(400, "invalidRequest");
  return Number(value);
};

async function restoreBody(request: Request): Promise<{ state: string; confirmed: boolean }> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.state !== "string") throw new VersionsError(400, "invalidRequest");
  return { state: body.state, confirmed: body.confirmed === true };
}

/** The routes as one `handle(request)`. */
export function versionsRoutes(options: VersionsRoutesOptions) {
  const prefix = withoutSlash(options.prefix ?? "/api/versions");
  const { versions } = options;

  async function route(request: Request, rest: string, actor: VersionsActor): Promise<Response> {
    const query = new URL(request.url).searchParams;
    const locale = localeOf(request);
    const [kind = "", item, what, action, more] = rest.split("/").map(part);
    const get = request.method === "GET";
    if (get && kind === "deleted" && item === undefined) {
      const kinds = query.getAll("kind");
      return json({
        deleted: await versions.deleted(actor, kinds.length ? kinds : undefined, locale),
      });
    }
    if (item && more === undefined) {
      if (get && what === undefined) return json(await versions.list(kind, item, actor, locale));
      if (get && what === "compare" && action === undefined) {
        const [from, to] = [numberOf(query.get("from")), numberOf(query.get("to"))];
        return json({ changes: await versions.compare(kind, item, from, to, actor, locale) });
      }
      if (get && action === undefined)
        return json(await versions.preview(kind, item, numberOf(what), actor, locale));
      if (request.method === "POST" && action === "restore") {
        await versions.restore(kind, item, numberOf(what), actor, await restoreBody(request));
        return json(await versions.list(kind, item, actor, locale));
      }
    }
    throw new VersionsError(404, "notFound");
  }

  return {
    async handle(request: Request): Promise<Response | undefined> {
      const path = new URL(request.url).pathname;
      if (!path.startsWith(`${prefix}/`)) return undefined;
      try {
        const actor = await options.authenticate(request);
        if (!actor) throw new VersionsError(401, "signInRequired");
        return await route(request, withoutSlash(path.slice(prefix.length + 1)), actor);
      } catch (error) {
        if (error instanceof RestoreRefused)
          return error.ask
            ? json({ question: error.message }, 409)
            : json({ error: error.message }, 422);
        if (!(error instanceof VersionsError)) throw error;
        return json({ error: text(localeOf(request), error.key) }, error.status);
      }
    },
  };
}
