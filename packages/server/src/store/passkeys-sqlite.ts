import type { DatabaseSync } from "node:sqlite";
import { type PasskeyRepo, type StoredPasskey, StoreConflict } from "./types.js";

type Row = Record<string, unknown>;

function passkey(r: Row | undefined): StoredPasskey | null {
  if (!r) return null;
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    credentialId: String(r.credential_id),
    publicKey: String(r.public_key),
    counter: Number(r.counter),
    name: String(r.name),
    rpId: String(r.rp_id),
    transports: JSON.parse(String(r.transports)) as string[],
    multiDevice: Number(r.multi_device) === 1,
    createdAt: Number(r.created_at),
    lastUsedAt: r.last_used_at == null ? null : Number(r.last_used_at),
  };
}

/** Passkeys (#44) in the SQLite file. */
export function sqlitePasskeyRepo(db: DatabaseSync): PasskeyRepo {
  const changed = (r: { changes: number | bigint }) => Number(r.changes) > 0;
  return {
    async add(p, max) {
      // One statement: the limit and the insert cannot be split by another request.
      try {
        return changed(
          db
            .prepare(
              `INSERT INTO passkeys (id, account_id, credential_id, public_key, counter, name, rp_id, transports,
                 multi_device, created_at, last_used_at)
               SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
               WHERE (SELECT COUNT(*) FROM passkeys WHERE account_id = ?) < ?`,
            )
            .run(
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
              p.accountId,
              max,
            ),
        );
      } catch (error) {
        if (/UNIQUE constraint failed: passkeys\.credential_id/u.test(String(error)))
          throw new StoreConflict("credential");
        throw error;
      }
    },
    async listByAccount(accountId) {
      return db
        .prepare("SELECT * FROM passkeys WHERE account_id = ? ORDER BY created_at, id")
        .all(accountId)
        .map((r) => passkey(r)!);
    },
    async findByCredential(credentialId) {
      return passkey(
        db.prepare("SELECT * FROM passkeys WHERE credential_id = ?").get(credentialId),
      );
    },
    async rename(accountId, id, name) {
      return changed(
        db
          .prepare("UPDATE passkeys SET name = ? WHERE id = ? AND account_id = ?")
          .run(name, id, accountId),
      );
    },
    async use(id, expected, counter, at) {
      return changed(
        db
          .prepare("UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ? AND counter = ?")
          .run(counter, at, id, expected),
      );
    },
    async remove(accountId, id) {
      return changed(
        db.prepare("DELETE FROM passkeys WHERE id = ? AND account_id = ?").run(id, accountId),
      );
    },
    async removeAll(accountId) {
      return Number(db.prepare("DELETE FROM passkeys WHERE account_id = ?").run(accountId).changes);
    },
  };
}
