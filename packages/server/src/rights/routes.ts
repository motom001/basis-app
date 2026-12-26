/**
 * JSON routes of the rights matrix (#197), on the Web Fetch types (ADR 0001). `undefined` = not mine. Admins only.
 *
 * - `GET {prefix}`  `{ levels, connectionDefault, rows, columns, cells }`: columns are the default for new
 *   connections, every open connection (app, host, person, last use), with `apiKeys` every API key (#321), and
 *   the roles given in `roles` (none by default, #321); `?people=1` adds the people
 * - `PUT {prefix}`  `{ changes: [{ column, row, level }] }` with `column` a key such as `connection:<id>`,
 *   `connection-default`, `key:<id>`, `role:person` or `person:<id>`, `level` one of the levels or null
 *   (inherit) → 204. Giving a connection or a key a writing level needs a fresh sign-in (403 `not-fresh`).
 * - With `hideByRules`, the GET answer has `connectionLevels` (the levels without "none") and a connection
 *   column refuses "none" (400): read rules hide tools from apps.
 * - With `apiKeys`, the GET answer has `keys`: every API key as an app of the read rules (`key:<id>`, #321), and
 *   a column per key: what it may do is its level, cut down further by its own cells.
 * - The GET answer also has `rules`: the read rule set of every system (ADR 0003), null where there is none.
 * - `PUT {prefix}/rules/<system>`  `{ rules: RuleSet | null }` → 204. A set that lets an app read more than
 *   before needs a fresh sign-in (403 `not-fresh`).
 *
 * The one table (ADR 0006, #481):
 * - The GET answer has `table`: `{ cells, changes }`, what holds for each tool in each column with everything
 *   applied, and the last changes. Once moved, `columns` has `key-default` (new API keys) too.
 * - `PUT {prefix}`  `{ change: { column, row, rights, grant } }` → 200 `{ change }`, in effect at once, for the row
 *   and everything below. `rights` such as `["C","U"]`, `grant` `no`, `ask` or `yes`. Allowing more needs a fresh
 *   sign-in. The first change moves the read rules and levels into the table, if the app did not do it before.
 * - `POST {prefix}/undo`  `{ id }` → 204; 409 `conflict` once a later change touched the same rows.
 * - `POST {prefix}/accept`  `{ row, needs }` → 204: takes over what an update says a tool needs (`reclassified` in
 *   `rows`); `needs` is the `update.now` that was shown, 409 `needs-changed` when the package says something else by
 *   now. Needs a fresh sign-in.
 * - `table.closed` in the GET answer: `{ column, row }` that may allow less since the move into the table, because
 *   their package was not loaded then.
 * - `GET {prefix}/before`  the read rules and levels as they were before the move, as a file.
 */
import { type Actor, isAdmin } from "../accounts/accounts.js";
import { type ApiKeys, apiKeyApp } from "../api-keys/api-keys.js";
import { NotFresh, Refused } from "../errors.js";
import { signInHeaders } from "../http/sign-in.js";
import type { OAuthServer } from "../oauth/server.js";
import { type Locale, pickLocale, text } from "../pages/texts.js";
import type { Store } from "../store/types.js";
import { type Grant, isNeeded, type Right } from "./grants.js";
import {
  type ColumnLimits,
  LEVELS,
  type Level,
  type Rights,
  type RightsColumn,
  type TableChange,
  columnKey,
  columnOf,
} from "./rights.js";
import { withoutSlash } from "../trim.js";

export interface RightsRoutesOptions {
  rights: Rights;
  oauth: OAuthServer;
  store: Store;
  authenticate(request: Request): Promise<Actor | null>;
  /**
   * Roles shown as columns. Default none (#321): nothing else in the Workbench sets levels per role, so their
   * columns only confused. Levels stored for a role still hold and show as inherited in the people's columns.
   */
  roles?: readonly string[];
  /** Default `/api/rights`. */
  prefix?: string;
  /** With it, API keys are apps of the read rules too (`keys` in the GET answer, #321). */
  apiKeys?: ApiKeys;
}

/** An API key as an app of the read rules. */
export interface RulesKey {
  /** `key:<id>`, as read rules name it. */
  id: string;
  title: string;
  account?: { id: string; name: string };
}

/** A column as the page shows it. */
export interface MatrixColumn {
  key: string;
  kind: RightsColumn["kind"];
  /** Connections: the app's name and the host it returns to; keys: the key's name; people: the name; roles: the role. */
  title: string;
  host?: string;
  account?: { id: string; name: string };
  /** People: their role, whose levels they inherit. */
  role?: string;
  scopes?: string[];
  createdAt?: number;
  lastUsedAt?: number | null;
  /** API keys: the key's own level (`read`, `write`, `tool`) and, for `tool`, its one tool. */
  keyLevel?: "read" | "write" | "tool";
  tool?: string | null;
  expiresAt?: number | null;
  /** API keys: the most the key allows, before its own cells; with `tools` only those. */
  cap?: Level;
  tools?: string[];
}

const MAX_CHANGES = 2000;

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }),
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

export function rightsRoutes(
  options: RightsRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = withoutSlash(options.prefix ?? "/api/rights");
  const { rights, oauth, store } = options;
  const roles = options.roles ?? [];

  async function columns(
    actor: Actor,
    people: boolean,
    limits: Record<string, ColumnLimits> = {},
  ): Promise<MatrixColumn[]> {
    const out: MatrixColumn[] = [
      { key: "connection-default", kind: "connection-default", title: "connection-default" },
    ];
    const accounts = new Map((await store.accounts.list()).map((a) => [a.id, a]));
    for (const c of await oauth.connections(actor, { all: true })) {
      const a = accounts.get(c.accountId);
      limits[columnKey({ kind: "connection", id: c.id })] = {
        ...(a ? { account: a } : {}),
        scopes: c.scopes,
      };
      out.push({
        key: columnKey({ kind: "connection", id: c.id }),
        kind: "connection",
        title: c.app,
        host: c.host,
        ...(a ? { account: { id: a.id, name: a.name } } : {}),
        scopes: c.scopes,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
      });
    }
    if (options.apiKeys && (await rights.moved()))
      out.push({ key: "key-default", kind: "key-default", title: "key-default" });
    if (options.apiKeys)
      for (const k of await options.apiKeys.list(actor, { all: true })) {
        const a = accounts.get(k.accountId);
        const through = options.apiKeys.throughOf(k);
        limits[columnKey({ kind: "key", id: k.id })] = {
          ...(a ? { account: a } : {}),
          ...(through.cap ? { cap: through.cap } : {}),
          ...(through.tools ? { tools: through.tools } : {}),
        };
        out.push({
          key: columnKey({ kind: "key", id: k.id }),
          kind: "key",
          title: k.name,
          ...(a ? { account: { id: a.id, name: a.name } } : {}),
          keyLevel: k.level,
          tool: k.tool,
          expiresAt: k.expiresAt,
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt,
          ...(through.cap ? { cap: through.cap } : {}),
          ...(through.tools ? { tools: [...through.tools] } : {}),
        });
      }
    for (const role of roles) out.push({ key: `role:${role}`, kind: "role", title: role });
    if (people)
      for (const a of accounts.values())
        out.push({
          key: columnKey({ kind: "person", id: a.id }),
          kind: "person",
          title: a.name,
          account: { id: a.id, name: a.name },
          role: a.role,
        });
    return out;
  }

  async function keys(actor: Actor): Promise<RulesKey[]> {
    if (!options.apiKeys) return [];
    const accounts = new Map((await store.accounts.list()).map((a) => [a.id, a]));
    return (await options.apiKeys.list(actor, { all: true })).map((k) => {
      const a = accounts.get(k.accountId);
      return {
        id: apiKeyApp(k.id),
        title: k.name,
        ...(a ? { account: { id: a.id, name: a.name } } : {}),
      };
    });
  }

  async function changes(actor: Actor): Promise<(TableChange & { byName: string | null })[]> {
    const names = new Map((await store.accounts.list()).map((a) => [a.id, a.name]));
    return (await rights.changes(actor)).map((c) => ({
      ...c,
      byName: (c.by && names.get(c.by)) ?? null,
    }));
  }

  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/+$/u, "$1");
    const rulesOf = path.startsWith(`${prefix}/rules/`)
      ? decodeURIComponent(path.slice(prefix.length + "/rules/".length))
      : null;
    const undo = path === `${prefix}/undo`;
    const accept = path === `${prefix}/accept`;
    const before = path === `${prefix}/before`;
    if (path !== prefix && rulesOf === null && !undo && !accept && !before) return undefined;
    const actor = await options.authenticate(request);
    const locale: Locale = pickLocale(
      actor?.account?.locale,
      request.headers.get("accept-language"),
    );
    const fail = (status: number, code: string, key: Parameters<typeof text>[1]) =>
      json({ error: text(locale, key), code }, status);
    if (!actor?.account || actor.via !== "session") return fail(401, "sign-in", "api.sign-in");
    if (!isAdmin(actor)) return fail(403, "forbidden", "api.forbidden");
    try {
      if (rulesOf !== null) {
        if (request.method !== "PUT") return fail(404, "not-found", "api.not-found");
        if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
          return fail(415, "json-only", "api.json-only");
        const b = (await request.json().catch(() => null)) as { rules?: unknown } | null;
        if (!b || !("rules" in b)) return fail(400, "invalid", "api.invalid");
        const apps = [
          ...(await oauth.connections(actor, { all: true })).map((c) => c.id),
          ...(await keys(actor)).map((k) => k.id),
        ];
        await rights.setReadRules(actor, rulesOf, b.rules, apps);
        return json(null, 204);
      }
      if (before) {
        if (request.method !== "GET") return fail(404, "not-found", "api.not-found");
        const response = json(await rights.beforeTable(actor));
        response.headers.set("content-disposition", 'attachment; filename="rights-before.json"');
        return response;
      }
      if (undo) {
        if (request.method !== "POST") return fail(404, "not-found", "api.not-found");
        if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
          return fail(415, "json-only", "api.json-only");
        const b = (await request.json().catch(() => null)) as { id?: unknown } | null;
        if (typeof b?.id !== "string") return fail(400, "invalid", "api.invalid");
        await rights.undo(actor, b.id);
        return json(null, 204);
      }
      if (accept) {
        if (request.method !== "POST") return fail(404, "not-found", "api.not-found");
        if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
          return fail(415, "json-only", "api.json-only");
        const b = (await request.json().catch(() => null)) as {
          row?: unknown;
          needs?: unknown;
        } | null;
        if (typeof b?.row !== "string" || !isNeeded(b.needs))
          return fail(400, "invalid", "api.invalid");
        try {
          await rights.acceptNeeds(actor, b.row, b.needs);
        } catch (error) {
          if (error instanceof Refused && error.code === "conflict")
            return fail(409, "needs-changed", "api.needs-changed");
          throw error;
        }
        return json(null, 204);
      }
      if (request.method === "GET") {
        const people = url.searchParams.get("people") === "1";
        const limits: Record<string, ColumnLimits> = {};
        const cols = await columns(actor, people, limits);
        const matrix = await rights.matrix(
          actor,
          cols.map((c) => {
            const column = columnOf(c.key)!;
            return column.kind === "key"
              ? {
                  ...column,
                  ...(c.cap ? { cap: c.cap } : {}),
                  ...(c.tools ? { tools: c.tools } : {}),
                }
              : column;
          }),
        );
        return json({
          levels: LEVELS,
          ...(rights.hideByRules ? { connectionLevels: LEVELS.filter((l) => l !== "none") } : {}),
          connectionDefault: rights.connectionDefault,
          rows: matrix.rows,
          columns: cols,
          cells: matrix.cells,
          table: {
            moved: await rights.moved(),
            cells: await rights.cells(
              actor,
              cols.map((c) => columnOf(c.key)!),
              limits,
            ),
            changes: await changes(actor),
            closed: await rights.closedByMove(actor),
          },
          rules: await rights.allReadRules(actor),
          ...(options.apiKeys ? { keys: await keys(actor) } : {}),
        });
      }
      if (request.method === "PUT") {
        if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
          return fail(415, "json-only", "api.json-only");
        const b = (await request.json().catch(() => null)) as {
          changes?: unknown;
          change?: { column?: unknown; row?: unknown; rights?: unknown; grant?: unknown };
        } | null;
        if (b?.change) {
          const { row, grant } = b.change;
          const column = columnOf(b.change.column);
          if (!column || typeof row !== "string" || !Array.isArray(b.change.rights))
            return fail(400, "invalid", "api.invalid");
          await rights.moveToTable({
            connections: (await oauth.connections(actor, { all: true })).map((c) => c.id),
            keys: (await options.apiKeys?.list(actor, { all: true }))?.map((k) => k.id) ?? [],
          });
          const change = await rights.setGrant(actor, {
            column,
            row,
            rights: b.change.rights as Right[],
            grant: grant as Grant,
          });
          return json({ change });
        }
        if (!Array.isArray(b?.changes) || b.changes.length > MAX_CHANGES)
          return fail(400, "invalid", "api.invalid");
        const changes: { column: RightsColumn; row: string; level: Level | null }[] = [];
        for (const c of b.changes as { column?: unknown; row?: unknown; level?: unknown }[]) {
          const column = columnOf(c?.column);
          const level = c?.level === null ? null : (c?.level as Level);
          if (!column || typeof c.row !== "string" || (level !== null && !LEVELS.includes(level)))
            return fail(400, "invalid", "api.invalid");
          changes.push({ column, row: c.row, level });
        }
        await rights.setMany(actor, changes);
        return json(null, 204);
      }
      return fail(404, "not-found", "api.not-found");
    } catch (error) {
      if (error instanceof NotFresh) return fail(403, "not-fresh", "api.not-fresh");
      if (error instanceof Refused) {
        if (error.code === "forbidden") return fail(403, "forbidden", "api.forbidden");
        if (error.code === "not-found") return fail(404, "not-found", "api.not-found");
        if (error.code === "conflict") return fail(409, "conflict", "api.rights-changed");
        if (error.code === "self") return fail(409, "self", "api.self");
        return fail(400, "invalid", "api.invalid");
      }
      throw error;
    }
  };
}
