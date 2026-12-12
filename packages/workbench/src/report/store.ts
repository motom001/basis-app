/**
 * Where reports are kept (#77). From Ablago (motom001/dms), path server/src/system/fehlermeldungen.ts
 * (the store in memory; Ablago keeps its PostgreSQL store). Adds SQLite through `node:sqlite` with
 * its own table. Removing a report removes text, details and images for good; the person keeps
 * a remnant with date and "done" in "My reports".
 */
import { beginningOf, type MyReport, type Report } from "./report.js";

export interface StoredImage {
  readonly type: string;
  /** Base64. */
  readonly data: string;
}

export interface ReportStore {
  add(report: Report, images: readonly StoredImage[]): Promise<void>;
  /** The person's own, newest first, removed ones as remnants. */
  mine(account: string): Promise<MyReport[]>;
  list(done: boolean): Promise<Report[]>;
  get(id: string): Promise<Report | null>;
  image(id: string, nr: number): Promise<StoredImage | null>;
  setDone(id: string, by: string | null, at: string): Promise<Report | null>;
  remove(id: string, at: string): Promise<void>;
  /** The account was removed: its remnants go, its reports stay without it. */
  forget(account: string): Promise<void>;
  countOpen(): Promise<number>;
}

interface Row {
  report: Report;
  images: readonly StoredImage[];
  removed: string | null;
}

const remnant = (row: Row): MyReport => ({
  id: row.report.id,
  created: row.report.created,
  beginning: row.removed ? null : beginningOf(row.report.text),
  done: row.report.done,
});

/** The same logic for memory and SQLite: rows by id. */
function rowStore(rows: {
  get(id: string): Row | undefined;
  set(row: Row): void;
  delete(id: string): void;
  all(): Row[];
}): ReportStore {
  const live = () => rows.all().filter((r) => r.removed === null);
  const byNewest = (a: { created: string }, b: { created: string }) =>
    b.created.localeCompare(a.created);
  return {
    async add(report, images) {
      rows.set({ report, images, removed: null });
    },
    async mine(account) {
      return rows
        .all()
        .filter((r) => r.report.account === account)
        .map(remnant)
        .sort(byNewest)
        .slice(0, 100);
    },
    async list(done) {
      return live()
        .filter((r) => (r.report.done !== null) === done)
        .map((r) => r.report)
        .sort(byNewest)
        .slice(0, 200);
    },
    async get(id) {
      const row = rows.get(id);
      return row && row.removed === null ? row.report : null;
    },
    async image(id, nr) {
      const row = rows.get(id);
      return row && row.removed === null ? (row.images[nr - 1] ?? null) : null;
    },
    async setDone(id, by, at) {
      const row = rows.get(id);
      if (!row || row.removed !== null) return null;
      const report = { ...row.report, done: by === null ? null : at, doneBy: by };
      rows.set({ ...row, report });
      return report;
    },
    async remove(id, at) {
      const row = rows.get(id);
      if (!row) return;
      if (row.report.account === null) {
        rows.delete(id);
        return;
      }
      rows.set({
        report: {
          ...row.report,
          text: "",
          details: {},
          images: [],
          done: row.report.done ?? at,
          doneBy: null,
        },
        images: [],
        removed: at,
      });
    },
    async forget(account) {
      for (const row of rows.all()) {
        if (row.report.account !== account) continue;
        if (row.removed !== null) rows.delete(row.report.id);
        else rows.set({ ...row, report: { ...row.report, account: null } });
      }
    },
    async countOpen() {
      return live().filter((r) => r.report.done === null).length;
    },
  };
}

export function memoryReportStore(): ReportStore {
  const map = new Map<string, Row>();
  const copy = <T>(x: T): T => structuredClone(x);
  return rowStore({
    get: (id) => (map.has(id) ? copy(map.get(id) as Row) : undefined),
    set: (row) => map.set(row.report.id, copy(row)),
    delete: (id) => map.delete(id),
    all: () => [...map.values()].map(copy),
  });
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

export function sqliteReportStore(db: SqliteDatabase): ReportStore {
  db.exec(
    `CREATE TABLE IF NOT EXISTS workbench_reports (id TEXT PRIMARY KEY, account TEXT, value TEXT NOT NULL)`,
  );
  const parse = (r: unknown) =>
    r ? (JSON.parse(String((r as { value: string }).value)) as Row) : undefined;
  return rowStore({
    get: (id) => parse(db.prepare(`SELECT value FROM workbench_reports WHERE id = ?`).get(id)),
    set: (row) => {
      db.prepare(
        `INSERT INTO workbench_reports (id, account, value) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET account = excluded.account, value = excluded.value`,
      ).run(row.report.id, row.report.account, JSON.stringify(row));
    },
    delete: (id) => {
      db.prepare(`DELETE FROM workbench_reports WHERE id = ?`).run(id);
    },
    all: () =>
      db
        .prepare(`SELECT value FROM workbench_reports`)
        .all()
        .map((r) => parse(r) as Row),
  });
}
