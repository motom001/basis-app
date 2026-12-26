import dc from "node:diagnostics_channel";
import type postgres from "postgres";

/**
 * From Ablago (motom001/dms), path server/src/datenbank/poolmessung.ts: where an app waits under load. How long
 * queries wait for a free connection and how many connections are busy, measured per process and added up over all.
 *
 * The driver reports through `node:diagnostics_channel` when a query was queued and when it was sent, and how long a
 * transaction waited for its connection. The meter runs only while someone asks and `METER_ON_MS` longer; otherwise
 * it costs nothing. Waits are counted in fixed classes, so that a load test can take p95 of the difference between
 * two readings, over all processes.
 */

/** Upper limits of the classes in milliseconds; the last class is everything above. */
export const WAIT_CLASSES_MS: readonly number[] = [
  1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000, 3000,
  5000, 7000, 10_000, 15_000, 20_000, 30_000,
];
export const METER_ON_MS = 3 * 60_000;
/** Highest values count for this time. */
export const METER_WINDOW_MS = 10_000;
const SAMPLE_MS = 250;

export function waitClass(ms: number): number {
  const index = WAIT_CLASSES_MS.findIndex((limit) => ms <= limit);
  return index < 0 ? WAIT_CLASSES_MS.length : index;
}

const emptyClasses = () => Array.from({ length: WAIT_CLASSES_MS.length + 1 }, () => 0);

/** The upper limit of the class a share of all waits stays below; null without waits or above the last class. */
export function quantileOf(classes: readonly number[], share: number): number | null {
  const total = classes.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const goal = Math.ceil(share * total);
  let sum = 0;
  const index = classes.findIndex((count) => (sum += count) >= goal);
  return WAIT_CLASSES_MS[index] ?? null;
}

export interface MeterReading {
  on: boolean;
  /** Waits per class since the meter was made; one more than `WAIT_CLASSES_MS`. */
  classes: number[];
  count: number;
  /** Longest wait in the window. */
  longestMs: number | null;
  max: number;
  open: number;
  busy: number;
  busyPeak: number;
  waitingPeak: number;
}

interface Stats {
  connections: number;
  idle: number;
  waiting: number;
}

interface Second {
  second: number;
  waited: number;
  busy: number;
  waiting: number;
}

/** One per process; `on()` switches it on for `METER_ON_MS`. */
export class PoolMeter {
  readonly max: number;
  readonly #sql: postgres.Sql;
  readonly #clock: () => number;
  readonly #classes = emptyClasses();
  #count = 0;
  #seconds: Second[] = [];
  #until = 0;
  #timer: NodeJS.Timeout | undefined;
  // Only asyncEnd: Node subscribes to what is given, the types ask for all five.
  readonly #onQuery = {
    asyncEnd: (context: unknown) => this.#queryDone(context),
  } as unknown as dc.TracingChannelSubscribers<object>;
  readonly #onPool = (message: unknown) => {
    const event = message as { event?: string; waited?: number };
    if (event.event === "lease" && typeof event.waited === "number") this.#note(event.waited);
  };

  constructor(sql: postgres.Sql, max: number, clock: () => number = Date.now) {
    this.#sql = sql;
    this.max = max;
    this.#clock = clock;
  }

  /** Switches the meter on, or keeps it on for longer. */
  on(): void {
    this.#until = this.#clock() + METER_ON_MS;
    if (this.#timer) return;
    dc.tracingChannel("postgres:query").subscribe(this.#onQuery);
    dc.subscribe("postgres:pool", this.#onPool);
    this.#timer = setInterval(() => {
      if (this.#clock() > this.#until) this.off();
      else this.#sample();
    }, SAMPLE_MS);
    this.#timer.unref();
  }

  off(): void {
    if (!this.#timer) return;
    clearInterval(this.#timer);
    this.#timer = undefined;
    dc.tracingChannel("postgres:query").unsubscribe(this.#onQuery);
    dc.unsubscribe("postgres:pool", this.#onPool);
  }

  read(): MeterReading {
    if (this.#timer) this.#sample();
    const from = this.#windowStart();
    const recent = this.#seconds.filter((s) => s.second > from);
    const waits = recent.map((s) => s.waited).filter((ms) => ms >= 0);
    const stats = this.#stats();
    const busy = stats ? stats.connections - stats.idle : 0;
    return {
      on: this.#timer !== undefined,
      classes: [...this.#classes],
      count: this.#count,
      longestMs: waits.length ? Math.round(Math.max(...waits) * 10) / 10 : null,
      max: this.max,
      open: stats?.connections ?? 0,
      busy,
      busyPeak: Math.max(busy, ...recent.map((s) => s.busy)),
      waitingPeak: Math.max(stats?.waiting ?? 0, ...recent.map((s) => s.waiting)),
    };
  }

  #windowStart(): number {
    return Math.floor(this.#clock() / 1000) - Math.ceil(METER_WINDOW_MS / 1000);
  }

  #stats(): Stats | null {
    try {
      return (this.#sql as unknown as { stats?: Stats }).stats ?? null;
    } catch {
      return null;
    }
  }

  #second(): Second {
    const second = Math.floor(this.#clock() / 1000);
    const last = this.#seconds.at(-1);
    if (last?.second === second) return last;
    const from = this.#windowStart();
    const fresh = { second, waited: -1, busy: 0, waiting: 0 };
    this.#seconds = [...this.#seconds.filter((s) => s.second > from), fresh];
    return fresh;
  }

  #note(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    const index = waitClass(ms);
    this.#classes[index] = (this.#classes[index] ?? 0) + 1;
    this.#count++;
    const second = this.#second();
    second.waited = Math.max(second.waited, ms);
  }

  #queryDone(context: unknown): void {
    const { queued, sent } = (context ?? {}) as { queued?: number; sent?: number | null };
    if (typeof queued === "number" && typeof sent === "number") this.#note(sent - queued);
  }

  #sample(): void {
    const stats = this.#stats();
    if (!stats) return;
    const second = this.#second();
    second.busy = Math.max(second.busy, stats.connections - stats.idle);
    second.waiting = Math.max(second.waiting, stats.waiting);
  }
}

/** Several processes: counts and connections added up, of the longest wait the highest. */
export function sumReadings(
  readings: readonly (MeterReading | null | undefined)[],
): MeterReading | null {
  const all = readings.filter((r): r is MeterReading => Boolean(r));
  if (!all.length) return null;
  const sum = (value: (r: MeterReading) => number) => all.reduce((n, r) => n + value(r), 0);
  const waits = all.map((r) => r.longestMs).filter((ms): ms is number => ms !== null);
  return {
    on: all.every((r) => r.on),
    classes: emptyClasses().map((_, index) => sum((r) => r.classes[index] ?? 0)),
    count: sum((r) => r.count),
    longestMs: waits.length ? Math.max(...waits) : null,
    max: sum((r) => r.max),
    open: sum((r) => r.open),
    busy: sum((r) => r.busy),
    busyPeak: sum((r) => r.busyPeak),
    waitingPeak: sum((r) => r.waitingPeak),
  };
}

/** Sessions of this database over all processes and servers, without the one that asks. */
export interface SessionCounts {
  /** Waiting for a lock, and the longest of these waits (null before PostgreSQL 14). */
  blocked: number;
  blockedMs: number | null;
  active: number;
  open: number;
}

/** Null when the database does not tell. */
export async function sessionCounts(sql: postgres.Sql): Promise<SessionCounts | null> {
  try {
    const [row] = await sql`
      SELECT count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS blocked,
        count(*) FILTER (WHERE state = 'active')::int AS active, count(*)::int AS open
      FROM pg_stat_activity
      WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()`;
    if (!row) return null;
    const blockedMs = row.blocked > 0 ? await longestBlock(sql) : 0;
    return { blocked: row.blocked, blockedMs, active: row.active, open: row.open };
  } catch {
    return null;
  }
}

async function longestBlock(sql: postgres.Sql): Promise<number | null> {
  try {
    const [row] = await sql`
      SELECT round(max(extract(epoch FROM clock_timestamp() - waitstart)) * 1000)::int AS ms
      FROM pg_locks WHERE NOT granted AND waitstart IS NOT NULL`;
    return row?.ms ?? null;
  } catch {
    return null;
  }
}
