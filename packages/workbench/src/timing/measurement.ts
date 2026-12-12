/**
 * Timing in the browser (#76): per page the requests to the server, split into their parts. From
 * Ablago (motom001/dms), path web/src/messung.ts. Nothing is kept while the developer mode is off.
 */
import { readServerTiming, split, type RequestTiming } from "./timing.js";

export interface PageTiming {
  readonly path: string;
  readonly start: number;
  readonly requests: RequestTiming[];
  untilShown?: number;
}

export interface Measurement {
  readonly on: boolean;
  setOn(on: boolean): void;
  readonly page: PageTiming;
  /** A new page begins (the app calls it on navigation, before the page's requests start). */
  newPage(path?: string): void;
  subscribe(listener: () => void): () => void;
  /** `fetch` that measures while the mode is on. */
  fetch: typeof fetch;
}

export interface MeasurementOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  /** Resource Timing of an address; default from `performance`. */
  readonly resource?: (url: string) => PerformanceResourceTiming | undefined;
  readonly nextPaint?: (done: () => void) => void;
  readonly path?: () => string;
}

export function createMeasurement(options: MeasurementOptions = {}): Measurement {
  const base = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = options.now ?? (() => performance.now());
  const path = options.path ?? (() => `${location.pathname}${location.search}`);
  const resource =
    options.resource ??
    ((url: string) =>
      performance.getEntriesByName(new URL(url, location.href).href, "resource").at(-1) as
        PerformanceResourceTiming | undefined);
  const nextPaint =
    options.nextPaint ??
    ((done: () => void) => {
      requestAnimationFrame(() => requestAnimationFrame(done));
    });
  let on = false;
  let nr = 0;
  let page: PageTiming = { path: "", start: 0, requests: [] };
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  try {
    performance.setResourceTimingBufferSize(1000);
  } catch {
    // older browsers
  }

  const measured: typeof fetch = async (input, init) => {
    if (!on) return base(input, init);
    const counted = page;
    const start = now();
    const response = await base(input, init);
    const head = now();
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    // Read the body here, so parsing counts; the caller gets a fresh copy.
    const body = await response.arrayBuffer();
    const done = now();
    const parts = split(
      readServerTiming(response.headers.get("server-timing")),
      resource(url),
      head - start,
    );
    const timing: RequestTiming = {
      nr: (nr += 1),
      method,
      url,
      status: response.status,
      total: done - start,
      ...parts,
      parse: Math.max(0, done - head - (parts.transfer ?? 0)),
    };
    counted.requests.push(timing);
    tell();
    nextPaint(() => {
      const shown = now();
      timing.paint = shown - done;
      counted.untilShown = Math.max(counted.untilShown ?? 0, shown - counted.start);
      tell();
    });
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };

  return {
    get on() {
      return on;
    },
    setOn(value) {
      if (on === value) return;
      on = value;
      if (on) page = { path: path(), start: now(), requests: [] };
      tell();
    },
    get page() {
      return page;
    },
    newPage(at) {
      page = { path: at ?? path(), start: now(), requests: [] };
      try {
        performance.clearResourceTimings();
      } catch {
        // older browsers
      }
      tell();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    fetch: measured,
  };
}
