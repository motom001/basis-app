/**
 * The Workbench's routes on the server, as Web `Request` → `Response` (ADR 0001). The app mounts
 * `handle` in its router and puts `guard` in front of its own Workbench routes.
 */
import type { AreaList } from "../areas.js";
import type { AppInfo, CountSource, Logger, OverviewSource, Rights, Store } from "../ports.js";
import { memoryStore, SILENT } from "../ports.js";
import { createOverview, OverviewError } from "./overview.js";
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
  /** Notices and cards of the overview per area (#51). */
  readonly overview?: readonly OverviewSource[];
  /** Where acceptances and other Workbench settings are kept; default in memory (lost on restart). */
  readonly store?: Store;
  readonly app?: AppInfo;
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
    // Each notice and card is checked against the person's areas inside.
    rule("*", `${api}/overview*`, EVERYONE),
  ];
  const rules = [...own, ...(options.rules ?? [])];
  const overview = createOverview({
    areas: options.areas,
    sources: options.overview ?? [],
    store: options.store ?? memoryStore(),
    ...(options.app ? { app: options.app } : {}),
    logger,
  });
  const actor = async (request: Request) => (await options.rights.actor?.(request)) ?? "unknown";
  const body = async (request: Request): Promise<Record<string, unknown>> => {
    try {
      const value: unknown = await request.json();
      return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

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
      const reading = method === "GET" || method === "HEAD";
      const routes: Record<string, "read" | "write"> = {
        [`${api}/frame`]: "read",
        [`${api}/counts`]: "read",
        [`${api}/overview`]: "read",
        [`${api}/overview/accept`]: "write",
        [`${api}/overview/lift`]: "write",
        [`${api}/overview/done`]: "write",
      };
      const kind = routes[path];
      if (!kind) return null;
      if (kind === "read" ? !reading : method !== "POST")
        return new Response(null, {
          status: 405,
          headers: { allow: kind === "read" ? "GET, HEAD" : "POST" },
        });
      const result = await check(request);
      if ("answer" in result) return result.answer;
      const { managed } = result;
      try {
        if (path === `${api}/overview`) return json(await overview.load(request, managed));
        if (path === `${api}/overview/accept`)
          return json(
            await overview.accept(request, managed, await actor(request), await body(request)),
          );
        if (path === `${api}/overview/lift`)
          return json(await overview.lift(await actor(request), await body(request)));
        if (path === `${api}/overview/done`) {
          await overview.done(request, managed, await actor(request), await body(request));
          return new Response(null, { status: 204 });
        }
      } catch (error) {
        if (error instanceof OverviewError) return json({ error: error.code }, error.status);
        throw error;
      }
      const counts = await workbenchCounts(options.areas, counters, managed, logger);
      if (path === `${api}/counts`) return json(counts);
      const answer: FrameAnswer = { managed, counts };
      return json(answer);
    },
  };
}
