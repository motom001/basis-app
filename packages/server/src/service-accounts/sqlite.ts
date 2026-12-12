// From Ablago (motom001/dms), server/src/konten/konto-repo-pg.ts (service accounts, there rows of `benutzer`).
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { MIGRATIONS } from "../store/migrations.js";
import {
  type ServiceAccount,
  type ServiceAccountOwner,
  type ServiceAccountRepo,
  StoreConflict,
} from "../store/types.js";

/**
 * Table of the service accounts (#72): a step of the store's migrations, so `sqliteStore` creates it. Exported for
 * an app that keeps them in a database of its own.
 */
export const SERVICE_ACCOUNTS_MIGRATION: string = MIGRATIONS.find((m) =>
  m.includes("CREATE TABLE service_accounts"),
)!;

const num = (v: unknown) => (v == null ? null : Number(v));

function row(r: Record<string, unknown> | undefined): ServiceAccount | null {
  if (!r) return null;
  return {
    id: String(r.id),
    owner: String(r.owner) as ServiceAccountOwner,
    ownerId: String(r.owner_id),
    name: String(r.name),
    rights: JSON.parse(String(r.rights)) as string[],
    paused: Number(r.paused) === 1,
    pausedAt: num(r.paused_at),
    pausedBy: r.paused_by == null ? null : String(r.paused_by),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    lastActiveAt: num(r.last_active_at),
  };
}

/** Service accounts in the SQLite file. */
export function sqliteServiceAccountRepo(db: DatabaseSync): ServiceAccountRepo {
  const get = (id: string) =>
    row(db.prepare("SELECT * FROM service_accounts WHERE id = ?").get(id));
  return {
    async create(a, now) {
      try {
        db.prepare(
          `INSERT INTO service_accounts (id, owner, owner_id, name, rights, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(a.id, a.owner, a.ownerId, a.name, JSON.stringify(a.rights), now, now);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (message.includes("service_accounts.id")) throw new StoreConflict("id");
        if (message.includes("UNIQUE constraint failed")) throw new StoreConflict("owner");
        throw error;
      }
      return get(a.id)!;
    },
    async get(id) {
      return get(id);
    },
    async list() {
      return db
        .prepare(
          `SELECT * FROM service_accounts
           ORDER BY CASE owner WHEN 'package' THEN 0 ELSE 1 END, name, id`,
        )
        .all()
        .map((r) => row(r)!);
    },
    async update(id, patch, now) {
      const sets: string[] = ["updated_at = ?"];
      const args: SQLInputValue[] = [now];
      const set = (column: string, value: SQLInputValue) => {
        sets.push(`${column} = ?`);
        args.push(value);
      };
      if (patch.name !== undefined) set("name", patch.name);
      if (patch.rights !== undefined) set("rights", JSON.stringify(patch.rights));
      if (patch.paused !== undefined) set("paused", patch.paused ? 1 : 0);
      if (patch.pausedAt !== undefined) set("paused_at", patch.pausedAt);
      if (patch.pausedBy !== undefined) set("paused_by", patch.pausedBy);
      const changed = db
        .prepare(`UPDATE service_accounts SET ${sets.join(", ")} WHERE id = ?`)
        .run(...args, id).changes;
      return Number(changed) > 0 ? get(id) : null;
    },
    async touch(id, at) {
      db.prepare("UPDATE service_accounts SET last_active_at = ? WHERE id = ?").run(at, id);
    },
    async delete(id) {
      return Number(db.prepare("DELETE FROM service_accounts WHERE id = ?").run(id).changes) > 0;
    },
  };
}
