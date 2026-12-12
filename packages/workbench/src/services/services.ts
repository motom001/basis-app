/**
 * External services (#66): types and figures that the server and the page share. From Ablago
 * (motom001/dms), path shared/src/extern.ts, without AI tokens, prices and budget (ADR 0002,
 * section 5: in the other apps the AI calls the app, so the app cannot see the cost).
 *
 * Only metadata: service, package, purpose, account id, durations, bytes and the result. Never
 * contents, addresses, subjects, URLs or secrets. Browser-safe, no Node here.
 */

/** ok; error (an answer with an error, or no connection); timeout. */
export type CallResult = "ok" | "error" | "timeout";

/** One measured call of an external service. */
export interface Call {
  /** e.g. "smtp", "imap", "oidc", "net", "github": a fixed name, never a URL. */
  readonly service: string;
  /** The package that made the call; `null` = the app. */
  readonly package: string | null;
  /** What for (e.g. "fetch", "send"); never free text of a package. */
  readonly purpose: string | null;
  /** Until the first answer (ms); `null` = no answer. */
  readonly firstMs: number | null;
  readonly ms: number;
  readonly sent: number;
  readonly received: number;
  readonly result: CallResult;
}

/** A call as kept. */
export interface KeptCall extends Call {
  readonly time: string;
  /** Account (id) of the request that caused it; `null` in the background. */
  readonly account: string | null;
}

/** Raw calls this many days; after that only monthly sums. */
export const RAW_DAYS = 35;
/** Monthly sums this many months. */
export const MONTHS = 24;
/** A service counts as failing after this many failed calls in a row. */
export const FAILING_IN_A_ROW = 3;

export interface Figures {
  readonly calls: number;
  readonly errors: number;
  readonly timeouts: number;
  readonly meanMs: number | null;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
  /** Mean until the first answer. */
  readonly firstMs: number | null;
  readonly sent: number;
  readonly received: number;
  readonly last: string | null;
}

/** Percentile (0–100) over sorted values, nearest rank. */
export function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i] ?? null;
}

export function figures(
  list: readonly (Pick<Call, "ms" | "firstMs" | "result" | "sent" | "received"> & {
    readonly time?: string;
  })[],
): Figures {
  const ms = list.map((c) => c.ms).sort((a, b) => a - b);
  const first = list.map((c) => c.firstMs).filter((x): x is number => x !== null);
  const sum = (pick: (c: (typeof list)[number]) => number) => list.reduce((n, c) => n + pick(c), 0);
  const round = (x: number | null) => (x === null ? null : Math.round(x));
  return {
    calls: list.length,
    errors: list.filter((c) => c.result === "error").length,
    timeouts: list.filter((c) => c.result === "timeout").length,
    meanMs: ms.length ? Math.round(sum((c) => c.ms) / ms.length) : null,
    p50Ms: round(percentile(ms, 50)),
    p95Ms: round(percentile(ms, 95)),
    firstMs: first.length ? Math.round(first.reduce((n, x) => n + x, 0) / first.length) : null,
    sent: sum((c) => c.sent),
    received: sum((c) => c.received),
    last: list.reduce<string | null>((m, c) => (c.time && (!m || c.time > m) ? c.time : m), null),
  };
}

/** Sum per service, package and month. */
export interface MonthSum {
  readonly month: string;
  readonly service: string;
  readonly package: string | null;
  readonly calls: number;
  readonly errors: number;
  readonly ms: number;
  readonly sent: number;
  readonly received: number;
}

export const monthKey = (d: Date) =>
  `${String(d.getUTCFullYear())}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** One line of the list: a service (of a package) with its figures and this month's sum. */
export interface ServiceLine extends Figures {
  readonly service: string;
  readonly package: string | null;
  /** Failed calls in a row up to the last one. */
  readonly failingInARow: number;
  readonly month: {
    readonly calls: number;
    readonly errors: number;
    readonly sent: number;
    readonly received: number;
  };
}

/** What `GET <api>/services` answers. */
export interface ServicesAnswer {
  readonly hours: number;
  readonly month: string;
  readonly services: readonly ServiceLine[];
  /** The last calls, newest first. */
  readonly last: readonly KeptCall[];
  /** Monthly sums of earlier months, newest first. */
  readonly months: readonly MonthSum[];
  readonly rawDays: number;
  readonly keptMonths: number;
}

/** Is an error a timeout? (AbortSignal.timeout, socket time limits, the runner) */
export function isTimeout(error: unknown): boolean {
  const e = error as { name?: string; code?: string; message?: string } | null;
  return (
    !!e &&
    (e.name === "TimeoutError" ||
      /^(ETIMEDOUT|ETIMEOUT|ESOCKETTIMEDOUT|ECONNECTIONTIMEOUT|UND_ERR_.*TIMEOUT)$/u.test(
        String(e.code ?? ""),
      ) ||
      /timeout|timed out/iu.test(String(e.message ?? "")))
  );
}
