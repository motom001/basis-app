import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "./migrations.js";
import {
  type Account,
  type AccountPatch,
  type AccountRepo,
  type NewAccount,
  type Store,
  StoreConflict,
  normalizeEmail,
} from "./types.js";

export interface SqliteStoreOptions {
  /** Path of the database file, or `:memory:`. The folder must exist. */
  path: string;
}

/**
 * The store in one SQLite file, through `node:sqlite` built into Node (ADR 0001, decision 2): no native build.
 * Opens the file, applies missing migrations and uses write-ahead logging.
 */
export function sqliteStore(options: SqliteStoreOptions): Store {
  const db = new DatabaseSync(options.path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);

  const row = (r: Record<string, unknown> | undefined): Account | null =>
    r
      ? {
          id: String(r.id),
          email: String(r.email),
          name: String(r.name),
          role: String(r.role),
          locked: r.locked === 1,
          locale: r.locale == null ? null : String(r.locale),
          createdAt: Number(r.created_at),
          updatedAt: Number(r.updated_at),
        }
      : null;

  const conflict = (error: unknown): never => {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE constraint failed: accounts.email"))
      throw new StoreConflict("email");
    if (message.includes("UNIQUE constraint failed: accounts.id")) throw new StoreConflict("id");
    throw error;
  };

  const accounts: AccountRepo = {
    async create(input: NewAccount, now: number) {
      const email = normalizeEmail(input.email);
      try {
        db.prepare(
          `INSERT INTO accounts (id, email, name, role, locked, locale, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          input.id,
          email,
          input.name,
          input.role,
          input.locked ? 1 : 0,
          input.locale,
          now,
          now,
        );
      } catch (error) {
        conflict(error);
      }
      return { ...input, email, createdAt: now, updatedAt: now };
    },
    async get(id) {
      return row(db.prepare("SELECT * FROM accounts WHERE id = ?").get(id));
    },
    async findByEmail(email) {
      return row(db.prepare("SELECT * FROM accounts WHERE email = ?").get(normalizeEmail(email)));
    },
    async list() {
      return db
        .prepare("SELECT * FROM accounts")
        .all()
        .map((r) => row(r)!)
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
    },
    async update(id, patch: AccountPatch, now) {
      const current = await accounts.get(id);
      if (!current) return null;
      const next: Account = {
        ...current,
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
        updatedAt: now,
      };
      next.email = normalizeEmail(next.email);
      try {
        db.prepare(
          `UPDATE accounts SET email = ?, name = ?, role = ?, locked = ?, locale = ?, updated_at = ? WHERE id = ?`,
        ).run(next.email, next.name, next.role, next.locked ? 1 : 0, next.locale, now, id);
      } catch (error) {
        conflict(error);
      }
      return next;
    },
    async delete(id) {
      return Number(db.prepare("DELETE FROM accounts WHERE id = ?").run(id).changes) > 0;
    },
  };

  return {
    accounts,
    async close() {
      db.close();
    },
  };
}

/** Applies the migrations that are missing, each in its own transaction. */
function migrate(db: DatabaseSync): void {
  const current = Number(
    (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version,
  );
  if (current > MIGRATIONS.length) {
    throw new Error(
      `The database is from a newer version (schema ${current}, this package knows ${MIGRATIONS.length})`,
    );
  }
  for (let step = current; step < MIGRATIONS.length; step++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[step]!);
      db.exec(`PRAGMA user_version = ${step + 1}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
