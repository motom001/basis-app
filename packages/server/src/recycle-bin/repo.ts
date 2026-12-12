// From Ablago (motom001/dms), server/src/loeschen/papierkorb.ts (the bin's part of `Repo`).
import type { RecycleBinEntry } from "./types.js";

/** Which entries to read. All given conditions must hold. */
export interface RecycleBinQuery {
  deletedBy?: string;
  kind?: string;
  batchIds?: readonly string[];
  /** Deleted at or after (ms). */
  since?: number;
  /** Deleted before (ms). */
  until?: number;
  /** Expired at this time: `expiresAt <= expiredAt`. */
  expiredAt?: number;
}

/**
 * Where the bin keeps its entries (not the items themselves: they stay with the app, hidden by their kind's handler).
 * In-memory for tests, SQLite through `sqliteRecycleBinRepo`. An item is at most once in the bin.
 */
export interface RecycleBinRepo {
  add(entries: readonly RecycleBinEntry[]): Promise<void>;
  get(id: string): Promise<RecycleBinEntry | null>;
  /** The entry of this item, if it is in the bin. */
  findItem(kind: string, itemId: string): Promise<RecycleBinEntry | null>;
  /** Newest first; within one batch in the order they were added. */
  list(query?: RecycleBinQuery): Promise<RecycleBinEntry[]>;
  count(query?: RecycleBinQuery): Promise<number>;
  remove(ids: readonly string[]): Promise<number>;
  /** New retention for everything in the bin: `expiresAt = deletedAt + retentionMs`. */
  reschedule(retentionMs: number): Promise<void>;
}

export function matches(e: RecycleBinEntry, q: RecycleBinQuery = {}): boolean {
  return (
    (q.deletedBy === undefined || e.deletedBy === q.deletedBy) &&
    (q.kind === undefined || e.kind === q.kind) &&
    (q.batchIds === undefined || q.batchIds.includes(e.batchId)) &&
    (q.since === undefined || e.deletedAt >= q.since) &&
    (q.until === undefined || e.deletedAt < q.until) &&
    (q.expiredAt === undefined || e.expiresAt <= q.expiredAt)
  );
}

/** Entries in memory, for tests and apps without a database. */
export function memoryRecycleBinRepo(): RecycleBinRepo {
  const entries: RecycleBinEntry[] = [];
  const list = (q?: RecycleBinQuery) =>
    entries
      .map((e, i) => [e, i] as const)
      .filter(([e]) => matches(e, q))
      .sort(([a, i], [b, j]) => b.deletedAt - a.deletedAt || i - j)
      .map(([e]) => ({ ...e }));
  return {
    async add(add) {
      for (const e of add)
        if (entries.some((x) => x.id === e.id || (x.kind === e.kind && x.itemId === e.itemId)))
          throw new Error(`Already in the recycle bin: ${e.kind} ${e.itemId}`);
      entries.push(...add.map((e) => ({ ...e })));
    },
    async get(id) {
      const e = entries.find((x) => x.id === id);
      return e ? { ...e } : null;
    },
    async findItem(kind, itemId) {
      const e = entries.find((x) => x.kind === kind && x.itemId === itemId);
      return e ? { ...e } : null;
    },
    async list(q) {
      return list(q);
    },
    async count(q) {
      return list(q).length;
    },
    async remove(ids) {
      let n = 0;
      for (let i = entries.length - 1; i >= 0; i--)
        if (ids.includes(entries[i]!.id)) {
          entries.splice(i, 1);
          n++;
        }
      return n;
    },
    async reschedule(retentionMs) {
      for (const e of entries) e.expiresAt = e.deletedAt + retentionMs;
    },
  };
}
