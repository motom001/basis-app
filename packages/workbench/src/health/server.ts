/**
 * System health on the server (#65): `GET <api>/health` answers load, storage, workers and slow
 * queries in one request; `PUT <api>/health/storage` keeps the thresholds. From Ablago
 * (motom001/dms), path server/src/system/system.routen.ts (the system health part).
 *
 * The app passes `rules` to `createWorkbenchServer` (so `guard` checks the right to the area) and
 * calls `handle` behind the guard. `overview` gives the notices for the overview (#51).
 */
import type { Logger } from "../ports.js";
import { SILENT } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import type { HealthAnswer, SlowQuery, WorkerState } from "./health.js";
import type { LoadSampler } from "./load.js";
import type { StorageWatch } from "./storage.js";

/** A notice for the overview, in the shape of the overview's `OverviewNotice` (#51). */
export interface HealthNotice {
  readonly key: string;
  readonly level: "bad" | "warn" | "info";
  readonly area: string;
  readonly text: {
    readonly key: string;
    readonly values?: Readonly<Record<string, string | number>>;
  };
  readonly action?: { readonly label: { readonly key: string }; readonly href: string };
}

export interface HealthServerOptions {
  readonly load: LoadSampler;
  readonly storage: StorageWatch;
  /** Queues of the app and of packages, usually `createWorkerBoard().list`. */
  readonly workers?: () => readonly WorkerState[] | Promise<readonly WorkerState[]>;
  /** Slow store queries, when the store can measure them; without it the section is hidden. */
  readonly queries?: () => Promise<readonly SlowQuery[]>;
  /** Area of the page; default "health". */
  readonly area?: string;
  /** Start of the Workbench's routes; default "/api/workbench". */
  readonly api?: string;
  /** Where the page is in the browser, for the notices; default "/workbench/<area>". */
  readonly href?: string;
  readonly logger?: Logger;
}

export interface HealthServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
  /** Source of notices for the overview (#51): storage short, load high for long. */
  readonly overview: {
    readonly area: string;
    notices(): Promise<readonly HealthNotice[]>;
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createHealthServer(options: HealthServerOptions): HealthServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const area = options.area ?? "health";
  const href = options.href ?? `/workbench/${area}`;
  const logger = options.logger ?? SILENT;
  const path = `${api}/health`;

  async function answer(): Promise<HealthAnswer> {
    let queries: readonly SlowQuery[] | null = null;
    if (options.queries) {
      try {
        queries = await options.queries();
      } catch (error) {
        logger.warn(
          "Slow queries could not be read",
          { error: String(error) },
          "workbench.log.line.slow-queries-unread",
        );
      }
    }
    return {
      load: options.load.state(),
      processes: options.load.processes(),
      storage: await options.storage.measure(true),
      workers: (await options.workers?.()) ?? [],
      queries,
    };
  }

  return {
    rules: [rule("*", `${path}*`, area)],
    async handle(request) {
      const at = new URL(request.url).pathname;
      const method = request.method.toUpperCase();
      if (at === path) {
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
        return json(await answer());
      }
      if (at === `${path}/storage`) {
        if (method !== "PUT") return new Response(null, { status: 405, headers: { allow: "PUT" } });
        let body: unknown = null;
        try {
          body = await request.json();
        } catch {
          return json({ error: "workbench.health.storage.problem.number" }, 422);
        }
        const result = await options.storage.save(body);
        if ("problem" in result) return json({ error: result.problem }, 422);
        logger.info(
          "Storage thresholds changed",
          {
            warning: `${String(result.settings.warning.value)} ${result.settings.warning.unit}`,
            limit: `${String(result.settings.limit.value)} ${result.settings.limit.unit}`,
          },
          "workbench.log.line.storage-thresholds",
        );
        return json(result);
      }
      return null;
    },
    overview: {
      area,
      async notices() {
        const notices: HealthNotice[] = [];
        const action = { label: { key: "workbench.health.notice.open" }, href };
        try {
          const storage = await options.storage.measure();
          const short = storage.folders.filter((f) => f.level === "warning" || f.level === "limit");
          if (short.length > 0)
            notices.push({
              key: "health.storage",
              level: storage.level === "limit" ? "bad" : "warn",
              area,
              text: {
                key:
                  storage.level === "limit"
                    ? "workbench.health.notice.storage-limit"
                    : "workbench.health.notice.storage-warning",
                values: { folders: short.map((f) => f.path).join(", ") },
              },
              action,
            });
        } catch (error) {
          logger.warn(
            "Storage could not be measured",
            { error: String(error) },
            "workbench.log.line.storage-unmeasured",
          );
        }
        for (const warning of options.load.warnings())
          notices.push({
            key: `health.load.${warning}`,
            level: "warn",
            area,
            text: { key: `workbench.health.notice.load-${warning}` },
            action,
          });
        return notices;
      },
    },
  };
}
