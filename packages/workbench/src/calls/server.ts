/**
 * Workbench → Calls on the server (#322): `GET <api>/calls?limit=&before=` answers the newest calls of tools, read
 * from the log of who did what for the asking admin. With `search=`, `who=` (a caller, `kind:id` or `kind:name`) or `result=` (how it
 * ended) it looks through the kept calls (#488), a bounded number per request, and says how far it got. The app passes how to read the log and how to name a caller;
 * see `calls.ts`.
 */
import type { OverviewSource } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import {
  type CallsSettings,
  type CallsSettingsAnswer,
  callerKindOf,
  callOf,
  type CallEntry,
  type CallerKind,
  type CallLogLine,
  type CallsAnswer,
  callsWithResultHref,
  hasResult,
  isCaller,
  isCallResult,
  matchesCall,
} from "./calls.js";

/** Calls one answer holds at most. */
export const CALLS_MAX = 500;

/** A search looks at this many calls per request at most, read in batches, and starts no batch after this time. */
export const CALLS_SEARCH_MAX = 2000;
const SEARCH_BATCH = 200;
const SEARCH_MS = 2000;
const SEARCH_LENGTH = 200;

/** The card of the overview counts the failed calls of this time, among this many calls at most. */
const CARD_MS = 24 * 3_600_000;
export const CALLS_CARD_MAX = 10_000;

export interface CallsServerOptions {
  /**
   * Reads `tool.call` lines of the log for the asking person, newest first (`AuditLog.read`). With `plain` only the
   * lines count (the card of the overview): the app may leave out what the request log kept beside them.
   */
  readonly read: (
    request: Request,
    query: { readonly limit: number; readonly before?: number; readonly plain?: true },
  ) => Promise<readonly CallLogLine[]>;
  /**
   * The name of a caller, for example the person's name for `session`, the app of an AI assistant for
   * `connection`, the name of an API key for `api`. Without it, or when it gives null: the id.
   */
  readonly nameOf?: (
    kind: CallerKind,
    id: string,
    line: CallLogLine,
  ) => Promise<string | null> | string | null;
  /**
   * The settings of the request log (#338), for the asking person (`RequestLog` of `@basis-app/server`): answers
   * `GET/PUT <api>/calls/settings` and `DELETE <api>/calls/details`. A thrown error with `code` `not-fresh` or
   * `forbidden` answers 403, `invalid` 400. Without it, there are no settings.
   */
  readonly requests?: CallsRequestLog;
  /** Area; default "calls". */
  readonly area?: string;
  /** Area of the settings of the call log (`CALL_LOG_AREA`); default "call-log". */
  readonly logArea?: string;
  readonly api?: string;
  /** Where the card of the overview leads; default `/workbench/<area>`. */
  readonly href?: string;
  readonly clock?: () => Date;
}

export interface CallsRequestLog {
  /** Null when the person may not see them. */
  read(request: Request): Promise<CallsSettingsAnswer | null>;
  save(request: Request, patch: Partial<CallsSettings>): Promise<CallsSettings>;
  /** Removes every kept detail; returns how many. */
  empty(request: Request): Promise<number>;
}

const CODES: Record<string, number> = { "not-fresh": 403, forbidden: 403, invalid: 400 };

/** The answer for an error of the request log: its code, never its message. */
function refusal(error: unknown): Response {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && code in CODES) return json({ code }, CODES[code]);
  return json({ code: "failed" }, 500);
}

export interface CallsServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
  /** The card "Failed calls" of the last 24 hours for the overview; it leads to these calls. */
  readonly overview: OverviewSource;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** Makes calls of lines and names their callers, each caller looked up once. */
function namer(options: CallsServerOptions): (line: CallLogLine) => Promise<CallEntry> {
  const names = new Map<string, string>();
  return async (line) => {
    const kind = callerKindOf(line.via);
    // An assistant, a key or a system account is told apart by `viaId`; a person by the account.
    const id = (kind === "person" ? line.actor : line.viaId) ?? line.actor ?? null;
    const key = `${kind}:${id ?? ""}`;
    let name = names.get(key);
    if (name === undefined) {
      name =
        (id !== null ? await options.nameOf?.(kind, id, line) : null) ??
        (kind === "assistant" && typeof line.details?.app === "string" ? line.details.app : null) ??
        id ??
        "?";
      names.set(key, name);
    }
    return callOf(line, { kind, name, id });
  };
}

export function createCallsServer(options: CallsServerOptions): CallsServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const path = `${api}/calls`;
  const requests = options.requests;
  const logArea = options.logArea ?? "call-log";
  const settings = async (request: Request, details: boolean): Promise<Response> => {
    if (!requests) return json({ code: "not-found" }, 404);
    const allowed = details ? "DELETE" : "GET, PUT";
    if (!allowed.split(", ").includes(request.method))
      return new Response(null, { status: 405, headers: { allow: allowed } });
    try {
      if (details) return json({ removed: await requests.empty(request) });
      if (request.method === "GET") {
        const answer = await requests.read(request);
        return answer ? json(answer) : json({ code: "forbidden" }, 403);
      }
      let patch: unknown;
      try {
        patch = await request.json();
      } catch {
        return json({ code: "invalid" }, 400);
      }
      if (!patch || typeof patch !== "object" || Array.isArray(patch))
        return json({ code: "invalid" }, 400);
      return json({ settings: await requests.save(request, patch as Partial<CallsSettings>) });
    } catch (error) {
      return refusal(error);
    }
  };
  const area = options.area ?? "calls";
  const href = options.href ?? `/workbench/${area}`;
  const clock = options.clock ?? (() => new Date());
  /** How many calls failed since then. Stops at `CALLS_CARD_MAX` calls and then says so. */
  const failedSince = async (request: Request, since: number) => {
    let count = 0;
    let failed = 0;
    let before: number | undefined;
    for (;;) {
      const lines = await options.read(request, {
        limit: CALLS_MAX,
        plain: true,
        ...(before === undefined ? {} : { before }),
      });
      for (const line of lines) {
        if (new Date(line.at).getTime() < since) return { count, failed, all: true };
        if (count === CALLS_CARD_MAX) return { count, failed, all: false };
        count++;
        // As the list shows it: an outcome it does not know counts as failed.
        if (line.result === "failed" || !isCallResult(line.result)) failed++;
      }
      if (lines.length < CALLS_MAX) return { count, failed, all: true };
      before = lines.at(-1)!.seq;
    }
  };
  return {
    overview: {
      area,
      async cards(request) {
        const { count, failed, all } = await failedSince(request, clock().getTime() - CARD_MS);
        return [
          {
            id: "calls.failed",
            area,
            title: { key: "workbench.calls.card.title" },
            value: failed,
            tone: failed ? "bad" : "good",
            sub: { key: `workbench.calls.card.${all ? "day" : "newest"}`, values: { count } },
            href: failed ? callsWithResultHref(href, "failed") : href,
          },
        ];
      },
    },
    rules: [
      // What the call log keeps belongs to its own area, so the right for Calls alone does not open it.
      ...(requests
        ? [rule("*", `${path}/settings`, logArea), rule("*", `${path}/details`, logArea)]
        : []),
      rule("*", `${path}*`, area),
    ],
    async handle(request) {
      const url = new URL(request.url);
      if (url.pathname === `${path}/settings` || url.pathname === `${path}/details`)
        return settings(request, url.pathname.endsWith("/details"));
      if (url.pathname !== path) return null;
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, { status: 405, headers: { allow: "GET" } });
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 200, 1), CALLS_MAX);
      const before = Number(url.searchParams.get("before")) || undefined;
      const read = (n: number, below?: number) =>
        options.read(request, { limit: n, ...(below ? { before: below } : {}) });
      const entryOf = namer(options);
      const search = (url.searchParams.get("search") ?? "").trim().slice(0, SEARCH_LENGTH);
      const who = (url.searchParams.get("who") ?? "").slice(0, SEARCH_LENGTH);
      const asked = url.searchParams.get("result");
      const result = isCallResult(asked) ? asked : null;
      if (!search && !who && !result) {
        // One more than asked, to know whether older ones are there.
        const lines = await read(limit + 1, before);
        const calls: CallEntry[] = [];
        for (const line of lines.slice(0, limit)) calls.push(await entryOf(line));
        return json({ calls, more: lines.length > limit } satisfies CallsAnswer);
      }
      const until = Date.now() + SEARCH_MS;
      const calls: CallEntry[] = [];
      let count = 0;
      let last: CallEntry | undefined;
      let more = true;
      while (more && count < CALLS_SEARCH_MAX && calls.length < limit && Date.now() < until) {
        const lines = await read(SEARCH_BATCH + 1, last?.seq ?? before);
        more = lines.length > SEARCH_BATCH;
        const batch = lines.slice(0, SEARCH_BATCH);
        for (const [i, line] of batch.entries()) {
          last = await entryOf(line);
          count++;
          if (
            (!who || isCaller(last, who)) &&
            (!result || hasResult(last, result)) &&
            matchesCall(last, search)
          )
            calls.push(last);
          if (calls.length >= limit) {
            more ||= i < batch.length - 1;
            break;
          }
        }
      }
      return json({
        calls,
        more,
        ...(last ? { searched: { count, seq: last.seq, at: last.at } } : {}),
      } satisfies CallsAnswer);
    },
  };
}
