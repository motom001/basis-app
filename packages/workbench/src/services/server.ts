/**
 * External services on the server (#66): `GET <api>/services?hours=24&package=…` answers the
 * figures per service, this month's sums and the last calls. From Ablago (motom001/dms), path
 * server/src/system/system.routen.ts (the external services part).
 *
 * The app passes `rules` to `createWorkbenchServer` (so `guard` checks the right to the area) and
 * calls `handle` behind the guard. `overview` gives a notice when a service keeps failing (#51).
 */
import { rule, type RouteRule } from "../server/routes.js";
import { FAILING_IN_A_ROW, type ServiceMeter } from "./meter.js";

export interface ServicesNotice {
  readonly key: string;
  readonly level: "bad" | "warn" | "info";
  readonly area: string;
  readonly text: {
    readonly key: string;
    readonly values?: Readonly<Record<string, string | number>>;
  };
  readonly action?: { readonly label: { readonly key: string }; readonly href: string };
}

export interface ServicesServerOptions {
  readonly meter: ServiceMeter;
  /** Area of the page; default "services". */
  readonly area?: string;
  readonly api?: string;
  readonly href?: string;
}

export interface ServicesServer {
  readonly rules: readonly RouteRule[];
  handle(request: Request): Promise<Response | null>;
  readonly overview: { readonly area: string; notices(): Promise<readonly ServicesNotice[]> };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createServicesServer(options: ServicesServerOptions): ServicesServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const area = options.area ?? "services";
  const href = options.href ?? `/workbench/${area}`;
  const path = `${api}/services`;
  return {
    rules: [rule("*", `${path}*`, area)],
    async handle(request) {
      const url = new URL(request.url);
      if (url.pathname !== path) return null;
      const method = request.method.toUpperCase();
      if (method !== "GET" && method !== "HEAD")
        return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
      const hours = Number(url.searchParams.get("hours") ?? 24);
      const pkg = url.searchParams.get("package");
      return json(await options.meter.overview(hours, pkg ?? undefined));
    },
    overview: {
      area,
      async notices() {
        const answer = await options.meter.overview(24);
        return answer.services
          .filter((s) => s.failingInARow >= FAILING_IN_A_ROW)
          .map((s) => ({
            key: `services.failing:${`${s.service}${s.package ? `.${s.package}` : ""}`
              .replace(/[^A-Za-z0-9._-]/gu, "-")
              .slice(0, 80)}`,
            level: "warn" as const,
            area,
            text: {
              key: s.package
                ? "workbench.services.notice.failing-package"
                : "workbench.services.notice.failing",
              values: { service: s.service, package: s.package ?? "", count: s.failingInARow },
            },
            action: { label: { key: "workbench.services.notice.open" }, href },
          }));
      },
    },
  };
}
