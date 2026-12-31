import type { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../store/migrations.js";
import type { VersionsRepo } from "./repo.js";
import type { StoredVersion } from "./types.js";

/**
 * Table of the versions (#625): step 14 of the store's migrations, so `sqliteStore` creates it. Exported for an app
 * that keeps them in a database of its own.
 */
export const VERSIONS_MIGRATION: string = MIGRATIONS[13]!;

const row = (r: Record<string, unknown>): StoredVersion => ({
  kind: String(r.kind),
  item: String(r.item),
  number: Number(r.number),
  name: String(r.name),
  data: JSON.parse(String(r.data)) as unknown,
  author: JSON.parse(String(r.author)) as StoredVersion["author"],
  operation: r.operation === null ? null : String(r.operation),
  restoredFrom: r.restored_from === null ? null : Number(r.restored_from),
  startedAt: Number(r.started_at),
  endedAt: Number(r.ended_at),
  deleted: r.deleted === null ? null : (JSON.parse(String(r.deleted)) as StoredVersion["deleted"]),
});

/** Versions in the app's SQLite database (`node:sqlite`); the table comes from `VERSIONS_MIGRATION`. */
export function sqliteVersionsRepo(db: DatabaseSync): VersionsRepo {
  return {
    async list(kind, item, limit = -1) {
      return db
        .prepare("SELECT * FROM versions WHERE kind = ? AND item = ? ORDER BY number DESC LIMIT ?")
        .all(kind, item, limit)
        .map(row);
    },
    async get(kind, item, number) {
      const r = db
        .prepare("SELECT * FROM versions WHERE kind = ? AND item = ? AND number = ?")
        .get(kind, item, number);
      return r ? row(r) : null;
    },
    async put(v) {
      db.prepare(
        `INSERT OR REPLACE INTO versions
           (kind, item, number, name, data, author, operation, restored_from, started_at, ended_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        v.kind,
        v.item,
        v.number,
        v.name,
        JSON.stringify(v.data ?? null),
        JSON.stringify(v.author),
        v.operation,
        v.restoredFrom,
        v.startedAt,
        v.endedAt,
        v.deleted ? JSON.stringify(v.deleted) : null,
      );
    },
    async remove(kind, item, number) {
      db.prepare("DELETE FROM versions WHERE kind = ? AND item = ? AND number = ?").run(
        kind,
        item,
        number,
      );
    },
    async removeBefore(kind, item, number = Number.MAX_SAFE_INTEGER) {
      db.prepare("DELETE FROM versions WHERE kind = ? AND item = ? AND number < ?").run(
        kind,
        item,
        number,
      );
    },
    async latest(kind) {
      return db
        .prepare(
          `SELECT v.* FROM versions v
             JOIN (SELECT item, MAX(number) AS number FROM versions WHERE kind = ? GROUP BY item) l
               ON v.item = l.item AND v.number = l.number
            WHERE v.kind = ?`,
        )
        .all(kind, kind)
        .map(row);
    },
  };
}
