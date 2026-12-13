import type { DatabaseSync } from "node:sqlite";
import type { PendingRepo, RecoveryRepo, SettingsRepo, TotpRecord, TotpRepo } from "./types.js";

/** Second factor, pending sign-ins and settings in the SQLite file. */
export function sqliteAuthRepos(db: DatabaseSync) {
  const totp: TotpRepo = {
    async get(id) {
      const r = db.prepare("SELECT * FROM totp WHERE account_id = ?").get(id);
      const n = (v: unknown) => (v == null ? null : Number(v));
      const t = (v: unknown) => (v == null ? null : String(v));
      return r
        ? ({
            sealedSecret: t(r.sealed_secret),
            confirmedAt: n(r.confirmed_at),
            lastStep: n(r.last_step),
            draftSecret: t(r.draft_secret),
            draftExpiresAt: n(r.draft_expires_at),
          } satisfies TotpRecord)
        : null;
    },
    async putDraft(id, draft, expiresAt) {
      db.prepare(
        `INSERT INTO totp (account_id, draft_secret, draft_expires_at) VALUES (?, ?, ?)
         ON CONFLICT (account_id) DO UPDATE SET draft_secret = excluded.draft_secret,
           draft_expires_at = excluded.draft_expires_at`,
      ).run(id, draft, expiresAt);
    },
    async confirmDraft(id, draft, step, now) {
      return (
        Number(
          db
            .prepare(
              `UPDATE totp SET sealed_secret = draft_secret, confirmed_at = ?, last_step = ?, draft_secret = NULL,
                 draft_expires_at = NULL WHERE account_id = ? AND draft_secret = ?`,
            )
            .run(now, step, id, draft).changes,
        ) === 1
      );
    },
    async useStep(id, expected, step) {
      return (
        Number(
          db
            .prepare("UPDATE totp SET last_step = ? WHERE account_id = ? AND last_step IS ?")
            .run(step, id, expected).changes,
        ) === 1
      );
    },
    async remove(id) {
      db.prepare("DELETE FROM totp WHERE account_id = ?").run(id);
    },
  };
  const recovery: RecoveryRepo = {
    async replace(id, hashes, now) {
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM recovery_codes WHERE account_id = ?").run(id);
        const insert = db.prepare(
          "INSERT INTO recovery_codes (account_id, code_hash, created_at) VALUES (?, ?, ?)",
        );
        for (const h of hashes) insert.run(id, h, now);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async use(id, hash) {
      return (
        Number(
          db
            .prepare("DELETE FROM recovery_codes WHERE account_id = ? AND code_hash = ?")
            .run(id, hash).changes,
        ) === 1
      );
    },
    async count(id) {
      return Number(
        (
          db.prepare("SELECT COUNT(*) AS n FROM recovery_codes WHERE account_id = ?").get(id) as {
            n: number;
          }
        ).n,
      );
    },
    async removeAll(id) {
      db.prepare("DELETE FROM recovery_codes WHERE account_id = ?").run(id);
    },
  };
  const pending: PendingRepo = {
    async create(p) {
      db.prepare(
        "INSERT INTO pending_signins (token_hash, account_id, expires_at, failures) VALUES (?, ?, ?, ?)",
      ).run(p.tokenHash, p.accountId, p.expiresAt, p.failures);
    },
    async find(hash) {
      const r = db.prepare("SELECT * FROM pending_signins WHERE token_hash = ?").get(hash);
      return r
        ? {
            tokenHash: String(r.token_hash),
            accountId: String(r.account_id),
            expiresAt: Number(r.expires_at),
            failures: Number(r.failures),
          }
        : null;
    },
    async fail(hash) {
      db.prepare("UPDATE pending_signins SET failures = failures + 1 WHERE token_hash = ?").run(
        hash,
      );
      const r = db.prepare("SELECT failures FROM pending_signins WHERE token_hash = ?").get(hash);
      return r ? Number(r.failures) : 0;
    },
    async delete(hash) {
      return (
        Number(db.prepare("DELETE FROM pending_signins WHERE token_hash = ?").run(hash).changes) ===
        1
      );
    },
    async deleteExpired(now) {
      return Number(
        db.prepare("DELETE FROM pending_signins WHERE expires_at <= ?").run(now).changes,
      );
    },
  };
  const settings: SettingsRepo = {
    async get<T>(key: string) {
      const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
      return r ? (JSON.parse(String(r.value)) as T) : null;
    },
    async set(key, value) {
      if (value === undefined || value === null) {
        db.prepare("DELETE FROM settings WHERE key = ?").run(key);
        return;
      }
      db.prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      ).run(key, JSON.stringify(value));
    },
  };
  return { totp, recovery, pending, settings };
}
