/**
 * Report a problem on the server (#77). From Ablago (motom001/dms), paths
 * server/src/system/fehlermeldungen.ts and its routes.
 *
 * For every signed-in person, outside the Workbench guard (the app checks the sign-in):
 * - `POST <own>` (default `/api/reports`): text, up to two images (data URLs) and the details.
 * - `GET <own>/mine`: "My reports", open or done.
 *
 * For the admins, bound to the area of reported errors (#69):
 * - `GET <api>/reports?done=1`, `GET <api>/reports/<id>`, `GET <api>/reports/<id>/images/<nr>`,
 *   `PUT <api>/reports/<id>/done`, `DELETE <api>/reports/<id>`.
 */
import type { Logger } from "../ports.js";
import { SILENT } from "../ports.js";
import type { OverviewNotice } from "../overview.js";
import { rule, type RouteRule } from "../server/routes.js";
import {
  IMAGE_BYTES,
  IMAGES_MAX,
  imageType,
  limitDetails,
  TEXT_MAX,
  type Report,
  type ReportImage,
} from "./report.js";
import { memoryReportStore, type ReportStore, type StoredImage } from "./store.js";

export interface ReportsServerOptions {
  readonly store?: ReportStore;
  /** The signed-in person's account id; `null` = not signed in (401). */
  readonly account: (request: Request) => Promise<string | null>;
  /** Who acts in the Workbench, for "done by". */
  readonly actor?: (request: Request) => Promise<string>;
  /** After a report came in (e.g. an event for automations, a mail to the admins). */
  readonly reported?: (report: Report) => Promise<void>;
  /** Area of the list; default "errors" (#69). */
  readonly area?: string;
  readonly api?: string;
  /** Default "/api/reports". */
  readonly own?: string;
  readonly clock?: () => Date;
  readonly id?: () => string;
  readonly logger?: Logger;
}

export interface ReportsServer {
  readonly rules: readonly RouteRule[];
  readonly store: ReportStore;
  handle(request: Request): Promise<Response | null>;
  /** Open reports, for the navigation count (add it to the errors' count). */
  counter(): Promise<number>;
  /** A yellow notice while reports are open, for `overview` of the Workbench. */
  readonly overview: {
    readonly area: string;
    notices(): Promise<readonly OverviewNotice[]>;
  };
}

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const problem = (key: string, status = 422, values?: Record<string, number>) =>
  json({ error: key, ...(values ? { values } : {}) }, status);

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export function createReportsServer(options: ReportsServerOptions): ReportsServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const own = (options.own ?? "/api/reports").replace(/\/$/u, "");
  const area = options.area ?? "errors";
  const store = options.store ?? memoryReportStore();
  const clock = options.clock ?? (() => new Date());
  const newId = options.id ?? (() => crypto.randomUUID());
  const logger = options.logger ?? SILENT;
  const path = `${api}/reports`;

  async function take(request: Request, account: string): Promise<Response> {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return problem("workbench.report.problem.text");
    }
    const text = typeof body.text === "string" ? body.text.replace(/\r\n?/gu, "\n").trim() : "";
    if (!text) return problem("workbench.report.problem.text");
    if (text.length > TEXT_MAX)
      return problem("workbench.report.problem.too-long", 422, { max: TEXT_MAX });
    const raw = Array.isArray(body.images) ? (body.images as unknown[]) : [];
    if (raw.length > IMAGES_MAX)
      return problem("workbench.report.problem.images", 422, { max: IMAGES_MAX });
    const images: StoredImage[] = [];
    const listed: ReportImage[] = [];
    for (const [i, item] of raw.entries()) {
      const x = (item ?? {}) as Record<string, unknown>;
      const data = typeof x.data === "string" ? x.data.replace(/^data:[^,]*,/u, "") : "";
      let bytes: Uint8Array;
      try {
        bytes = fromBase64(data);
      } catch {
        return problem("workbench.report.problem.image-type");
      }
      if (bytes.length === 0) return problem("workbench.report.problem.image-type");
      if (bytes.length > IMAGE_BYTES)
        return problem("workbench.report.problem.image-size", 413, {
          max: IMAGE_BYTES / 1024 / 1024,
        });
      const type = imageType(bytes);
      if (!type) return problem("workbench.report.problem.image-type");
      const name =
        typeof x.name === "string" && x.name.trim()
          ? x.name.trim().slice(0, 120)
          : `image-${String(i + 1)}`;
      images.push({ type, data });
      listed.push({ nr: i + 1, name, type, size: bytes.length });
    }
    const report: Report = {
      id: newId(),
      account,
      created: clock().toISOString(),
      text,
      details: (limitDetails(body.details ?? {}) ?? {}) as Record<string, unknown>,
      images: listed,
      done: null,
      doneBy: null,
    };
    await store.add(report, images);
    logger.info(
      "Problem reported",
      { id: report.id, images: listed.length },
      "workbench.log.line.problem-reported",
    );
    // The report is kept: a failing follow-up only goes to the log.
    await options.reported?.(report).catch((error: unknown) => {
      logger.warn(
        "Follow-up of a report failed",
        { error: String(error) },
        "workbench.log.line.report-follow-up-failed",
      );
    });
    return json({ id: report.id }, 201);
  }

  return {
    rules: [rule("*", `${path}*`, area)],
    store,
    async handle(request) {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      if (url.pathname === own || url.pathname === `${own}/mine`) {
        const account = await options.account(request);
        if (!account) return problem("not-signed-in", 401);
        if (url.pathname === own) {
          if (method !== "POST")
            return new Response(null, { status: 405, headers: { allow: "POST" } });
          return take(request, account);
        }
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET" } });
        return json(await store.mine(account));
      }
      if (url.pathname === path) {
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET" } });
        return json(await store.list(url.searchParams.get("done") === "1"));
      }
      const match = url.pathname
        .slice(path.length)
        .match(/^\/([\w-]{8,64})(?:\/(done)|\/images\/(\d))?$/u);
      if (!url.pathname.startsWith(`${path}/`) || !match) return null;
      const id = match[1] as string;
      if (match[2]) {
        if (method !== "PUT") return new Response(null, { status: 405, headers: { allow: "PUT" } });
        let done = true;
        try {
          done = ((await request.json()) as { done?: unknown }).done !== false;
        } catch {
          // no body: mark as done
        }
        const by = done ? ((await options.actor?.(request)) ?? "unknown") : null;
        const report = await store.setDone(id, by, clock().toISOString());
        return report ? json(report) : problem("not-found", 404);
      }
      if (match[3]) {
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET" } });
        const image = await store.image(id, Number(match[3]));
        if (!image) return problem("not-found", 404);
        return new Response(fromBase64(image.data), {
          headers: {
            "content-type": image.type,
            "cache-control": "private, no-store",
            "content-security-policy": "default-src 'none'",
            "x-content-type-options": "nosniff",
          },
        });
      }
      if (method === "GET" || method === "HEAD") {
        const report = await store.get(id);
        return report ? json(report) : problem("not-found", 404);
      }
      if (method === "DELETE") {
        await store.remove(id, clock().toISOString());
        logger.info("Report removed", { id }, "workbench.log.line.report-removed");
        return json(null, 204);
      }
      return new Response(null, { status: 405, headers: { allow: "GET, DELETE" } });
    },
    counter: () => store.countOpen(),
    overview: {
      area,
      async notices() {
        const [newest, ...others] = await store.list(false);
        if (!newest) return [];
        return [
          {
            key: "reports.open",
            level: "warn",
            area,
            text: {
              key: "workbench.reports.notice.open",
              values: { count: others.length + 1 },
            },
            action: {
              label: { key: "workbench.reports.notice.action" },
              href: `/workbench/${area}`,
            },
            date: newest.created,
          },
        ];
      },
    },
  };
}
