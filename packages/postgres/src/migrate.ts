import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type postgres from "postgres";

/** From Ablago (motom001/dms), path server/src/datenbank/db.ts: migrations in order, never backwards. */

/** A newer version of the app has migrated this database; this version must not work on it. */
export class NewerDatabaseError extends Error {
  /** Migrations in the database that this version does not know, sorted. */
  readonly unknown: readonly string[];

  constructor(unknown: readonly string[]) {
    super(`The database was migrated by a newer version of the app (${unknown.at(-1)}).`);
    this.name = "NewerDatabaseError";
    this.unknown = unknown;
  }
}

/** Number of the lock while migrating; the same in every version of an app. */
export const MIGRATION_LOCK = 4711001;

export interface MigrateOptions {
  /** Folder with the `.sql` files; they run in the order of their names. */
  folder: string;
  /** Where the app notes what has run. An app that has such a table names it and its two columns. */
  table?: { name: string; file: string; ranAt: string };
  lock?: number;
  /** Run only these files, to bring an empty schema to an earlier state. One that is missing here is an error. */
  only?: readonly string[];
  /** Before each open migration, for a start page: number, how many, file. */
  onStep?: (number: number, total: number, file: string) => void;
  /** After each migration. */
  onDone?: (file: string) => void;
  /** Another process holds the lock and is migrating; this one waits for it. */
  onWait?: () => void;
}

/**
 * Runs every `.sql` file that has not run yet, all in one transaction: when one fails, the database stays as it
 * was. A lock keeps two processes from migrating at once. Throws `NewerDatabaseError` when the database knows a
 * migration this version does not: an older version would overlook new columns, for example for rights.
 */
export async function migrate(sql: postgres.Sql, options: MigrateOptions): Promise<void> {
  const table = options.table ?? { name: "schema_migrations", file: "name", ranAt: "ran_at" };
  const lock = options.lock ?? MIGRATION_LOCK;
  const all = (await readdir(options.folder)).filter((f) => f.endsWith(".sql")).sort();
  const missing = (options.only ?? []).filter((file) => !all.includes(file)).sort();
  if (missing.length > 0) throw new NewerDatabaseError(missing);
  const files = options.only ? all.filter((file) => options.only?.includes(file)) : all;
  await sql.begin(async (tx) => {
    const [free] = await tx`SELECT pg_try_advisory_xact_lock(${lock}) AS got`;
    if (!free?.got) {
      options.onWait?.();
      await tx`SELECT pg_advisory_xact_lock(${lock})`;
    }
    await tx`
      CREATE TABLE IF NOT EXISTS ${tx(table.name)} (
        ${tx(table.file)} text PRIMARY KEY,
        ${tx(table.ranAt)} timestamptz NOT NULL DEFAULT now()
      )`;
    const ran = await tx`SELECT ${tx(table.file)} AS file FROM ${tx(table.name)}`;
    const done = new Set(ran.map((row) => String(row.file)));
    const known = new Set(files);
    const unknown = [...done].filter((file) => !known.has(file)).sort();
    if (unknown.length > 0) throw new NewerDatabaseError(unknown);
    const open = files.filter((file) => !done.has(file));
    for (const [index, file] of open.entries()) {
      options.onStep?.(index + 1, open.length, file);
      await tx.unsafe(await readFile(join(options.folder, file), "utf8"));
      await tx`INSERT INTO ${tx(table.name)} (${tx(table.file)}) VALUES (${file})`;
      options.onDone?.(file);
    }
  });
}
