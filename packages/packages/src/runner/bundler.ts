/**
 * Bundled calls (#396): many requests for the same key in a row give one call. A call runs at the earliest
 * `earliestMs` after the last request (quick series wait for their end), at most once per `everyMs` per key, and at
 * the latest `everyMs` after the first request of a series, so steady changes still get through. The call gets the
 * reasons of all requests it stands for. Kept in memory: after a restart the app asks again (Ablago: nightly).
 * From Ablago (motom001/dms), path server/src/pakete/verwaltung/benutzer-abgleich.ts (frühestens, höchstens).
 */

export interface BundleTimes {
  earliestMs: number;
  everyMs: number;
}

/** Ablago's times: two minutes after the last change, at most every ten minutes. */
export const BUNDLE_TIMES: BundleTimes = { earliestMs: 2 * 60_000, everyMs: 10 * 60_000 };

/** At most so many reasons per call, in the order they came. */
export const REASONS_MAX = 20;

/** Clock and timers, for tests. */
export interface Timers {
  now(): number;
  set(f: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = {
  now: () => Date.now(),
  set: (f, ms) => {
    const t = setTimeout(f, ms);
    t.unref?.();
    return t;
  },
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

interface Waiting {
  reasons: string[];
  first: number;
  last: number;
  timer: unknown;
}

export class Bundler {
  private readonly waiting = new Map<string, Waiting>();
  private readonly lastRun = new Map<string, number>();

  constructor(
    private readonly run: (key: string, reasons: string[]) => Promise<void>,
    private readonly times: BundleTimes = BUNDLE_TIMES,
    private readonly timers: Timers = realTimers,
    private readonly failed: (key: string, e: unknown) => void = () => {},
  ) {}

  /** Asks for a call of `key`; the reason joins those of the waiting call. */
  request(key: string, reason: string): void {
    const now = this.timers.now();
    const w = this.waiting.get(key) ?? { reasons: [], first: now, last: now, timer: null };
    w.last = now;
    if (!w.reasons.includes(reason) && w.reasons.length < REASONS_MAX) w.reasons.push(reason);
    this.waiting.set(key, w);
    this.plan(key, w);
  }

  /** When the waiting call of `key` is due. */
  private due(key: string, w: Waiting): number {
    const quiet = Math.min(w.last + this.times.earliestMs, w.first + this.times.everyMs);
    const ran = this.lastRun.get(key);
    return Math.max(quiet, ran === undefined ? quiet : ran + this.times.everyMs);
  }

  private plan(key: string, w: Waiting): void {
    if (w.timer !== null) this.timers.clear(w.timer);
    const wait = Math.max(0, this.due(key, w) - this.timers.now());
    w.timer = this.timers.set(() => void this.fire(key), wait);
  }

  private async fire(key: string): Promise<void> {
    const w = this.waiting.get(key);
    if (!w) return;
    if (this.timers.now() < this.due(key, w)) {
      this.plan(key, w);
      return;
    }
    this.waiting.delete(key);
    this.lastRun.set(key, this.timers.now());
    try {
      await this.run(key, w.reasons);
    } catch (e) {
      this.failed(key, e);
    }
  }

  /** Drops the waiting calls whose key fits. */
  forget(fits: (key: string) => boolean): void {
    for (const [key, w] of this.waiting)
      if (fits(key)) {
        if (w.timer !== null) this.timers.clear(w.timer);
        this.waiting.delete(key);
      }
  }

  /** Is a call of `key` waiting? */
  isWaiting(key: string): boolean {
    return this.waiting.has(key);
  }

  /** Stops all timers; waiting calls are dropped. */
  stop(): void {
    this.forget(() => true);
  }
}
