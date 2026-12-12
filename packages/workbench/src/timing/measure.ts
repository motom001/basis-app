/**
 * Timing on the server (#76): measures each request and sends `Server-Timing` only when the
 * developer mode is on for the asking account. From Ablago (motom001/dms), paths
 * server/src/http/http.ts (haengeZeitmessungEin) and server/src/datenbank/messung.ts.
 *
 * Works with any store: wrap the app's store with `timedStore` and each query counts for the
 * request it runs in. Off, it costs one lookup of the account's switch per request (cached).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import type { Store } from "../ports.js";
import { serverTimingHeader, type ServerPhases } from "./timing.js";

interface Measuring {
  readonly arrived: number;
  started: number;
  store: number;
  storeCount: number;
  rights: number;
  json: number;
  /** Rights checks running now (overlapping ones count once), and since when. */
  rightsOpen: number;
  rightsSince: number;
  rightsStore: number;
}

export type Handler = (request: Request) => Promise<Response | null>;

export interface Timer {
  /**
   * Wraps the app's handler. `arrived` is when the request came in (`performance.now()`), if the
   * app knows it earlier than the handler.
   */
  wrap(handler: Handler, arrived?: (request: Request) => number | undefined): Handler;
  /** Counts the time of `work` as checking rights (store queries in it count as store). */
  rights<T>(work: () => Promise<T>): Promise<T>;
  /** Counts the time of one store query, synchronous or not. */
  store<T>(work: () => T): T;
  /** `JSON.stringify` that counts as JSON time. */
  json(value: unknown): string;
  /** The phases of the running request so far, for logs of slow requests. */
  current(): ServerPhases | undefined;
}

export interface TimerOptions {
  /** Is the developer mode on for the asking account? */
  readonly enabled: (request: Request) => Promise<boolean>;
  readonly now?: () => number;
}

export function createTimer(options: TimerOptions): Timer {
  const now = options.now ?? (() => performance.now());
  const storage = new AsyncLocalStorage<Measuring>();

  const phases = (m: Measuring, end: number): ServerPhases => ({
    wait: m.started - m.arrived,
    app: end - m.started,
    store: m.store,
    storeCount: m.storeCount,
    rights: Math.max(0, m.rights - m.rightsStore),
    json: m.json,
    total: end - m.arrived,
  });

  return {
    wrap(handler, arrived) {
      return async (request) => {
        const at = arrived?.(request) ?? now();
        const m: Measuring = {
          arrived: at,
          started: now(),
          store: 0,
          storeCount: 0,
          rights: 0,
          json: 0,
          rightsOpen: 0,
          rightsSince: 0,
          rightsStore: 0,
        };
        const response = await storage.run(m, () => handler(request));
        if (!response) return null;
        let on = false;
        try {
          on = await options.enabled(request);
        } catch {
          on = false;
        }
        if (!on) return response;
        const headers = new Headers(response.headers);
        headers.set("server-timing", serverTimingHeader(phases(m, now())));
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      };
    },
    async rights(work) {
      const m = storage.getStore();
      if (!m) return work();
      if (m.rightsOpen === 0) m.rightsSince = now();
      m.rightsOpen += 1;
      const storeBefore = m.store;
      try {
        return await work();
      } finally {
        m.rightsOpen -= 1;
        m.rightsStore += m.store - storeBefore;
        if (m.rightsOpen === 0) m.rights += now() - m.rightsSince;
      }
    },
    store(work) {
      const m = storage.getStore();
      if (!m) return work();
      const start = now();
      const done = () => {
        m.store += now() - start;
        m.storeCount += 1;
      };
      let result: ReturnType<typeof work>;
      try {
        result = work();
      } catch (error) {
        done();
        throw error;
      }
      if (result instanceof Promise) return result.finally(done) as typeof result;
      done();
      return result;
    },
    json(value) {
      const m = storage.getStore();
      const start = now();
      const text = JSON.stringify(value);
      if (m) m.json += now() - start;
      return text;
    },
    current() {
      const m = storage.getStore();
      return m ? phases(m, now()) : undefined;
    },
  };
}

/**
 * Any store whose methods return promises, with each call counted as a store query: e.g.
 * `timedStore(timer, sqliteStore)`. Properties that are not functions pass as they are.
 */
export function timedStore<T extends object>(timer: Timer, store: T): T {
  return new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (typeof value === "object" && value !== null && !Array.isArray(value))
        return timedStore(timer, value);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) =>
        timer.store(() => (value as (...a: unknown[]) => unknown).apply(target, args));
    },
  });
}

/** Where each account's developer mode is kept. */
export const DEVELOPER_KEY = "workbench.timing.developer:";

/** The switch per account, with a short cache so "off" costs almost nothing. */
export function developerMode(store: Store, cacheMs = 10_000, clock = () => Date.now()) {
  const cache = new Map<string, { on: boolean; at: number }>();
  return {
    async isOn(account: string | null): Promise<boolean> {
      if (!account) return false;
      const hit = cache.get(account);
      if (hit && clock() - hit.at < cacheMs) return hit.on;
      const on = (await store.get<boolean>(`${DEVELOPER_KEY}${account}`)) === true;
      cache.set(account, { on, at: clock() });
      return on;
    },
    async set(account: string, on: boolean): Promise<void> {
      await store.set(`${DEVELOPER_KEY}${account}`, on ? true : null);
      cache.set(account, { on, at: clock() });
    },
  };
}
