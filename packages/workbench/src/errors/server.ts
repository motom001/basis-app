/**
 * Reported errors on the server (#69). After Ablago (motom001/dms), path
 * server/src/system/fehlermeldungen.ts.
 *
 * - `POST <collect>` (default `/api/client-errors`): the browser reports an error. Not a Workbench
 *   route: every signed-in person's browser sends here, so the app mounts it with its own sign-in
 *   check. Limited per minute, so a loop in a page cannot flood the store.
 * - `capture(error, area)`: the app's error handler reports a server error.
 * - `GET <api>/errors?done=1`, `GET <api>/errors/<id>`, `PUT <api>/errors/<id>/done`,
 *   `DELETE <api>/errors/<id>`: the Workbench list, bound to the `errors` area.
 *
 * `counter` gives the open count for the navigation, `overview` a card for the overview (#51).
 */
import type { Logger } from "../ports.js";
import { SILENT } from "../ports.js";
import { rule, type RouteRule } from "../server/routes.js";
import { cleanInput, type ErrorGroup } from "./errors.js";
import { memoryErrorStore, type ErrorStore } from "./store.js";

export interface ErrorsServerOptions {
  readonly store?: ErrorStore;
  /** Version of the server, kept with server errors. */
  readonly version: string;
  /** Who is acting (name or account id), for "done by". */
  readonly actor?: (request: Request) => Promise<string>;
  readonly area?: string;
  readonly api?: string;
  /** Where browsers send errors; default "/api/client-errors". */
  readonly collect?: string;
  /** At most this many reports a minute from browsers; default 60. */
  readonly perMinute?: number;
  readonly clock?: () => Date;
  readonly logger?: Logger;
}

export interface ErrorsCard {
  readonly id: string;
  readonly area: string;
  readonly title: { readonly key: string };
  readonly value: number;
  readonly sub?: { readonly key: string; readonly values?: Readonly<Record<string, number>> };
  readonly href: string;
}

export interface ErrorsServer {
  readonly rules: readonly RouteRule[];
  readonly store: ErrorStore;
  handle(request: Request): Promise<Response | null>;
  /** Reports a server error; never throws. */
  capture(error: unknown, area?: string): Promise<void>;
  /** Count of open errors for the navigation (`counters`). */
  counter(): Promise<number>;
  readonly overview: {
    readonly area: string;
    cards(): Promise<readonly ErrorsCard[]>;
    /** A yellow notice while errors are open, so the area and the overview get a badge (#172). */
    notices(): Promise<readonly ErrorsNotice[]>;
  };
}

export interface ErrorsNotice {
  readonly key: string;
  readonly level: "warn";
  readonly area: string;
  readonly text: { readonly key: string; readonly values: Readonly<Record<string, number>> };
  readonly action: { readonly label: { readonly key: string }; readonly href: string };
  readonly date: string;
}

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createErrorsServer(options: ErrorsServerOptions): ErrorsServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const area = options.area ?? "errors";
  const collect = options.collect ?? "/api/client-errors";
  const store = options.store ?? memoryErrorStore();
  const clock = options.clock ?? (() => new Date());
  const logger = options.logger ?? SILENT;
  const perMinute = options.perMinute ?? 60;
  const path = `${api}/errors`;
  let minute = 0;
  let inMinute = 0;

  const server: ErrorsServer = {
    rules: [rule("*", `${path}*`, area)],
    store,
    async handle(request) {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      if (url.pathname === collect) {
        if (method !== "POST")
          return new Response(null, { status: 405, headers: { allow: "POST" } });
        const now = Math.floor(clock().getTime() / 60_000);
        if (now !== minute) {
          minute = now;
          inMinute = 0;
        }
        inMinute += 1;
        if (inMinute > perMinute) return json({ error: "too-many" }, 429);
        let body: unknown;
        try {
          body = JSON.parse((await request.text()).slice(0, 32_000));
        } catch {
          return json({ error: "not-json" }, 400);
        }
        const input = cleanInput({ ...(body as object), source: "browser" });
        if (!input) return json({ error: "not-an-error" }, 422);
        await store.record(input, clock().toISOString());
        return json(null, 204);
      }
      if (url.pathname === path) {
        if (method !== "GET" && method !== "HEAD")
          return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
        return json(await store.list(url.searchParams.get("done") === "1"));
      }
      const match = url.pathname.slice(path.length).match(/^\/([0-9a-f]{16})(\/done)?$/u);
      if (!url.pathname.startsWith(`${path}/`) || !match) return null;
      const id = match[1] as string;
      if (match[2]) {
        if (method !== "PUT") return new Response(null, { status: 405, headers: { allow: "PUT" } });
        let body: unknown = {};
        try {
          body = await request.json();
        } catch {
          // no body: mark as done
        }
        const done = !(
          body &&
          typeof body === "object" &&
          (body as { done?: unknown }).done === false
        );
        const by = done ? ((await options.actor?.(request)) ?? "unknown") : null;
        const group = await store.setDone(id, by, clock().toISOString());
        if (!group) return json({ error: "not-found" }, 404);
        logger.info(
          done ? "Reported error marked as done" : "Reported error open again",
          { id },
          done ? "workbench.log.line.error-done" : "workbench.log.line.error-open",
        );
        return json(group);
      }
      if (method === "GET" || method === "HEAD") {
        const group = await store.get(id);
        return group ? json(group) : json({ error: "not-found" }, 404);
      }
      if (method === "DELETE") {
        await store.remove(id);
        logger.info("Reported error removed", { id }, "workbench.log.line.error-removed");
        return json(null, 204);
      }
      return new Response(null, { status: 405, headers: { allow: "GET, HEAD, DELETE" } });
    },
    async capture(error, errorArea) {
      try {
        const e = error instanceof Error ? error : new Error(String(error));
        const input = cleanInput({
          source: "server",
          name: e.name,
          message: e.message,
          stack: e.stack,
          area: errorArea,
          version: options.version,
        });
        if (input) await store.record(input, clock().toISOString());
      } catch (failure) {
        logger.error(
          "Server error could not be kept",
          { error: String(failure) },
          "workbench.log.line.error-not-kept",
        );
      }
    },
    counter: () => store.countOpen(),
    overview: {
      area,
      async notices() {
        const open = await store.list(false);
        if (open.length === 0) return [];
        return [
          {
            key: "errors.open",
            level: "warn" as const,
            area,
            text: { key: "workbench.errors.notice.open", values: { count: open.length } },
            action: {
              label: { key: "workbench.errors.notice.action" },
              href: `/workbench/${area}`,
            },
            // When the newest open error came last.
            date: open.map((g: ErrorGroup) => g.last).reduce((a, b) => (a > b ? a : b)),
          },
        ];
      },
      async cards() {
        const open = await store.list(false);
        const lastDay = clock().getTime() - 86_400_000;
        return [
          {
            id: "errors.open",
            area,
            title: { key: "workbench.errors.card.title" },
            value: open.length,
            sub: {
              key: "workbench.errors.card.sub",
              values: {
                count: open.filter((g: ErrorGroup) => Date.parse(g.last) >= lastDay).length,
              },
            },
            href: `/workbench/${area}`,
          },
        ];
      },
    },
  };
  return server;
}
