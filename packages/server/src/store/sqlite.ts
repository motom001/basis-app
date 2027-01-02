import { DatabaseSync } from "node:sqlite";
import { GENESIS, canonical, entryHash } from "../log/chain.js";
import { MIGRATIONS } from "./migrations.js";
import { sqliteAuthRepos } from "./sqlite-auth.js";
import { sqliteOAuthRepo } from "./oauth-sqlite.js";
import { sqliteApiKeyRepo } from "./api-keys-sqlite.js";
import { sqlitePasskeyRepo } from "./passkeys-sqlite.js";
import { sqliteServiceAccountRepo } from "../service-accounts/sqlite.js";
import { sqliteShortState } from "./short-sqlite.js";
import { sqliteRequestDetails } from "./requests-sqlite.js";
import { sqliteImportRepo } from "./import-sqlite.js";
import { type Clock, systemClock } from "../clock.js";
import {
  type Account,
  type AccountPatch,
  type AccountRepo,
  type LogEntry,
  type LogInput,
  type LogRepo,
  type NewAccount,
  type PasswordRepo,
  type Session,
  type SessionRepo,
  type Store,
  StoreConflict,
  normalizeEmail,
} from "./types.js";

export interface SqliteStoreOptions {
  /** Path of the database file, or `:memory:`. The folder must exist. */
  path: string;
  /** Decides when short-lived entries expire; tests move it forward. */
  clock?: Clock;
}

/**
 * The store in one SQLite file, through `node:sqlite` built into Node (ADR 0001, decision 2): no native build.
 * Opens the file, applies missing migrations and uses write-ahead logging.
 */
export function sqliteStore(options: SqliteStoreOptions): Store {
  const db = new DatabaseSync(options.path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  try {
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }

  const row = (r: Record<string, unknown> | undefined): Account | null =>
    r
      ? {
          id: String(r.id),
          email: String(r.email),
          name: String(r.name),
          role: String(r.role),
          locked: r.locked === 1,
          locale: r.locale == null ? null : String(r.locale),
          lastSignInAt: r.last_signin_at == null ? null : Number(r.last_signin_at),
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
      return { ...input, email, lastSignInAt: null, createdAt: now, updatedAt: now };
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
          `UPDATE accounts SET email = ?, name = ?, role = ?, locked = ?, locale = ?, last_signin_at = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          next.email,
          next.name,
          next.role,
          next.locked ? 1 : 0,
          next.locale,
          next.lastSignInAt,
          now,
          id,
        );
      } catch (error) {
        conflict(error);
      }
      return next;
    },
    async delete(id) {
      return Number(db.prepare("DELETE FROM accounts WHERE id = ?").run(id).changes) > 0;
    },
  };

  const logRow = (r: Record<string, unknown>): LogEntry => ({
    seq: Number(r.seq),
    at: Number(r.at),
    actor: r.actor == null ? null : String(r.actor),
    via: String(r.via) as LogEntry["via"],
    viaId: r.via_id == null ? null : String(r.via_id),
    action: String(r.action),
    target: r.target == null ? null : String(r.target),
    result: String(r.result) as LogEntry["result"],
    details: JSON.parse(String(r.details)) as Record<string, unknown>,
    prevHash: String(r.prev_hash),
    hash: String(r.hash),
  });

  const log: LogRepo = {
    async append(input: LogInput) {
      // node:sqlite is synchronous: nothing else runs between reading the last entry and writing the next.
      // BEGIN IMMEDIATE also keeps a second process on the same file out until COMMIT.
      db.exec("BEGIN IMMEDIATE");
      try {
        const last = db.prepare("SELECT seq, hash FROM log ORDER BY seq DESC LIMIT 1").get() as
          { seq: number; hash: string } | undefined;
        const seq = (last ? Number(last.seq) : 0) + 1;
        const prevHash = last ? String(last.hash) : GENESIS;
        const hash = entryHash(prevHash, seq, input);
        db.prepare(
          `INSERT INTO log (seq, at, actor, via, via_id, action, target, result, details, prev_hash, hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          seq,
          input.at,
          input.actor,
          input.via,
          input.viaId,
          input.action,
          input.target,
          input.result,
          canonical(input.details),
          prevHash,
          hash,
        );
        db.exec("COMMIT");
        return {
          ...input,
          details: JSON.parse(canonical(input.details)) as Record<string, unknown>,
          seq,
          prevHash,
          hash,
        };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async query(q) {
      const where: string[] = [];
      const args: (string | number)[] = [];
      const add = (clause: string, ...values: (string | number)[]) => {
        where.push(clause);
        args.push(...values);
      };
      if (q.actor !== undefined) add("actor = ?", q.actor);
      if (q.target !== undefined) add("target = ?", q.target);
      if (q.action !== undefined) add("substr(action, 1, ?) = ?", q.action.length, q.action);
      if (q.before !== undefined) add("seq < ?", q.before);
      if (q.via !== undefined) add("via = ?", q.via);
      if (q.viaId !== undefined) add("via_id = ?", q.viaId);
      const sql = `SELECT * FROM log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY seq DESC LIMIT ?`;
      return db
        .prepare(sql)
        .all(...args, q.limit ?? 100)
        .map(logRow);
    },
    async range(from, limit) {
      return db
        .prepare("SELECT * FROM log WHERE seq >= ? ORDER BY seq LIMIT ?")
        .all(from, limit)
        .map(logRow);
    },
    async trimBefore(at) {
      // The newest entry always stays, so that the chain goes on from it.
      return Number(
        db.prepare("DELETE FROM log WHERE at < ? AND seq < (SELECT MAX(seq) FROM log)").run(at)
          .changes,
      );
    },
  };

  const passwords: PasswordRepo = {
    async get(id) {
      const r = db.prepare("SELECT hash, updated_at FROM passwords WHERE account_id = ?").get(id);
      return r ? { hash: String(r.hash), updatedAt: Number(r.updated_at) } : null;
    },
    async set(id, hash, now) {
      db.prepare(
        `INSERT INTO passwords (account_id, hash, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (account_id) DO UPDATE SET hash = excluded.hash, updated_at = excluded.updated_at`,
      ).run(id, hash, now);
    },
    async remove(id) {
      db.prepare("DELETE FROM passwords WHERE account_id = ?").run(id);
    },
  };

  const sessionRow = (r: Record<string, unknown> | undefined): Session | null =>
    r
      ? {
          id: String(r.id),
          tokenHash: String(r.token_hash),
          accountId: String(r.account_id),
          createdAt: Number(r.created_at),
          lastUsedAt: Number(r.last_used_at),
          expiresAt: Number(r.expires_at),
          userAgent: String(r.user_agent),
          address: String(r.address),
          freshUntil: r.fresh_until == null ? null : Number(r.fresh_until),
        }
      : null;

  const sessions: SessionRepo = {
    async create(x) {
      db.prepare(
        `INSERT INTO sessions (id, token_hash, account_id, created_at, last_used_at, expires_at, user_agent, address,
           fresh_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        x.id,
        x.tokenHash,
        x.accountId,
        x.createdAt,
        x.lastUsedAt,
        x.expiresAt,
        x.userAgent,
        x.address,
        x.freshUntil,
      );
    },
    async get(id) {
      return sessionRow(db.prepare("SELECT * FROM sessions WHERE id = ?").get(id));
    },
    async findByTokenHash(tokenHash) {
      return sessionRow(db.prepare("SELECT * FROM sessions WHERE token_hash = ?").get(tokenHash));
    },
    async listByAccount(accountId) {
      return db
        .prepare("SELECT * FROM sessions WHERE account_id = ? ORDER BY last_used_at DESC")
        .all(accountId)
        .map((r) => sessionRow(r)!);
    },
    async touch(id, lastUsedAt, freshUntil) {
      if (freshUntil === undefined)
        db.prepare("UPDATE sessions SET last_used_at = ? WHERE id = ?").run(lastUsedAt, id);
      else
        db.prepare("UPDATE sessions SET last_used_at = ?, fresh_until = ? WHERE id = ?").run(
          lastUsedAt,
          freshUntil,
          id,
        );
    },
    async delete(id) {
      return Number(db.prepare("DELETE FROM sessions WHERE id = ?").run(id).changes) > 0;
    },
    async deleteByAccount(accountId, exceptId) {
      return Number(
        db
          .prepare("DELETE FROM sessions WHERE account_id = ? AND id IS NOT ?")
          .run(accountId, exceptId ?? null).changes,
      );
    },
    async deleteStale(now, idleBefore) {
      return Number(
        db
          .prepare("DELETE FROM sessions WHERE expires_at <= ? OR last_used_at < ?")
          .run(now, idleBefore).changes,
      );
    },
  };

  return {
    accounts,
    oauth: sqliteOAuthRepo(db),
    short: sqliteShortState(db, options.clock ?? systemClock),
    ...sqliteAuthRepos(db),
    log,
    passwords,
    sessions,
    passkeys: sqlitePasskeyRepo(db),
    serviceAccounts: sqliteServiceAccountRepo(db),
    async close() {
      db.close();
    },
    apiKeys: sqliteApiKeyRepo(db),
    requests: sqliteRequestDetails(db),
    imports: sqliteImportRepo(db),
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
