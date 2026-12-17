import type { DatabaseSync } from "node:sqlite";
import { type ImportBatch, type ImportRepo, StoreConflict, normalizeEmail } from "./types.js";

/**
 * The import of an app's accounts (#346) into the SQLite file: one `BEGIN IMMEDIATE` transaction, so a second
 * process waits and a failing row leaves the file as it was.
 */
export function sqliteImportRepo(db: DatabaseSync): ImportRepo {
  return {
    async importAll(batch: ImportBatch) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const n = db.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number };
        if (Number(n.n) > 0) throw new StoreConflict("accounts");
        const account = db.prepare(
          `INSERT INTO accounts (id, email, name, role, locked, locale, last_signin_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const a of batch.accounts)
          account.run(
            a.id,
            normalizeEmail(a.email),
            a.name,
            a.role,
            a.locked ? 1 : 0,
            a.locale,
            a.lastSignInAt,
            a.createdAt,
            a.updatedAt,
          );
        const password = db.prepare(
          "INSERT INTO passwords (account_id, hash, updated_at) VALUES (?, ?, ?)",
        );
        for (const p of batch.passwords) password.run(p.accountId, p.hash, p.updatedAt);
        const totp = db.prepare(
          "INSERT INTO totp (account_id, sealed_secret, confirmed_at, last_step) VALUES (?, ?, ?, ?)",
        );
        for (const t of batch.totp)
          totp.run(t.accountId, t.sealedSecret, t.confirmedAt, t.lastStep);
        const code = db.prepare(
          "INSERT INTO recovery_codes (account_id, code_hash, created_at) VALUES (?, ?, ?)",
        );
        for (const r of batch.recovery)
          for (const h of new Set(r.codeHashes)) code.run(r.accountId, h, r.createdAt);
        const passkey = db.prepare(
          `INSERT INTO passkeys (id, account_id, credential_id, public_key, counter, name, rp_id, transports,
             multi_device, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const p of batch.passkeys)
          passkey.run(
            p.id,
            p.accountId,
            p.credentialId,
            p.publicKey,
            p.counter,
            p.name,
            p.rpId,
            JSON.stringify(p.transports),
            p.multiDevice ? 1 : 0,
            p.createdAt,
            p.lastUsedAt,
          );
        const apiKey = db.prepare(
          `INSERT INTO api_keys (id, account_id, name, prefix, hash, level, tool, extras, expires_at, created_at,
             last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const { key: k, hash } of batch.apiKeys)
          apiKey.run(
            k.id,
            k.accountId,
            k.name,
            k.prefix,
            hash,
            k.level,
            k.tool,
            JSON.stringify(k.extras ?? []),
            k.expiresAt,
            k.createdAt,
            k.lastUsedAt,
          );
        const setting = db.prepare(
          "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        );
        for (const s of batch.settings)
          if (s.value !== undefined && s.value !== null)
            setting.run(s.key, JSON.stringify(s.value));
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
