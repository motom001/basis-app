/**
 * Where measured calls are kept (#66). From Ablago (motom001/dms), path
 * server/src/system/externmessung.ts (the store in memory; PostgreSQL stays Ablago's own, which it
 * passes behind the same interface). Adds SQLite through `node:sqlite` (ADR 0002, section 6), with
 * its own table, so no migration of `@basis-app/server` is needed.
 *
 * Raw calls `RAW_DAYS` days, then only monthly sums for `MONTHS` months.
 */
import { monthKey, type KeptCall, type MonthSum } from "./services.js";

export interface CallStore {
  add(call: KeptCall): Promise<void>;
  /** Calls since `since`, newest first. */
  calls(since: Date, max: number, pkg?: string): Promise<KeptCall[]>;
  /** Monthly sums (only months that were compacted), newest first. */
  months(): Promise<MonthSum[]>;
  /** Raw calls before `rawBefore` into monthly sums; monthly sums before `monthsBefore` away. */
  compact(rawBefore: Date, monthsBefore: Date): Promise<void>;
}

const addTo = (sums: Map<string, MonthSum>, c: KeptCall) => {
  const month = monthKey(new Date(c.time));
  const key = `${month}\u0000${c.service}\u0000${c.package ?? ""}`;
  const s = sums.get(key) ?? {
    month,
    service: c.service,
    package: c.package,
    calls: 0,
    errors: 0,
    ms: 0,
    sent: 0,
    received: 0,
  };
  sums.set(key, {
    ...s,
    calls: s.calls + 1,
    errors: s.errors + (c.result === "ok" ? 0 : 1),
    ms: s.ms + c.ms,
    sent: s.sent + c.sent,
    received: s.received + c.received,
  });
};
const newestFirst = (a: MonthSum, b: MonthSum) =>
  b.month.localeCompare(a.month) ||
  a.service.localeCompare(b.service) ||
  (a.package ?? "").localeCompare(b.package ?? "");

/** In memory, for tests and apps without a store. */
export function memoryCallStore(): CallStore & { readonly kept: KeptCall[] } {
  let kept: KeptCall[] = [];
  const sums = new Map<string, MonthSum>();
  return {
    get kept() {
      return kept;
    },
    async add(call) {
      kept.push(call);
    },
    async calls(since, max, pkg) {
      const from = since.toISOString();
      return kept
        .filter((c) => c.time >= from && (pkg === undefined || c.package === pkg))
        .sort((a, b) => b.time.localeCompare(a.time))
        .slice(0, max);
    },
    async months() {
      return [...sums.values()].sort(newestFirst);
    },
    async compact(rawBefore, monthsBefore) {
      const edge = rawBefore.toISOString();
      for (const c of kept.filter((c) => c.time < edge)) addTo(sums, c);
      kept = kept.filter((c) => c.time >= edge);
      const oldest = monthKey(monthsBefore);
      for (const [key, s] of sums) if (s.month < oldest) sums.delete(key);
    },
  };
}

/** The part of `DatabaseSync` (node:sqlite) this store uses. */
export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number | null)[]): unknown;
    all(...values: (string | number | null)[]): unknown[];
  };
}

const TABLES = `
CREATE TABLE IF NOT EXISTS workbench_service_calls (
  time TEXT NOT NULL, service TEXT NOT NULL, package TEXT, purpose TEXT, account TEXT,
  first_ms INTEGER, ms INTEGER NOT NULL, sent INTEGER NOT NULL, received INTEGER NOT NULL,
  result TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS workbench_service_calls_time ON workbench_service_calls (time);
CREATE TABLE IF NOT EXISTS workbench_service_months (
  month TEXT NOT NULL, service TEXT NOT NULL, package TEXT NOT NULL DEFAULT '',
  calls INTEGER NOT NULL, errors INTEGER NOT NULL, ms INTEGER NOT NULL,
  sent INTEGER NOT NULL, received INTEGER NOT NULL,
  PRIMARY KEY (month, service, package));
`;

/** In an SQLite database (`new DatabaseSync(path)` of `node:sqlite`); creates its tables. */
export function sqliteCallStore(db: SqliteDatabase): CallStore {
  db.exec(TABLES);
  const row = (r: Record<string, unknown>): KeptCall => ({
    time: String(r.time),
    service: String(r.service),
    package: r.package == null ? null : String(r.package),
    purpose: r.purpose == null ? null : String(r.purpose),
    account: r.account == null ? null : String(r.account),
    firstMs: r.first_ms == null ? null : Number(r.first_ms),
    ms: Number(r.ms),
    sent: Number(r.sent),
    received: Number(r.received),
    result: String(r.result) as KeptCall["result"],
  });
  return {
    async add(c) {
      db.prepare(
        `INSERT INTO workbench_service_calls (time, service, package, purpose, account, first_ms, ms, sent, received, result)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        c.time,
        c.service,
        c.package,
        c.purpose,
        c.account,
        c.firstMs,
        c.ms,
        c.sent,
        c.received,
        c.result,
      );
    },
    async calls(since, max, pkg) {
      const rows =
        pkg === undefined
          ? db
              .prepare(
                `SELECT * FROM workbench_service_calls WHERE time >= ? ORDER BY time DESC LIMIT ?`,
              )
              .all(since.toISOString(), max)
          : db
              .prepare(
                `SELECT * FROM workbench_service_calls WHERE time >= ? AND package = ? ORDER BY time DESC LIMIT ?`,
              )
              .all(since.toISOString(), pkg, max);
      return (rows as Record<string, unknown>[]).map(row);
    },
    async months() {
      const rows = db.prepare(`SELECT * FROM workbench_service_months`).all() as Record<
        string,
        unknown
      >[];
      return rows
        .map((r) => ({
          month: String(r.month),
          service: String(r.service),
          package: r.package === "" || r.package == null ? null : String(r.package),
          calls: Number(r.calls),
          errors: Number(r.errors),
          ms: Number(r.ms),
          sent: Number(r.sent),
          received: Number(r.received),
        }))
        .sort(newestFirst);
    },
    async compact(rawBefore, monthsBefore) {
      const edge = rawBefore.toISOString();
      db.exec("BEGIN");
      try {
        db.prepare(
          `INSERT INTO workbench_service_months (month, service, package, calls, errors, ms, sent, received)
           SELECT substr(time, 1, 7), service, coalesce(package, ''), count(*),
                  sum(result <> 'ok'), sum(ms), sum(sent), sum(received)
           FROM workbench_service_calls WHERE time < ? GROUP BY 1, 2, 3
           ON CONFLICT (month, service, package) DO UPDATE SET
             calls = calls + excluded.calls, errors = errors + excluded.errors, ms = ms + excluded.ms,
             sent = sent + excluded.sent, received = received + excluded.received`,
        ).run(edge);
        db.prepare(`DELETE FROM workbench_service_calls WHERE time < ?`).run(edge);
        db.prepare(`DELETE FROM workbench_service_months WHERE month < ?`).run(
          monthKey(monthsBefore),
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
