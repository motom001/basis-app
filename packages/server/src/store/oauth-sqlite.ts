import type { DatabaseSync } from "node:sqlite";
import type {
  OAuthAuthMethod,
  OAuthClient,
  OAuthClientSource,
  OAuthGrant,
  OAuthRepo,
} from "./types.js";

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null ? null : Number(v));
const text = (v: unknown) => (v == null ? null : String(v));

function client(r: Row | undefined): OAuthClient | null {
  if (!r) return null;
  return {
    id: String(r.id),
    name: String(r.name),
    redirectUris: JSON.parse(String(r.redirect_uris)) as string[],
    auth: String(r.auth) as OAuthAuthMethod,
    secretHash: text(r.secret_hash),
    source: String(r.source) as OAuthClientSource,
    createdAt: Number(r.created_at),
    fetchedAt: num(r.fetched_at),
  };
}

function grant(r: Row | undefined): OAuthGrant | null {
  if (!r) return null;
  return {
    id: String(r.id),
    clientId: String(r.client_id),
    accountId: String(r.account_id),
    scopes: JSON.parse(String(r.scopes)) as string[],
    resource: String(r.resource),
    createdAt: Number(r.created_at),
    lastUsedAt: num(r.last_used_at),
    accessHash: String(r.access_hash),
    accessUntil: Number(r.access_until),
    refreshHash: String(r.refresh_hash),
    refreshUntil: Number(r.refresh_until),
    previousRefreshHash: text(r.previous_refresh_hash),
  };
}

/** OAuth apps and connections in the SQLite file. */
export function sqliteOAuthRepo(db: DatabaseSync): OAuthRepo {
  const changed = (r: { changes: number | bigint }) => Number(r.changes) > 0;
  return {
    async putClient(c) {
      db.prepare(
        `INSERT INTO oauth_clients (id, name, redirect_uris, auth, secret_hash, source, created_at, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, redirect_uris = excluded.redirect_uris,
           auth = excluded.auth, secret_hash = excluded.secret_hash, source = excluded.source,
           fetched_at = excluded.fetched_at`,
      ).run(
        c.id,
        c.name,
        JSON.stringify(c.redirectUris),
        c.auth,
        c.secretHash,
        c.source,
        c.createdAt,
        c.fetchedAt,
      );
    },
    async getClient(id) {
      return client(db.prepare("SELECT * FROM oauth_clients WHERE id = ?").get(id));
    },
    async listClients(source) {
      const rows =
        source === undefined
          ? db.prepare("SELECT * FROM oauth_clients ORDER BY created_at").all()
          : db
              .prepare("SELECT * FROM oauth_clients WHERE source = ? ORDER BY created_at")
              .all(source);
      return rows.map((r) => client(r)!);
    },
    async deleteClient(id) {
      return changed(db.prepare("DELETE FROM oauth_clients WHERE id = ?").run(id));
    },
    async pruneClients(keep) {
      const own = Number(
        db.prepare("SELECT count(*) AS n FROM oauth_clients WHERE source != 'fixed'").get()!.n,
      );
      if (own <= keep) return 0;
      return Number(
        db
          .prepare(
            `DELETE FROM oauth_clients WHERE id IN (
               SELECT id FROM oauth_clients c WHERE source != 'fixed'
                 AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)
               ORDER BY created_at LIMIT ?)`,
          )
          .run(own - keep).changes,
      );
    },
    async createGrant(g) {
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("DELETE FROM oauth_grants WHERE client_id = ? AND account_id = ?").run(
          g.clientId,
          g.accountId,
        );
        db.prepare(
          `INSERT INTO oauth_grants (id, client_id, account_id, scopes, resource, created_at, last_used_at,
             access_hash, access_until, refresh_hash, refresh_until, previous_refresh_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          g.id,
          g.clientId,
          g.accountId,
          JSON.stringify(g.scopes),
          g.resource,
          g.createdAt,
          g.lastUsedAt,
          g.accessHash,
          g.accessUntil,
          g.refreshHash,
          g.refreshUntil,
          g.previousRefreshHash,
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async getGrant(id) {
      return grant(db.prepare("SELECT * FROM oauth_grants WHERE id = ?").get(id));
    },
    async findGrantByAccess(hash) {
      return grant(db.prepare("SELECT * FROM oauth_grants WHERE access_hash = ?").get(hash));
    },
    async findGrantByRefresh(hash) {
      const current = grant(
        db.prepare("SELECT * FROM oauth_grants WHERE refresh_hash = ?").get(hash),
      );
      if (current) return { grant: current, previous: false };
      const before = grant(
        db.prepare("SELECT * FROM oauth_grants WHERE previous_refresh_hash = ?").get(hash),
      );
      return before ? { grant: before, previous: true } : null;
    },
    async rotate(id, expected, next) {
      return changed(
        db
          .prepare(
            `UPDATE oauth_grants SET access_hash = ?, access_until = ?, refresh_hash = ?, refresh_until = ?,
               previous_refresh_hash = refresh_hash WHERE id = ? AND refresh_hash = ?`,
          )
          .run(
            next.accessHash,
            next.accessUntil,
            next.refreshHash,
            next.refreshUntil,
            id,
            expected,
          ),
      );
    },
    async touch(id, at) {
      db.prepare("UPDATE oauth_grants SET last_used_at = ? WHERE id = ?").run(at, id);
    },
    async deleteGrant(id) {
      return changed(db.prepare("DELETE FROM oauth_grants WHERE id = ?").run(id));
    },
    async deleteGrantsOfAccount(accountId) {
      return Number(
        db.prepare("DELETE FROM oauth_grants WHERE account_id = ?").run(accountId).changes,
      );
    },
    async listGrants(accountId) {
      const rows =
        accountId === undefined
          ? db.prepare("SELECT * FROM oauth_grants ORDER BY created_at DESC").all()
          : db
              .prepare("SELECT * FROM oauth_grants WHERE account_id = ? ORDER BY created_at DESC")
              .all(accountId);
      return rows.map((r) => grant(r)!);
    },
    async deleteExpired(now) {
      return Number(
        db.prepare("DELETE FROM oauth_grants WHERE refresh_until <= ?").run(now).changes,
      );
    },
  };
}
