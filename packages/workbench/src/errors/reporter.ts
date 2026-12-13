/**
 * The browser side of reported errors (#69): catches errors and unhandled rejections of the page
 * and sends them, scrubbed, to the server. The same error is sent once a minute at most, and no
 * more than `perMinute` a minute in all, so a loop cannot flood the server.
 */
import { countsChanged } from "../web/changed.js";
import { cleanInput, fingerprint, type ErrorInput } from "./errors.js";

export interface ReporterOptions {
  /** Default "/api/client-errors". */
  readonly endpoint?: string;
  readonly version: string;
  /** Where the person is, e.g. the Workbench area or the page path (without ids). */
  readonly area?: () => string;
  readonly perMinute?: number;
  /** Tests pass their own. */
  readonly send?: (input: ErrorInput) => void;
  readonly target?: Pick<Window, "addEventListener" | "removeEventListener">;
  readonly clock?: () => number;
}

export interface Reporter {
  /** Reports an error caught by the app (e.g. an error boundary). */
  report(error: unknown): void;
  /** The last errors sent, newest last (for "Report a problem", #77). */
  recent(): readonly ErrorInput[];
  stop(): void;
}

const RECENT = 10;

export function installErrorReporter(options: ReporterOptions): Reporter {
  const endpoint = options.endpoint ?? "/api/client-errors";
  const clock = options.clock ?? Date.now;
  const perMinute = options.perMinute ?? 10;
  const target = options.target ?? window;
  const send =
    options.send ??
    ((input: ErrorInput) => {
      void fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      })
        // The navigation and the overview count it right away, not only after a reload (#172).
        .then((response) => {
          if (response.ok) countsChanged();
        })
        .catch(() => {
          // Reporting an error must never cause one.
        });
    });
  const seen = new Map<string, number>();
  let recent: ErrorInput[] = [];
  let minute = 0;
  let inMinute = 0;

  const report = (error: unknown) => {
    try {
      const e =
        error instanceof Error
          ? error
          : {
              name: "Error",
              message: typeof error === "string" ? error : (JSON.stringify(error) ?? String(error)),
              stack: "",
            };
      const input = cleanInput({
        source: "browser",
        name: e.name,
        message: e.message,
        stack: e.stack,
        area: options.area?.(),
        version: options.version,
      });
      if (!input) return;
      const now = clock();
      const id = fingerprint(input);
      const last = seen.get(id);
      if (last !== undefined && now - last < 60_000) return;
      if (Math.floor(now / 60_000) !== minute) {
        minute = Math.floor(now / 60_000);
        inMinute = 0;
      }
      if (inMinute >= perMinute) return;
      inMinute += 1;
      seen.set(id, now);
      recent = [...recent, input].slice(-RECENT);
      send(input);
    } catch {
      // never throw from here
    }
  };
  const onError = (event: Event) => {
    const e = event as ErrorEvent;
    report(e.error ?? e.message);
  };
  const onRejection = (event: Event) => {
    report((event as PromiseRejectionEvent).reason);
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return {
    report,
    recent: () => recent,
    stop() {
      target.removeEventListener("error", onError);
      target.removeEventListener("unhandledrejection", onRejection);
    },
  };
}
