/**
 * The log in the Workbench, on the server (#68). From Ablago (motom001/dms), paths
 * server/src/protokoll/alleprozesse.ts and the routes of the Workbench.
 *
 * - `GET <api>/log?level=&module=&account=&request=&search=&since=&max=`: entries, newest first,
 *   with the debug state, modules and accounts.
 * - `PUT <api>/log/debug` `{ on }`: debug mode on (24 hours) or off, for all processes.
 * - `GET <api>/log/audit?…`: the audit log of who did what (#27), when the app passes it.
 *
 * With more than one process every process keeps its own ring buffer; the view asks all of them
 * through the app's `LogCluster` and merges by time.
 */
import type { Store } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import { switchDebug, syncDebug } from "./debug.js";
import {
  ANSWER_MAX,
  isLevel,
  type DebugState,
  type LogAnswer,
  type LogEntry,
  type LogFilter,
} from "./log.js";
import type { Log } from "./logger.js";

/** What the log needs from the connection between processes. */
export interface LogCluster {
  readonly many: boolean;
  serve(name: string, answer: (args: unknown[]) => unknown): void;
  askAll<T>(
    name: string,
    args: unknown[],
  ): Promise<{ readonly nr: number; readonly pid: number; readonly value: T | null }[]>;
}

/** One process's part. */
interface Extract {
  readonly pid: number;
  readonly entries: LogEntry[];
  readonly last: number;
  readonly kept: number;
  readonly debug: DebugState;
  readonly perModule: Record<string, number>;
  readonly accounts: string[];
}

/** `since` from the request: a number (one process) or `pid:nr,…` (more). */
export function sinceFor(since: string | null | undefined, pid: number): number | undefined {
  if (!since) return undefined;
  if (!since.includes(":")) return Number(since) || undefined;
  for (const part of since.split(",")) {
    const [p, n] = part.split(":");
    if (Number(p) === pid) return Number(n) || undefined;
  }
  return undefined;
}

const extract = (log: Log, filter: LogFilter, since: string | undefined): Extract => {
  const after = sinceFor(since, process.pid);
  return {
    pid: process.pid,
    entries: log.entries({ ...filter, ...(after === undefined ? {} : { since: after }) }),
    last: log.last,
    kept: log.kept,
    debug: log.debug,
    perModule: log.perModule(),
    accounts: log.accounts(),
  };
};

/** Every process answers the Workbench's questions about its log and follows the debug switch. */
export function serveLog(cluster: LogCluster, log: Log, store?: Store, logLevel?: string): void {
  cluster.serve("log.extract", ([filter, since]) =>
    extract(log, (filter ?? {}) as LogFilter, typeof since === "string" ? since : undefined),
  );
  cluster.serve("log.sync", () => (store ? syncDebug(store, log, logLevel) : log.debug));
}

const newestFirst = (a: LogEntry, b: LogEntry) =>
  b.at.localeCompare(a.at) || b.nr - a.nr || (b.process ?? 0) - (a.process ?? 0);

/** Debug over all processes: on while one is on, until the latest. */
function debugOfAll(states: readonly DebugState[], fallback: DebugState): DebugState {
  const on = states.filter((s) => s.on);
  if (!on.length) return states[0] ?? fallback;
  const latest = on.slice().sort((a, b) => (b.until ?? "").localeCompare(a.until ?? ""))[0]!;
  return latest;
}

/** The answer for the view: one process's buffer, or all merged. */
export async function logAnswer(
  log: Log,
  filter: LogFilter,
  since?: string,
  cluster?: LogCluster,
): Promise<LogAnswer> {
  if (!cluster?.many) {
    const own = extract(log, filter, since);
    return {
      entries: own.entries,
      last: own.last,
      kept: own.kept,
      debug: own.debug,
      modules: log.modules,
      perModule: own.perModule,
      accounts: own.accounts,
    };
  }
  const all = (await cluster.askAll<Extract>("log.extract", [filter, since])).filter(
    (x): x is { nr: number; pid: number; value: Extract } => x.value !== null,
  );
  const perModule: Record<string, number> = {};
  for (const x of all)
    for (const [m, n] of Object.entries(x.value.perModule)) perModule[m] = (perModule[m] ?? 0) + n;
  return {
    entries: all
      .flatMap((x) => x.value.entries.map((e) => ({ ...e, process: x.nr })))
      .sort(newestFirst)
      .slice(0, filter.max ?? 500),
    last: all.map((x) => `${String(x.value.pid)}:${String(x.value.last)}`).join(","),
    kept: all.reduce((sum, x) => sum + x.value.kept, 0),
    debug: debugOfAll(
      all.map((x) => x.value.debug),
      log.debug,
    ),
    modules: log.modules,
    perModule,
    accounts: [...new Set(all.flatMap((x) => x.value.accounts))].sort(),
  };
}

/** An entry of the audit log, as the app gives it (see packages/server, #27). */
export interface AuditLine {
  readonly seq: number;
  readonly at: number | string;
  readonly actor: string | null;
  readonly action: string;
  readonly target?: string | null;
  readonly result: string;
  readonly via?: string;
}

export interface LogServerOptions {
  readonly log: Log;
  /** Where the debug switch is kept for all processes; without it the switch holds for this process only. */
  readonly store?: Store;
  /** `LOG_LEVEL` at start. */
  readonly logLevel?: string;
  readonly cluster?: LogCluster;
  readonly actor?: (request: Request) => Promise<string>;
  /** The audit log of who did what, read for the asking admin. */
  readonly audit?: (
    request: Request,
    query: { readonly limit: number; readonly actor?: string; readonly action?: string },
  ) => Promise<readonly AuditLine[]>;
  /** Area; default "log". */
  readonly area?: string;
  readonly api?: string;
  readonly clock?: () => number;
}

export interface LogServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createLogServer(options: LogServerOptions): LogServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const path = `${api}/log`;
  const clock = options.clock ?? (() => Date.now());
  const { log } = options;
  return {
    rules: [rule("*", `${path}*`, options.area ?? "log")],
    async handle(request) {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const q = url.searchParams;
      if (url.pathname === path) {
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET" } });
        const level = q.get("level");
        const text = (key: string) => {
          const value = q.get(key)?.trim().slice(0, 200);
          return value ? { [key]: value } : {};
        };
        const filter: LogFilter = {
          ...(isLevel(level) ? { level } : {}),
          ...text("module"),
          ...text("account"),
          ...text("request"),
          ...text("search"),
          max: Math.min(Math.max(Number(q.get("max")) || 500, 1), ANSWER_MAX),
        };
        return json(await logAnswer(log, filter, q.get("since") ?? undefined, options.cluster));
      }
      if (url.pathname === `${path}/debug`) {
        if (method !== "PUT") return new Response(null, { status: 405, headers: { allow: "PUT" } });
        let on = false;
        try {
          on = ((await request.json()) as { on?: unknown }).on === true;
        } catch {
          return json({ error: "bad-request" }, 400);
        }
        const by = (await options.actor?.(request)) ?? "unknown";
        if (options.store) {
          const state = await switchDebug(options.store, log, on, by, options.logLevel, clock());
          // The others follow at their next sync; ask them now when there is more than one.
          if (options.cluster?.many) await options.cluster.askAll("log.sync", []);
          return json(state);
        }
        return json(log.setDebug(on, by));
      }
      if (url.pathname === `${path}/audit`) {
        if (!options.audit) return json({ error: "not-found" }, 404);
        if (method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
        const actor = q.get("actor")?.trim();
        const action = q.get("action")?.trim();
        return json(
          await options.audit(request, {
            limit: Math.min(Math.max(Number(q.get("limit")) || 200, 1), 1000),
            ...(actor ? { actor } : {}),
            ...(action ? { action } : {}),
          }),
        );
      }
      return null;
    },
  };
}
