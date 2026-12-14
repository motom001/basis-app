/**
 * Workbench → Calls on the server (#322): `GET <api>/calls?limit=&before=` answers the newest calls of tools, read
 * from the log of who did what for the asking admin. The app passes how to read the log and how to name a caller;
 * see `calls.ts`.
 */
import { rule, type RouteRule } from "../server/routes.js";
import {
  callerKindOf,
  callOf,
  type CallEntry,
  type CallerKind,
  type CallLogLine,
  type CallsAnswer,
} from "./calls.js";

/** Calls one answer holds at most. */
export const CALLS_MAX = 500;

export interface CallsServerOptions {
  /** Reads `tool.call` lines of the log for the asking person, newest first (`AuditLog.read`). */
  readonly read: (
    request: Request,
    query: { readonly limit: number; readonly before?: number },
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
  /** Area; default "calls". */
  readonly area?: string;
  readonly api?: string;
}

export interface CallsServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createCallsServer(options: CallsServerOptions): CallsServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const path = `${api}/calls`;
  return {
    rules: [rule("*", `${path}*`, options.area ?? "calls")],
    async handle(request) {
      const url = new URL(request.url);
      if (url.pathname !== path) return null;
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, { status: 405, headers: { allow: "GET" } });
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 200, 1), CALLS_MAX);
      const before = Number(url.searchParams.get("before")) || undefined;
      // One more than asked, to know whether older ones are there.
      const lines = await options.read(request, {
        limit: limit + 1,
        ...(before ? { before } : {}),
      });
      const names = new Map<string, string>();
      const calls: CallEntry[] = [];
      for (const line of lines.slice(0, limit)) {
        const kind = callerKindOf(line.via);
        // An assistant, a key or a system account is told apart by `viaId`; a person by the account.
        const id = (kind === "person" ? line.actor : line.viaId) ?? line.actor ?? null;
        const key = `${kind}:${id ?? ""}`;
        let name = names.get(key);
        if (name === undefined) {
          name =
            (id !== null ? await options.nameOf?.(kind, id, line) : null) ??
            (kind === "assistant" && typeof line.details?.app === "string"
              ? line.details.app
              : null) ??
            id ??
            "?";
          names.set(key, name);
        }
        calls.push(callOf(line, { kind, name, id }));
      }
      const answer: CallsAnswer = { calls, more: lines.length > limit };
      return json(answer);
    },
  };
}
