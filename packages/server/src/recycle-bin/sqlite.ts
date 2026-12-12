// From Ablago (motom001/dms), server/src/loeschen/papierkorb.ts (the bin's tables, there in PostgreSQL).
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { RecycleBinQuery, RecycleBinRepo } from "./repo.js";
import type { RecycleBinEntry } from "./types.js";

/**
 * Table of the recycle bin (#34). To be added as migration 8 of the store (`src/store/migrations.ts`); until then an
 * app runs it itself. An entry goes when its account goes (the app empties that person's bin first:
 * `RecycleBin.onAccountRemoved`).
 */
export const RECYCLE_BIN_MIGRATION = `CREATE TABLE recycle_bin (
     id TEXT PRIMARY KEY,
     batch_id TEXT NOT NULL,
     kind TEXT NOT NULL,
     item_id TEXT NOT NULL,
     deleted_by TEXT REFERENCES accounts(id) ON DELETE CASCADE,
     deleted_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL,
     UNIQUE (kind, item_id)
   ) STRICT;
   CREATE INDEX recycle_bin_batch ON recycle_bin (batch_id);
   CREATE INDEX recycle_bin_deleted_by ON recycle_bin (deleted_by);
   CREATE INDEX recycle_bin_expires ON recycle_bin (expires_at);`;

const row = (r: Record<string, unknown>): RecycleBinEntry => ({
  id: String(r.id),
  batchId: String(r.batch_id),
  kind: String(r.kind),
  itemId: String(r.item_id),
  deletedBy: r.deleted_by == null ? null : String(r.deleted_by),
  deletedAt: Number(r.deleted_at),
  expiresAt: Number(r.expires_at),
});

function where(q: RecycleBinQuery = {}): { sql: string; params: SQLInputValue[] } {
  const parts: string[] = [];
  const params: SQLInputValue[] = [];
  const add = (sql: string, ...values: SQLInputValue[]) => {
    parts.push(sql);
    params.push(...values);
  };
  if (q.deletedBy !== undefined) add("deleted_by = ?", q.deletedBy);
  if (q.kind !== undefined) add("kind = ?", q.kind);
  if (q.batchIds !== undefined)
    add(
      q.batchIds.length ? `batch_id IN (${q.batchIds.map(() => "?").join(", ")})` : "0",
      ...q.batchIds,
    );
  if (q.since !== undefined) add("deleted_at >= ?", q.since);
  if (q.until !== undefined) add("deleted_at < ?", q.until);
  if (q.expiredAt !== undefined) add("expires_at <= ?", q.expiredAt);
  return { sql: parts.length ? ` WHERE ${parts.join(" AND ")}` : "", params };
}

/** Entries in the app's SQLite database (`node:sqlite`); the table comes from `RECYCLE_BIN_MIGRATION`. */
export function sqliteRecycleBinRepo(db: DatabaseSync): RecycleBinRepo {
  return {
    async add(entries) {
      const insert = db.prepare(
        `INSERT INTO recycle_bin (id, batch_id, kind, item_id, deleted_by, deleted_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      db.exec("SAVEPOINT recycle_bin_add");
      try {
        for (const e of entries)
          insert.run(e.id, e.batchId, e.kind, e.itemId, e.deletedBy, e.deletedAt, e.expiresAt);
        db.exec("RELEASE recycle_bin_add");
      } catch (error) {
        db.exec("ROLLBACK TO recycle_bin_add; RELEASE recycle_bin_add");
        throw error;
      }
    },
    async get(id) {
      const r = db.prepare("SELECT * FROM recycle_bin WHERE id = ?").get(id);
      return r ? row(r) : null;
    },
    async findItem(kind, itemId) {
      const r = db
        .prepare("SELECT * FROM recycle_bin WHERE kind = ? AND item_id = ?")
        .get(kind, itemId);
      return r ? row(r) : null;
    },
    async list(q) {
      const w = where(q);
      return db
        .prepare(`SELECT * FROM recycle_bin${w.sql} ORDER BY deleted_at DESC, rowid ASC`)
        .all(...w.params)
        .map(row);
    },
    async count(q) {
      const w = where(q);
      const r = db.prepare(`SELECT COUNT(*) AS n FROM recycle_bin${w.sql}`).get(...w.params);
      return Number(r?.n ?? 0);
    },
    async remove(ids) {
      let n = 0;
      const del = db.prepare("DELETE FROM recycle_bin WHERE id = ?");
      for (const id of ids) n += Number(del.run(id).changes);
      return n;
    },
    async reschedule(retentionMs) {
      db.prepare("UPDATE recycle_bin SET expires_at = deleted_at + ?").run(retentionMs);
    },
  };
}
