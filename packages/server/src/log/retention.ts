import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { Store } from "../store/types.js";
import type { AuditLog } from "./audit.js";

const SETTING = "log.retention.days";
const TICK = "log.retention.tick";
const DAY = 24 * 60 * 60 * 1000;
/** At least this long, so that a mistake cannot empty the log. */
export const MIN_RETENTION_DAYS = 30;
export const MAX_RETENTION_DAYS = 3650;

/**
 * How long the log keeps entries (#27). Off by default (keep everything). An admin sets the days with a fresh
 * sign-in; `run()` (once a day through `start()`) removes older entries. Both the change and every trim are
 * logged, so the log always shows that and when it was shortened.
 */
export class LogRetention {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
  ) {}

  /** Days to keep, or null for "keep everything". */
  async days(): Promise<number | null> {
    return this.store.settings.get<number>(SETTING);
  }

  async setDays(actor: Actor, days: number | null): Promise<number | null> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    if (
      days !== null &&
      (!Number.isInteger(days) || days < MIN_RETENTION_DAYS || days > MAX_RETENTION_DAYS)
    )
      throw new Refused("invalid", "days");
    const before = await this.days();
    await this.store.settings.set(SETTING, days);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "log.retention",
      target: null,
      result: "ok",
      details: { before, after: days },
    });
    return days;
  }

  /** Removes entries older than the retention; returns how many. Logged when it removed any. */
  async run(): Promise<number> {
    const days = await this.days();
    if (days === null) return 0;
    const before = this.clock() - days * DAY;
    const removed = await this.store.log.trimBefore(before);
    if (removed > 0)
      await this.log.record({
        actor: null,
        via: "system",
        viaId: null,
        action: "log.trim",
        target: null,
        result: "ok",
        details: { before, removed, days },
      });
    return removed;
  }

  /** Runs every `intervalMs` (default 6 hours); with several processes on one store only one trims. */
  start(intervalMs = 6 * 60 * 60 * 1000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void (async () => {
        if (await this.store.short.claim(TICK, "run", Math.max(intervalMs - 1000, 1000)))
          await this.run();
      })().catch(() => {});
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
