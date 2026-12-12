import type { DatabaseSync } from "node:sqlite";
import type { Clock } from "../clock.js";
import type { ShortEntry, ShortState } from "./types.js";

/**
 * Short-lived state in the SQLite file. `node:sqlite` is synchronous, so each method runs without another
 * request in between; `BEGIN IMMEDIATE` keeps a second process on the same file out while a method reads and
 * writes.
 */
export function sqliteShortState(db: DatabaseSync, clock: Clock): ShortState {
  const atomic = <T>(work: () => T): T => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  const VALID = "(until IS NULL OR until > ?)";
  const row = (r: Record<string, unknown>): ShortEntry => ({
    key: String(r.key),
    count: Number(r.count),
    value: r.value == null ? null : (JSON.parse(String(r.value)) as unknown),
    until: r.until == null ? null : Number(r.until),
  });
  const validRow = (kind: string, key: string, now: number) =>
    db
      .prepare(`SELECT * FROM short_state WHERE kind = ? AND key = ? AND ${VALID}`)
      .get(kind, key, now);
  const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
  const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

  return {
    async count(kind, key, windowMs, options = {}) {
      return atomic(() => {
        const now = clock();
        const by = options.by ?? 1;
        const end = windowMs === null ? null : now + windowMs;
        const found = validRow(kind, key, now);
        if (!found) {
          db.prepare(
            `INSERT INTO short_state (kind, key, count, value, until) VALUES (?, ?, ?, NULL, ?)
             ON CONFLICT (kind, key) DO UPDATE SET count = excluded.count, value = NULL, until = excluded.until`,
          ).run(kind, key, by, end);
          return { count: by, until: end };
        }
        const count = Number(found.count) + by;
        const until = options.sliding ? end : found.until == null ? null : Number(found.until);
        db.prepare("UPDATE short_state SET count = ?, until = ? WHERE kind = ? AND key = ?").run(
          count,
          until,
          kind,
          key,
        );
        return { count, until };
      });
    },
    async add(kind, key, by = 1) {
      return atomic(() => {
        const found = validRow(kind, key, clock());
        if (!found) return null;
        const count = Math.max(Number(found.count) + by, 0);
        db.prepare("UPDATE short_state SET count = ? WHERE kind = ? AND key = ?").run(
          count,
          kind,
          key,
        );
        return count;
      });
    },
    async get(kind, key) {
      const found = validRow(kind, key, clock());
      return found ? row(found) : null;
    },
    async list(kind, prefix = "", max = 10_000) {
      return db
        .prepare(
          `SELECT * FROM short_state WHERE kind = ? AND key LIKE ? ESCAPE '\\' AND ${VALID} ORDER BY key LIMIT ?`,
        )
        .all(kind, `${escapeLike(prefix)}%`, clock(), max)
        .map(row);
    },
    async set(kind, key, value, until, count = 0) {
      db.prepare(
        `INSERT INTO short_state (kind, key, count, value, until) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (kind, key) DO UPDATE SET count = excluded.count, value = excluded.value, until = excluded.until`,
      ).run(kind, key, count, json(value), until);
    },
    async claim(kind, key, ttlMs, value = null) {
      return atomic(() => {
        const now = clock();
        if (validRow(kind, key, now)) return false;
        db.prepare(
          `INSERT INTO short_state (kind, key, count, value, until) VALUES (?, ?, 0, ?, ?)
           ON CONFLICT (kind, key) DO UPDATE SET count = 0, value = excluded.value, until = excluded.until`,
        ).run(kind, key, json(value), ttlMs === null ? null : now + ttlMs);
        return true;
      });
    },
    async take(kind, key) {
      return atomic(() => {
        const found = validRow(kind, key, clock());
        if (!found) return null;
        db.prepare("DELETE FROM short_state WHERE kind = ? AND key = ?").run(kind, key);
        return row(found);
      });
    },
    async delete(kind, key, options = {}) {
      if (key === undefined)
        return Number(db.prepare("DELETE FROM short_state WHERE kind = ?").run(kind).changes);
      if (options.prefix) {
        return Number(
          db
            .prepare("DELETE FROM short_state WHERE kind = ? AND key LIKE ? ESCAPE '\\'")
            .run(kind, `${escapeLike(key)}%`).changes,
        );
      }
      return Number(
        db.prepare("DELETE FROM short_state WHERE kind = ? AND key = ?").run(kind, key).changes,
      );
    },
    async cleanUp() {
      return Number(
        db.prepare("DELETE FROM short_state WHERE until IS NOT NULL AND until <= ?").run(clock())
          .changes,
      );
    },
  };
}
