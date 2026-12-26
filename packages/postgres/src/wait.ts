import type postgres from "postgres";
import { poolUsage, type PoolUsage } from "./client.js";

/** From Ablago (motom001/dms), path server/src/datenbank/db.ts: how long requests wait for a free connection. */

/** From this wait on `onSlow` is called. */
export const SLOW_WAIT_MS = 10_000;
const KEEP_MS = 60_000;

export interface WaitProbeOptions {
  /** Called once while a probe waits longer than `slowMs`, for a warning in the app's log. */
  onSlow?: (seconds: number, usage: PoolUsage | null) => void;
  /** Called when a probe that was slow got its connection after all. */
  onFreed?: (seconds: number) => void;
  slowMs?: number;
}

/** Values of the last minute, in milliseconds; null without a measurement. */
export interface WaitTimes {
  count: number;
  median: number | null;
  p95: number | null;
  max: number | null;
}

const tenth = (ms: number) => Math.round(ms * 10) / 10;

/**
 * Runs `SELECT 1` every few seconds over the pool of the requests. The query itself costs less than a millisecond;
 * what it takes longer, it waited for a free connection (plus the way to the database and back, and the event loop
 * when the app is busy).
 */
export class WaitProbe {
  #values: { at: number; ms: number }[] = [];
  #timer: NodeJS.Timeout | undefined;
  /** While a probe runs, no other one joins the queue. */
  #open: Promise<number> | null = null;
  readonly #sql: postgres.Sql;
  readonly #options: WaitProbeOptions;

  constructor(sql: postgres.Sql, options: WaitProbeOptions = {}) {
    this.#sql = sql;
    this.#options = options;
  }

  start(everyMs = 5000): void {
    if (this.#timer) return;
    this.#timer = setInterval(() => void this.probe().catch(() => {}), everyMs);
    this.#timer.unref();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  usage(): PoolUsage | null {
    return poolUsage(this.#sql);
  }

  /** One measurement in milliseconds, kept for a minute. */
  probe(): Promise<number> {
    this.#open ??= this.#measure().finally(() => {
      this.#open = null;
    });
    return this.#open;
  }

  times(): WaitTimes {
    const sorted = this.#values.map((v) => v.ms).sort((a, b) => a - b);
    const at = (share: number) => {
      const value = sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
      return value === undefined ? null : tenth(value);
    };
    return { count: sorted.length, median: at(0.5), p95: at(0.95), max: at(1) };
  }

  async #measure(): Promise<number> {
    const { onSlow, onFreed, slowMs = SLOW_WAIT_MS } = this.#options;
    const start = performance.now();
    let slow = false;
    const timer = setTimeout(() => {
      slow = true;
      onSlow?.(Math.round(slowMs / 1000), this.usage());
    }, slowMs);
    timer.unref();
    const sql = this.#sql;
    try {
      await sql`SELECT 1`;
    } finally {
      clearTimeout(timer);
    }
    const ms = performance.now() - start;
    if (slow) onFreed?.(Math.round(ms / 1000));
    const now = Date.now();
    this.#values.push({ at: now, ms });
    this.#values = this.#values.filter((v) => v.at > now - KEEP_MS);
    return ms;
  }
}
