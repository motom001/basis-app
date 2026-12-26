import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type postgres from "postgres";
import { connect, identifier } from "./client.js";
import { migrate, type MigrateOptions, NewerDatabaseError } from "./migrate.js";
import { type Table, tablesIn } from "./tables.js";

/**
 * From Ablago (motom001/dms), paths server/src/sicherung/datenbankabzug.ts, wiederherstellung-einspielen.ts and
 * wiederherstellung-ausfuehren.ts: PostgreSQL as a source of the backup of `@basis-app/server`.
 *
 * Without pg_dump: the app reads its own tables, all in one snapshot, as COPY text. The backup does not depend on
 * the version of PostgreSQL and also serves a move to a new major version. Tables, indexes and triggers are not in
 * it: they come from the app's migrations.
 */

/** Why a copy cannot be restored: a text key of the backup in `@basis-app/server` with its values. */
export class PostgresSourceError extends Error {
  constructor(
    readonly key:
      | "restore.countMismatch"
      | "restore.databaseDamaged"
      | "restore.itemMissing"
      | "restore.newerDatabase",
    readonly values: Record<string, string>,
  ) {
    super(`${key}: ${Object.values(values).join(", ")}`);
    this.name = "PostgresSourceError";
  }
}

/** The restored schema, before it takes the place of the current one. */
export interface RestoredSchema {
  schema: string;
  /** A test restore: the schema is dropped afterwards. */
  test: boolean;
}

export interface PostgresSourceOptions {
  /** Name in the archive, default "database". */
  name?: string;
  /** The app's pool; a backup borrows one connection while it reads the tables. */
  sql: postgres.Sql;
  /** Address of the same database: a restore works over a connection of its own. */
  url: string;
  /** As the app gives them to `migrate`. */
  migrations: Pick<MigrateOptions, "folder" | "lock" | "table">;
  /** The app's schema, default "public". A restore replaces it as a whole, so extensions belong in another one. */
  schema?: string;
  /** Tables whose rows stay out, e.g. sessions, or an index that triggers fill again. */
  withoutRows?: readonly string[];
  /** Columns that stay out because the database computes them again (table → columns). */
  withoutColumns?: Readonly<Record<string, readonly string[]>>;
  /** Tables of which only some rows go in (table → SQL condition). */
  onlyRows?: Readonly<Record<string, string>>;
  /** Tables whose rows are counted at backup and checked again on restore. */
  countTables?: readonly string[];
  /** Columns for ANALYZE after a restore, for tables with very large texts (table → columns). Default: all. */
  analyzeColumns?: Readonly<Record<string, readonly string[]>>;
  /**
   * The restored schema is filled and migrated to today's version: check it or adjust it. An error stops the
   * restore, a returned text goes to the run.
   */
  check?(sql: postgres.Sql, restored: RestoredSchema): Promise<string | void>;
  /** How the schemas of a restore begin; default "restore_new_" and "restore_previous_". */
  schemaNames?: { restored: string; previous: string };
  /** A previous schema that was kept is dropped after this many days, default 7. */
  keepPreviousDays?: number;
  /** Milliseconds since 1970. */
  now?: () => number;
}

interface Item {
  path: string;
  facts: { columns: string[] };
  data: AsyncIterable<Buffer>;
}

interface Dump {
  info: { postgres: string; migrations: string[] };
  counts: Record<string, number>;
  items: AsyncIterable<Item>;
  release(): Promise<void>;
}

interface Staged {
  dir: string;
  info: Record<string, unknown>;
  counts: Record<string, number>;
  facts: Record<string, Record<string, unknown>>;
  test: boolean;
}

/** Fits `BackupSource` of `@basis-app/server`. */
export interface PostgresSource {
  name: string;
  size(): Promise<number>;
  dump(): Promise<Dump>;
  verify(staged: Staged): Promise<string | undefined>;
  restore(staged: Staged): Promise<{
    undo(): Promise<void>;
    commit(keepPrevious: boolean): Promise<string | null>;
  }>;
  discard(staged: Staged): Promise<void>;
  removeLeftovers(): Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const list = (names: readonly string[]) => names.map(identifier).join(", ");
const full = (schema: string, table: string) => `${identifier(schema)}.${identifier(table)}`;

/** COPY text that reads the same everywhere, whatever the server's settings are. */
const SAME_TEXT = `
  SET LOCAL datestyle = 'ISO, YMD';
  SET LOCAL intervalstyle = 'postgres';
  SET LOCAL extra_float_digits = 3;
  SET LOCAL statement_timeout = 0;
  SET LOCAL idle_in_transaction_session_timeout = 0`;

/**
 * A stream of COPY that is always read to its end: when the reader stops earlier (e.g. disk full), a destroyed
 * stream would leave the connection hanging, and the transaction would never end.
 */
async function* toTheEnd(stream: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  const chunks = stream[Symbol.asyncIterator]();
  let next = await chunks.next();
  try {
    while (!next.done) {
      yield next.value;
      next = await chunks.next();
    }
  } finally {
    while (!next.done) next = await chunks.next();
  }
}

async function countRows(
  sql: postgres.Sql | postgres.TransactionSql,
  schema: string,
  tables: readonly string[],
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const [row] = await sql.unsafe(`SELECT count(*) AS n FROM ${full(schema, table)}`);
    counts[table] = Number(row?.n);
  }
  return counts;
}

/**
 * A PostgreSQL database as a source of the backup.
 *
 * A restore builds a second schema next to the current one: the migrations the backup knew, then its rows, then
 * today's migrations. Only when every source of the backup is checked do the two schemas swap their names, in one
 * transaction. Open connections find the new tables with their next query; what the app remembers in memory it has
 * to read again.
 */
export function postgresSource(options: PostgresSourceOptions): PostgresSource {
  const { sql, migrations } = options;
  const name = options.name ?? "database";
  const live = options.schema ?? "public";
  const names = options.schemaNames ?? {
    restored: "restore_new_",
    previous: "restore_previous_",
  };
  const now = options.now ?? Date.now;
  const notes = migrations.table ?? { name: "schema_migrations", file: "name", ranAt: "ran_at" };
  const withoutRows = new Set([...(options.withoutRows ?? []), notes.name]);
  /** Restored schemas by staging folder, until they are in place or discarded. */
  const restored = new Map<string, { stamp: string; sql: postgres.Sql }>();

  const newStamp = () =>
    `${new Date(now()).toISOString().replace(/\D/g, "").slice(0, 14)}_${randomBytes(3).toString("hex")}`;
  const drop = (schema: string) =>
    sql.unsafe(`DROP SCHEMA IF EXISTS ${identifier(schema)} CASCADE`);

  const columnsOf = (table: Table) => {
    const without = options.withoutColumns?.[table.name] ?? [];
    return table.columns.filter((column) => !without.includes(column));
  };

  async function* itemsOf(
    tx: postgres.TransactionSql,
    tables: Table[],
    done: () => Promise<void>,
  ): AsyncGenerator<Item> {
    for (const table of tables) {
      const columns = columnsOf(table);
      const rows = options.onlyRows?.[table.name];
      const from =
        rows || table.partitioned
          ? `(SELECT ${list(columns)} FROM ${full(live, table.name)}${rows ? ` WHERE ${rows}` : ""})`
          : `${full(live, table.name)} (${list(columns)})`;
      const stream = await tx.unsafe(`COPY ${from} TO STDOUT`).readable();
      yield {
        path: table.name,
        facts: { columns },
        data: toTheEnd(stream as AsyncIterable<Buffer>),
      };
    }
    // Everything is read: do not keep the snapshot open while other sources are written.
    await done();
  }

  /** Rows of one table from the staging folder. */
  async function fill(to: postgres.Sql, schema: string, table: Table, staged: Staged) {
    const file = join(staged.dir, table.name);
    const columns = staged.facts[table.name]?.columns;
    if (!(await stat(file).catch(() => null))) return false;
    // An earlier version of the app still backed it up.
    if (withoutRows.has(table.name)) return true;
    if (!Array.isArray(columns))
      throw new PostgresSourceError("restore.itemMissing", { source: `${name}/${table.name}` });
    try {
      const into = await to
        .unsafe(`COPY ${full(schema, table.name)} (${list(columns.map(String))}) FROM STDIN`)
        .writable();
      await pipeline(createReadStream(file), into);
    } catch (error) {
      throw new PostgresSourceError("restore.databaseDamaged", {
        source: name,
        result: `${table.name}: ${(error as Error).message}`,
      });
    }
    return true;
  }

  /** Number generators go on after the highest number that came back. */
  async function moveSequences(to: postgres.Sql, schema: string) {
    const columns = await to`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = ${schema} AND (column_default LIKE 'nextval(%' OR is_identity = 'YES')`;
    for (const { table_name: table, column_name: column } of columns) {
      const from = full(schema, String(table));
      await to.unsafe(
        `SELECT setval(s, coalesce((SELECT max(${identifier(String(column))}) FROM ${from}), 0) + 1, false)
         FROM pg_get_serial_sequence($1, $2) AS s WHERE s IS NOT NULL`,
        [from, String(column)],
      );
    }
  }

  async function checkCounts(to: postgres.Sql, schema: string, staged: Staged) {
    const tables = (options.countTables ?? []).filter((table) => table in staged.counts);
    const counts = await countRows(to, schema, tables);
    const wrong = tables.filter((table) => counts[table] !== staged.counts[table]);
    if (wrong.length > 0)
      throw new PostgresSourceError("restore.countMismatch", {
        source: name,
        details: wrong
          .map((table) => `${table} ${counts[table]}/${staged.counts[table]}`)
          .join(", "),
      });
    return tables.map((table) => `${table}: ${counts[table]}`).join(", ");
  }

  /** Only speed: without it the autovacuum of PostgreSQL does it later. */
  async function analyze(to: postgres.Sql, schema: string) {
    for (const table of await tablesIn(to, schema)) {
      const columns = options.analyzeColumns?.[table.name];
      await to
        .unsafe(`ANALYZE ${full(schema, table.name)}${columns ? ` (${list(columns)})` : ""}`)
        .catch(() => {});
    }
  }

  const discard = async (staged: { dir: string }) => {
    const found = restored.get(staged.dir);
    if (!found) return;
    restored.delete(staged.dir);
    await found.sql.end({ timeout: 5 }).catch(() => {});
    await drop(names.restored + found.stamp);
  };

  return {
    name,

    async size() {
      const [row] = await sql`SELECT pg_database_size(current_database()) AS n`;
      return Number(row?.n);
    },

    async dump() {
      let finish = () => {};
      const finished = new Promise<void>((resolve) => (finish = resolve));
      let transaction: Promise<unknown> = Promise.resolve();
      const release = async () => {
        finish();
        await transaction.catch(() => {});
      };
      return new Promise((resolve, reject) => {
        transaction = sql.begin("isolation level repeatable read read only", async (tx) => {
          await tx.unsafe(SAME_TEXT);
          const [version] = await tx`SHOW server_version`;
          const ran = await tx`
            SELECT ${tx(notes.file)} AS file FROM ${tx(live)}.${tx(notes.name)} ORDER BY 1`;
          const tables = await tablesIn(tx, live);
          const known = new Set(tables.map((table) => table.name));
          resolve({
            info: {
              postgres: String(version?.server_version),
              migrations: ran.map((row) => String(row.file)),
            },
            counts: await countRows(
              tx,
              live,
              (options.countTables ?? []).filter((table) => known.has(table)),
            ),
            items: itemsOf(
              tx,
              tables.filter((table) => !withoutRows.has(table.name) && columnsOf(table).length > 0),
              release,
            ),
            release,
          });
          await finished;
        });
        transaction.catch(reject);
      });
    },

    async verify(staged) {
      const ran = staged.info.migrations;
      if (!Array.isArray(ran))
        throw new PostgresSourceError("restore.itemMissing", { source: name });
      const stamp = newStamp();
      const schema = names.restored + stamp;
      const to = connect(options.url, { max: 1, schema });
      restored.set(staged.dir, { stamp, sql: to });
      await to.unsafe(`CREATE SCHEMA ${identifier(schema)}`);
      try {
        await migrate(to, { ...migrations, only: ran.map(String) });
      } catch (error) {
        if (error instanceof NewerDatabaseError)
          throw new PostgresSourceError("restore.newerDatabase", {
            file: error.unknown.at(-1) ?? "",
          });
        throw error;
      }
      // What the migrations put in themselves comes from the backup.
      const tables = await tablesIn(to, schema);
      const empty = tables.filter((table) => table.name !== notes.name);
      if (empty.length > 0)
        await to.unsafe(
          `TRUNCATE ${empty.map((table) => full(schema, table.name)).join(", ")} CASCADE`,
        );
      let filled = 0;
      for (const table of tables) if (await fill(to, schema, table, staged)) filled++;
      const expected = staged.counts.items;
      if (expected !== undefined && filled !== expected)
        throw new PostgresSourceError("restore.countMismatch", {
          source: name,
          details: `${filled}/${expected}`,
        });
      await moveSequences(to, schema);
      const counts = await checkCounts(to, schema, staged);
      await migrate(to, migrations);
      await analyze(to, schema);
      const note = await options.check?.(to, { schema, test: staged.test });
      return [counts, note].filter(Boolean).join("; ") || undefined;
    },

    async restore(staged) {
      const found = restored.get(staged.dir);
      if (!found) throw new PostgresSourceError("restore.itemMissing", { source: name });
      const next = names.restored + found.stamp;
      const previous = names.previous + found.stamp;
      await found.sql.end();
      const rename = (steps: Array<[from: string, to: string]>) =>
        sql.begin(async (tx) => {
          for (const [from, to] of steps)
            await tx.unsafe(`ALTER SCHEMA ${identifier(from)} RENAME TO ${identifier(to)}`);
        });
      await rename([
        [live, previous],
        [next, live],
      ]);
      restored.delete(staged.dir);
      return {
        async undo() {
          await rename([
            [live, next],
            [previous, live],
          ]);
          await drop(next);
        },
        async commit(keepPrevious) {
          if (keepPrevious) return previous;
          await drop(previous);
          return null;
        },
      };
    },

    discard,

    async removeLeftovers() {
      const keep = (options.keepPreviousDays ?? 7) * DAY_MS;
      const schemas = await sql`SELECT nspname AS name FROM pg_namespace`;
      const own = new Set([...restored.values()].map(({ stamp }) => names.restored + stamp));
      for (const { name: schema } of schemas as unknown as Array<{ name: string }>) {
        if (schema.startsWith(names.restored)) {
          if (!own.has(schema)) await drop(schema);
        } else if (schema.startsWith(names.previous)) {
          const day = /^(\d{4})(\d\d)(\d\d)/.exec(schema.slice(names.previous.length));
          if (day && now() - Date.parse(`${day[1]}-${day[2]}-${day[3]}`) > keep) await drop(schema);
        }
      }
    },
  };
}
