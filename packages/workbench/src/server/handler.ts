/**
 * The Workbench's routes on the server, as Web `Request` → `Response` (ADR 0001). The app mounts
 * `handle` in its router and puts `guard` in front of its own Workbench routes.
 */
import type { AreaList } from "../areas.js";
import type { CountSource, Logger, Rights } from "../ports.js";
import { SILENT } from "../ports.js";
import { workbenchCounts, type Counts } from "./counts.js";
import { areasOfRoute, EVERYONE, mayUseRoute, rule, type RouteRule } from "./routes.js";

/** What `GET <api>/frame` answers: the person's rights and the counts, in one request. */
export interface FrameAnswer {
  /** Areas the person may manage; `null` = all. */
  readonly managed: readonly string[] | null;
  readonly counts: Counts;
}

export interface WorkbenchServerOptions {
  readonly areas: AreaList;
  readonly rights: Rights;
  readonly counters?: Readonly<Record<string, CountSource>>;
  /** The app's own route rules (and those of packages), checked after the Workbench's own. */
  readonly rules?: readonly RouteRule[];
  readonly logger?: Logger;
  /** Start of the Workbench's routes; default "/api/workbench". */
  readonly api?: string;
}

export interface WorkbenchServer {
  /** Every rule: the Workbench's own, then the app's. */
  readonly rules: readonly RouteRule[];
  /**
   * Checks a request against the rules and the rights: `null` = go on, otherwise the answer to send
   * (401 without any right to manage, 403 without the right to this area).
   */
  guard(request: Request): Promise<Response | null>;
  /** Answers the Workbench's own routes; `null` when the request is not one of them. */
  handle(request: Request): Promise<Response | null>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createWorkbenchServer(options: WorkbenchServerOptions): WorkbenchServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const logger = options.logger ?? SILENT;
  const counters = options.counters ?? {};
  const own: RouteRule[] = [
    rule("GET", `${api}/frame`, EVERYONE),
    rule("GET", `${api}/counts`, EVERYONE),
  ];
  const rules = [...own, ...(options.rules ?? [])];

  async function check(request: Request) {
    const managed = await options.rights.managedAreas(request);
    if (managed === false) return { answer: json({ error: "not-signed-in" }, 401) } as const;
    const path = new URL(request.url).pathname;
    const areas = areasOfRoute(rules, request.method, path);
    if (!mayUseRoute(managed, areas)) {
      logger.info("Workbench route refused", { method: request.method, path });
      return { answer: json({ error: "no-right" }, 403) } as const;
    }
    return { managed } as const;
  }

  return {
    rules,
    async guard(request) {
      const result = await check(request);
      return "answer" in result ? result.answer : null;
    },
    async handle(request) {
      const path = new URL(request.url).pathname;
      const method = request.method.toUpperCase();
      const known = path === `${api}/frame` || path === `${api}/counts`;
      if (!known) return null;
      if (method !== "GET" && method !== "HEAD")
        return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
      const result = await check(request);
      if ("answer" in result) return result.answer;
      const counts = await workbenchCounts(options.areas, counters, result.managed, logger);
      if (path === `${api}/counts`) return json(counts);
      const answer: FrameAnswer = { managed: result.managed, counts };
      return json(answer);
    },
  };
}
