import type { Clock } from "../clock.js";
import type { Account, LogEntry, LogInput, LogQuery, Store } from "../store/types.js";
import { Forbidden } from "../errors.js";
import { verifyChain } from "./chain.js";
import { SIGN_IN_AS_KIND } from "../signin/sessions.js";

/**
 * The log of who did what (#27): every service writes here. Entries can only be added; an admin can trim old
 * ones for retention, and the trimming itself is logged. Ordinary accounts read only their own entries.
 */
export class AuditLog {
  private listeners: ((entry: LogEntry) => void)[] = [];

  constructor(
    private readonly store: Store,
    private readonly clock: Clock,
  ) {}

  /**
   * Adds an entry now. Never put secrets into `details`. An entry from a session in which an admin is signed in as
   * another person (#347) names the admin too: `details.signedInBy` is the admin's account id.
   */
  async record(entry: Omit<LogInput, "at">): Promise<LogEntry> {
    let details = entry.details;
    if (entry.via === "session" && entry.viaId) {
      const as = await this.store.short.get(SIGN_IN_AS_KIND, entry.viaId);
      const adminId = (as?.value as { adminId?: string } | undefined)?.adminId;
      if (adminId) details = { ...details, signedInBy: adminId };
    }
    const added = await this.store.log.append({ ...entry, details, at: this.clock() });
    for (const listener of this.listeners) {
      try {
        listener(added);
      } catch {
        // Whoever listens must never disturb what is being recorded.
      }
    }
    return added;
  }

  /**
   * Tells `listener` every new entry of this process, e.g. `auditToLog(log)` of `@basis-app/workbench` so that
   * sign-ins and changes also stand in the technical log. Returns a function to stop.
   */
  observe(listener: (entry: LogEntry) => void): () => void {
    this.listeners = [...this.listeners, listener];
    return () => {
      this.listeners = this.listeners.filter((x) => x !== listener);
    };
  }

  /** Admins read every entry; everyone else only the entries where they acted. Newest first. */
  read(viewer: Account, q: LogQuery = {}): Promise<LogEntry[]> {
    const limit = Math.min(Math.max(q.limit ?? 100, 1), 1000);
    return this.store.log.query(
      viewer.role === "admin" ? { ...q, limit } : { ...q, actor: viewer.id, limit },
    );
  }

  /** Checks the whole chain in batches. Returns the `seq` of the first entry that does not fit, or null. */
  async verify(): Promise<number | null> {
    let from = 0;
    let last: LogEntry | undefined;
    for (;;) {
      const batch = await this.store.log.range(from, 500);
      if (batch.length === 0) return null;
      const broken = verifyChain(last ? [last, ...batch] : batch);
      if (broken !== null) return broken;
      last = batch[batch.length - 1]!;
      from = last.seq + 1;
    }
  }

  /** Retention: removes entries older than `before`. Admins only; logged with the number removed. */
  async trim(
    viewer: Account,
    before: number,
    via: LogInput["via"],
    viaId: string | null,
  ): Promise<number> {
    if (viewer.role !== "admin" || viewer.locked) throw new Forbidden();
    const removed = await this.store.log.trimBefore(before);
    await this.record({
      actor: viewer.id,
      via,
      viaId,
      action: "log.trim",
      target: null,
      result: "ok",
      details: { before, removed },
    });
    return removed;
  }
}
