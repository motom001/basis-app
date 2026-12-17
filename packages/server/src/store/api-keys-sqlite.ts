import type { DatabaseSync } from "node:sqlite";
import type { ApiKey, ApiKeyLevel, ApiKeyRepo } from "./types.js";

type Row = Record<string, unknown>;

/** The stored JSON list of extra rights; anything else counts as none. */
function extrasOf(value: unknown): string[] {
  try {
    const list: unknown = JSON.parse(String(value ?? "[]"));
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
const num = (v: unknown) => (v == null ? null : Number(v));

function key(r: Row | undefined): ApiKey | null {
  if (!r) return null;
  return {
    id: String(r.id),
    accountId: String(r.account_id),
    name: String(r.name),
    prefix: String(r.prefix),
    level: String(r.level) as ApiKeyLevel,
    tool: r.tool == null ? null : String(r.tool),
    extras: extrasOf(r.extras),
    expiresAt: num(r.expires_at),
    createdAt: Number(r.created_at),
    lastUsedAt: num(r.last_used_at),
  };
}

/** API keys in the SQLite file (#45). */
export function sqliteApiKeyRepo(db: DatabaseSync): ApiKeyRepo {
  return {
    async create(k, hash, max) {
      // One statement: the limit holds even when two keys are made at once.
      const r = db
        .prepare(
          `INSERT INTO api_keys (id, account_id, name, prefix, hash, level, tool, extras, expires_at, created_at, last_used_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE (SELECT COUNT(*) FROM api_keys WHERE account_id = ?) < ?`,
        )
        .run(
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
          k.accountId,
          max,
        );
      return Number(r.changes) > 0;
    },
    async get(id) {
      return key(db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id));
    },
    async findByHash(hash) {
      return key(db.prepare("SELECT * FROM api_keys WHERE hash = ?").get(hash));
    },
    async list(accountId) {
      const rows =
        accountId === undefined
          ? db.prepare("SELECT * FROM api_keys ORDER BY created_at, id").all()
          : db
              .prepare("SELECT * FROM api_keys WHERE account_id = ? ORDER BY created_at, id")
              .all(accountId);
      return rows.map((r) => key(r)!);
    },
    async update(id, patch) {
      if (patch.name !== undefined)
        db.prepare("UPDATE api_keys SET name = ? WHERE id = ?").run(patch.name, id);
      if (patch.expiresAt !== undefined)
        db.prepare("UPDATE api_keys SET expires_at = ? WHERE id = ?").run(patch.expiresAt, id);
      return key(db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id));
    },
    async touch(id, at) {
      db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(at, id);
    },
    async delete(id) {
      return Number(db.prepare("DELETE FROM api_keys WHERE id = ?").run(id).changes) > 0;
    },
    async deleteByAccount(accountId) {
      return Number(db.prepare("DELETE FROM api_keys WHERE account_id = ?").run(accountId).changes);
    },
  };
}
