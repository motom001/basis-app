/**
 * The measuring point for external services (#66). From Ablago (motom001/dms), path
 * server/src/system/externmessung.ts, without AI tokens, prices and budget.
 *
 * Every connection reports here: `measure()` times a call, `record()` takes one measured
 * elsewhere (the package runner measures in its own process and hands the values back),
 * `measuredFetch()` wraps `fetch` for a service. Only metadata is kept; nothing leaves the app.
 */
import type { Logger } from "../ports.js";
import { SILENT } from "../ports.js";
import {
  FAILING_IN_A_ROW,
  figures,
  isTimeout,
  monthKey,
  MONTHS,
  RAW_DAYS,
  type Call,
  type CallResult,
  type KeptCall,
  type ServiceLine,
  type ServicesAnswer,
} from "./services.js";
import { memoryCallStore, type CallStore } from "./store.js";

export interface Probe {
  /** The first answer is here (head, greeting, connection). */
  first(): void;
  bytes(sent: number, received: number): void;
  /** Sets the result outright (e.g. an answer 5xx without an exception). */
  result(result: CallResult): void;
}

export interface CallKind {
  readonly service: string;
  readonly package?: string | null;
  readonly purpose?: string | null;
}

export interface MeterOptions {
  readonly store?: CallStore;
  /** Account (id) of the running request, e.g. from AsyncLocalStorage; `null` in the background. */
  readonly account?: () => string | null;
  readonly clock?: () => Date;
  readonly logger?: Logger;
}

export interface ServiceMeter {
  measure<T>(kind: CallKind, work: (probe: Probe) => Promise<T>): Promise<T>;
  /** Takes a call measured elsewhere. Never throws. */
  record(call: Call, options?: { readonly background?: boolean }): void;
  /** `fetch` that measures every call as this service; never keeps the URL or the body. */
  measuredFetch(kind: CallKind, base?: typeof fetch): typeof fetch;
  /** Figures per service (and package) of the last `hours`, this month's sums, the last calls. */
  overview(hours: number, pkg?: string): Promise<ServicesAnswer>;
  /** Raw calls older than RAW_DAYS into monthly sums, sums older than MONTHS away. */
  cleanup(): Promise<void>;
  /** Writes are done (tests, shutting down). */
  settled(): Promise<void>;
}

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());
const size = (body: unknown): number => {
  if (typeof body === "string") return new TextEncoder().encode(body).length;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof Blob) return body.size;
  if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString()).length;
  return 0;
};

export function createServiceMeter(options: MeterOptions = {}): ServiceMeter {
  const store = options.store ?? memoryCallStore();
  const clock = options.clock ?? (() => new Date());
  const logger = options.logger ?? SILENT;
  const pending = new Set<Promise<void>>();
  let lastCleanup = 0;

  const meter: ServiceMeter = {
    async measure(kind, work) {
      const start = now();
      let first: number | null = null;
      let sent = 0;
      let received = 0;
      let set: CallResult | null = null;
      const probe: Probe = {
        first: () => {
          first ??= now() - start;
        },
        bytes: (s, r) => {
          sent += Math.max(0, s || 0);
          received += Math.max(0, r || 0);
        },
        result: (r) => {
          set = r;
        },
      };
      const end = (result: CallResult) => {
        meter.record({
          service: kind.service,
          package: kind.package ?? null,
          purpose: kind.purpose ?? null,
          firstMs: first ?? (result === "ok" ? now() - start : null),
          ms: now() - start,
          sent,
          received,
          result: set ?? result,
        });
      };
      try {
        const value = await work(probe);
        end("ok");
        return value;
      } catch (error) {
        end(isTimeout(error) ? "timeout" : "error");
        throw error;
      }
    },
    record(call, recordOptions = {}) {
      try {
        const kept: KeptCall = {
          service: call.service.slice(0, 40),
          package: call.package ? call.package.slice(0, 100) : null,
          purpose: call.purpose ? call.purpose.slice(0, 60) : null,
          firstMs: call.firstMs === null ? null : Math.round(Math.max(0, call.firstMs)),
          ms: Math.round(Math.max(0, call.ms)),
          sent: Math.round(Math.max(0, call.sent)),
          received: Math.round(Math.max(0, call.received)),
          result: call.result,
          time: clock().toISOString(),
          account: recordOptions.background ? null : (options.account?.() ?? null),
        };
        const write = store
          .add(kept)
          .catch((error: unknown) => {
            logger.error(
              "Call of an external service not kept",
              { error: String(error) },
              "workbench.log.line.call-not-kept",
            );
          })
          .finally(() => pending.delete(write));
        pending.add(write);
        if (Date.now() - lastCleanup > 3_600_000) {
          lastCleanup = Date.now();
          void meter.cleanup();
        }
      } catch (error) {
        logger.error(
          "Call of an external service not measured",
          { error: String(error) },
          "workbench.log.line.call-not-measured",
        );
      }
    },
    measuredFetch(kind, base = (...a) => fetch(...a)) {
      return (async (input: RequestInfo | URL, init?: RequestInit) =>
        meter.measure(kind, async (probe) => {
          const response = await base(input, init);
          probe.first();
          const length = Number(response.headers.get("content-length") ?? 0);
          probe.bytes(size(init?.body), Number.isFinite(length) ? length : 0);
          if (response.status >= 500 || response.status === 429) probe.result("error");
          return response;
        })) as typeof fetch;
    },
    async overview(hours, pkg) {
      await meter.settled();
      const h = Math.min(24 * RAW_DAYS, Math.max(1, Math.round(hours) || 24));
      const at = clock();
      const list = await store.calls(new Date(at.getTime() - h * 3_600_000), 50_000, pkg);
      const monthStart = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
      const month = (await store.calls(monthStart, 200_000, pkg)).filter(
        (c) => monthKey(new Date(c.time)) === monthKey(at),
      );
      const key = (c: { service: string; package: string | null }) =>
        `${c.service}\u0000${c.package ?? ""}`;
      const groups = new Map<string, KeptCall[]>();
      for (const c of list) groups.set(key(c), [...(groups.get(key(c)) ?? []), c]);
      const inMonth = new Map<string, KeptCall[]>();
      for (const c of month) inMonth.set(key(c), [...(inMonth.get(key(c)) ?? []), c]);
      for (const [k, calls] of inMonth) if (!groups.has(k)) groups.set(k, calls.slice(0, 0));
      const services: ServiceLine[] = [...groups.entries()]
        .map(([k, calls]) => {
          const m = inMonth.get(k) ?? [];
          const sample = calls[0] ?? m[0];
          let failing = 0;
          for (const c of calls.length ? calls : m) {
            if (c.result === "ok") break;
            failing += 1;
          }
          return {
            service: sample?.service ?? "",
            package: sample?.package ?? null,
            ...figures(calls),
            failingInARow: failing,
            month: {
              calls: m.length,
              errors: m.filter((c) => c.result !== "ok").length,
              sent: m.reduce((n, c) => n + c.sent, 0),
              received: m.reduce((n, c) => n + c.received, 0),
            },
          };
        })
        .sort(
          (a, b) =>
            a.service.localeCompare(b.service) || (a.package ?? "").localeCompare(b.package ?? ""),
        );
      return {
        hours: h,
        month: monthKey(at),
        services,
        last: list.slice(0, 20),
        months: (await store.months()).filter((s) => s.month !== monthKey(at)),
        rawDays: RAW_DAYS,
        keptMonths: MONTHS,
      };
    },
    async cleanup() {
      const at = clock();
      try {
        await store.compact(
          new Date(at.getTime() - RAW_DAYS * 86_400_000),
          new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - MONTHS + 1, 1)),
        );
      } catch (error) {
        logger.warn(
          "Calls of external services not compacted",
          { error: String(error) },
          "workbench.log.line.calls-not-compacted",
        );
      }
    },
    async settled() {
      await Promise.all([...pending]);
    },
  };
  return meter;
}

export { FAILING_IN_A_ROW };
