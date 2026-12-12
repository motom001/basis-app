/**
 * Where error groups are kept (#69): in memory, or in SQLite through `node:sqlite` with its own
 * table (ADR 0002, section 6), so no migration of `@basis-app/server` is needed.
 */
import { addTo, fingerprint, type ErrorGroup, type ErrorInput } from "./errors.js";

export interface ErrorStore {
  /** Adds an occurrence to its group; returns the group. */
  record(input: ErrorInput, at: string): Promise<ErrorGroup>;
  /** Open (or done) groups, last seen first. */
  list(done: boolean): Promise<ErrorGroup[]>;
  get(id: string): Promise<ErrorGroup | null>;
  /** Marks done (`by` = who) or open again (`by` = null). */
  setDone(id: string, by: string | null, at: string): Promise<ErrorGroup | null>;
  remove(id: string): Promise<void>;
  countOpen(): Promise<number>;
}

export function memoryErrorStore(): ErrorStore {
  const groups = new Map<string, ErrorGroup>();
  const sorted = (list: ErrorGroup[]) => list.sort((a, b) => b.last.localeCompare(a.last));
  return {
    async record(input, at) {
      const group = addTo(groups.get(fingerprint(input)), input, at);
      groups.set(group.id, group);
      return group;
    },
    async list(done) {
      return sorted([...groups.values()].filter((g) => (g.done !== null) === done));
    },
    async get(id) {
      return groups.get(id) ?? null;
    },
    async setDone(id, by, at) {
      const group = groups.get(id);
      if (!group) return null;
      const next = { ...group, done: by === null ? null : at, doneBy: by };
      groups.set(id, next);
      return next;
    },
    async remove(id) {
      groups.delete(id);
    },
    async countOpen() {
      return [...groups.values()].filter((g) => g.done === null).length;
    },
  };
}

/** The part of `DatabaseSync` (node:sqlite) this store uses. */
export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number | null)[]): unknown;
    get(...values: (string | number | null)[]): unknown;
    all(...values: (string | number | null)[]): unknown[];
  };
}

export function sqliteErrorStore(db: SqliteDatabase): ErrorStore {
  db.exec(`CREATE TABLE IF NOT EXISTS workbench_errors (
    id TEXT PRIMARY KEY, last TEXT NOT NULL, done TEXT, value TEXT NOT NULL)`);
  const read = (row: unknown) =>
    row ? (JSON.parse(String((row as { value: string }).value)) as ErrorGroup) : null;
  const write = (g: ErrorGroup) => {
    db.prepare(
      `INSERT INTO workbench_errors (id, last, done, value) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET last = excluded.last, done = excluded.done, value = excluded.value`,
    ).run(g.id, g.last, g.done, JSON.stringify(g));
    return g;
  };
  const store: ErrorStore = {
    async record(input, at) {
      const known = await store.get(fingerprint(input));
      return write(addTo(known ?? undefined, input, at));
    },
    async list(done) {
      const rows = db
        .prepare(
          `SELECT value FROM workbench_errors WHERE done IS ${done ? "NOT NULL" : "NULL"} ORDER BY last DESC LIMIT 500`,
        )
        .all();
      return rows.map((r) => read(r) as ErrorGroup);
    },
    async get(id) {
      return read(db.prepare(`SELECT value FROM workbench_errors WHERE id = ?`).get(id));
    },
    async setDone(id, by, at) {
      const group = await store.get(id);
      return group ? write({ ...group, done: by === null ? null : at, doneBy: by }) : null;
    },
    async remove(id) {
      db.prepare(`DELETE FROM workbench_errors WHERE id = ?`).run(id);
    },
    async countOpen() {
      const row = db
        .prepare(`SELECT count(*) AS n FROM workbench_errors WHERE done IS NULL`)
        .get() as { n: number };
      return Number(row.n);
    },
  };
  return store;
}
