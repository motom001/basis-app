/**
 * Timing for the developer mode (#76), browser-safe part: write and read `Server-Timing`, and
 * merge it with the browser's Resource Timing into one split per request. From Ablago
 * (motom001/dms), path shared/src/zeitmessung.ts.
 *
 * The parts, in the order a request runs through them:
 * - wait (browser): the request waits in the browser, e.g. six requests to the server already run
 * - line: way there and back without the time in the server (an estimate)
 * - wait (server): from arrival until the handler starts
 * - rights: checking rights, without the store queries in it
 * - store: count and time of the store queries
 * - processing: the rest of the time in the handler
 * - JSON: turning the answer into text on the server
 * - transfer: sending the answer to the browser
 * - parse: reading the answer in the browser
 * - paint: until the browser has drawn the result
 */

/** What the server measured for one request, in ms. */
export interface ServerPhases {
  /** From arrival until the handler. */
  readonly wait: number;
  /** Time in the handler, store and rights included. */
  readonly app: number;
  readonly store: number;
  readonly storeCount: number;
  readonly rights: number;
  readonly json: number;
  /** All of it, from arrival until the answer was ready. */
  readonly total: number;
}

const d = (x: number) => Math.max(0, x).toFixed(1);

/** The `Server-Timing` header for the phases. */
export function serverTimingHeader(p: ServerPhases): string {
  return [
    `wait;dur=${d(p.wait)}`,
    `app;dur=${d(p.app)}`,
    `store;dur=${d(p.store)};desc="${String(p.storeCount)}"`,
    `rights;dur=${d(p.rights)}`,
    `json;dur=${d(p.json)}`,
    `total;dur=${d(p.total)}`,
  ].join(", ");
}

export interface ReadTiming {
  readonly values: Readonly<Record<string, number>>;
  readonly storeCount?: number;
}

/** Reads `Server-Timing`: name → duration (ms), and the count of store queries from `desc`. */
export function readServerTiming(header: string | null | undefined): ReadTiming {
  const values: Record<string, number> = {};
  let storeCount: number | undefined;
  for (const part of (header ?? "").split(",")) {
    const name = /^\s*([\w-]+)/u.exec(part)?.[1];
    const dur = /;\s*dur=([\d.]+)/u.exec(part)?.[1];
    if (!name || dur === undefined) continue;
    values[name] = Number(dur);
    if (name === "store") {
      const count = /;\s*desc="?(\d+)"?/u.exec(part)?.[1];
      if (count !== undefined) storeCount = Number(count);
    }
  }
  return storeCount === undefined ? { values } : { values, storeCount };
}

/** Points in time from Resource Timing (ms since the page started); 0 = unknown. */
export interface ResourceTimes {
  readonly startTime: number;
  readonly requestStart: number;
  readonly responseStart: number;
  readonly responseEnd: number;
  readonly connectStart: number;
  readonly connectEnd: number;
}

export interface RequestTiming {
  readonly nr: number;
  readonly method: string;
  readonly url: string;
  readonly status: number;
  /** From the call until the answer was read, in the browser. */
  readonly total: number;
  readonly waitBrowser?: number;
  readonly line?: number;
  readonly waitServer?: number;
  readonly rights?: number;
  readonly processing?: number;
  readonly store?: number;
  readonly storeCount?: number;
  readonly json?: number;
  readonly transfer?: number;
  readonly parse: number;
  paint?: number;
}

export type TimingSplit = Pick<
  RequestTiming,
  | "waitBrowser"
  | "line"
  | "waitServer"
  | "rights"
  | "processing"
  | "store"
  | "storeCount"
  | "json"
  | "transfer"
>;

const set = <K extends keyof TimingSplit>(key: K, value: TimingSplit[K] | undefined) =>
  value === undefined ? {} : { [key]: value };

/** Merges Resource Timing (browser) and Server-Timing into one split. */
export function split(
  st: ReadTiming,
  rt: ResourceTimes | undefined,
  fallbackRoundTrip: number,
): TimingSplit {
  const v = st.values;
  const positive = (x: number) => Math.max(0, x);
  const app = v.app;
  const server = v.total ?? app;
  const known = rt && rt.responseStart > 0 && rt.requestStart > 0 ? rt : undefined;
  const connect = known ? positive(known.connectEnd - known.connectStart) : 0;
  const roundTrip = known ? known.responseStart - known.requestStart + connect : fallbackRoundTrip;
  return {
    ...set(
      "waitBrowser",
      known ? positive(known.requestStart - known.startTime - connect) : undefined,
    ),
    ...set("line", server === undefined ? undefined : positive(roundTrip - server)),
    ...set("waitServer", v.wait),
    ...set("rights", v.rights),
    ...set(
      "processing",
      app === undefined ? undefined : positive(app - (v.store ?? 0) - (v.rights ?? 0)),
    ),
    ...set("store", v.store),
    ...set("storeCount", st.storeCount),
    ...set("json", v.json),
    ...set(
      "transfer",
      rt && rt.responseEnd > 0 && rt.responseStart > 0
        ? positive(rt.responseEnd - rt.responseStart)
        : undefined,
    ),
  };
}

/** The parts in the order of the run, for the bar and the list. */
export const PARTS = [
  "waitBrowser",
  "line",
  "waitServer",
  "rights",
  "store",
  "processing",
  "json",
  "transfer",
  "parse",
  "paint",
] as const satisfies readonly (keyof RequestTiming)[];
export type Part = (typeof PARTS)[number];

/** A page's measurement as text, for support. */
export function timingText(page: {
  readonly path: string;
  readonly requests: readonly RequestTiming[];
  readonly untilShown?: number;
}): string {
  const ms = (x: number | undefined) => (x === undefined ? "–" : `${x.toFixed(1)} ms`);
  return [
    `Page: ${page.path}${page.untilShown === undefined ? "" : ` · until shown ${ms(page.untilShown)}`}`,
    ...page.requests.map((r) =>
      [
        `${r.method} ${r.url} ${String(r.status)} · ${ms(r.total + (r.paint ?? 0))}`,
        ...PARTS.filter((p) => r[p] !== undefined).map(
          (p) =>
            `  ${p}: ${ms(r[p])}${p === "store" && r.storeCount !== undefined ? ` (${String(r.storeCount)})` : ""}`,
        ),
      ].join("\n"),
    ),
  ].join("\n");
}
