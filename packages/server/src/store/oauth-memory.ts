import type { OAuthClient, OAuthGrant, OAuthRepo } from "./types.js";

/** OAuth apps and connections in memory; `forget` drops an account's grants (cascade). */
export function memoryOAuthRepo(exists: (accountId: string) => boolean) {
  const clients = new Map<string, OAuthClient>();
  const grants = new Map<string, OAuthGrant>();
  const copyClient = (c: OAuthClient | undefined) =>
    c ? { ...c, redirectUris: [...c.redirectUris] } : null;
  const copyGrant = (g: OAuthGrant | undefined) => (g ? { ...g, scopes: [...g.scopes] } : null);
  const find = (test: (g: OAuthGrant) => boolean) => [...grants.values()].find(test);

  const repo: OAuthRepo = {
    async putClient(client) {
      clients.set(client.id, { ...client, redirectUris: [...client.redirectUris] });
    },
    async getClient(id) {
      return copyClient(clients.get(id));
    },
    async listClients(source) {
      return [...clients.values()]
        .filter((c) => source === undefined || c.source === source)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((c) => copyClient(c)!);
    },
    async deleteClient(id) {
      for (const g of [...grants.values()]) if (g.clientId === id) grants.delete(g.id);
      return clients.delete(id);
    },
    async pruneClients(keep) {
      const own = [...clients.values()].filter((c) => c.source !== "fixed");
      if (own.length <= keep) return 0;
      const used = new Set([...grants.values()].map((g) => g.clientId));
      const unused = own.filter((c) => !used.has(c.id)).sort((a, b) => a.createdAt - b.createdAt);
      const drop = unused.slice(0, own.length - keep);
      for (const c of drop) clients.delete(c.id);
      return drop.length;
    },
    async createGrant(grant) {
      if (!exists(grant.accountId)) throw new Error("No such account");
      if (!clients.has(grant.clientId)) throw new Error("No such client");
      for (const g of [...grants.values()]) {
        if (g.clientId === grant.clientId && g.accountId === grant.accountId) grants.delete(g.id);
      }
      grants.set(grant.id, { ...grant, scopes: [...grant.scopes] });
    },
    async getGrant(id) {
      return copyGrant(grants.get(id));
    },
    async findGrantByAccess(hash) {
      return copyGrant(find((g) => g.accessHash === hash));
    },
    async findGrantByRefresh(hash) {
      const current = find((g) => g.refreshHash === hash);
      if (current) return { grant: copyGrant(current)!, previous: false };
      const before = find((g) => g.previousRefreshHash === hash);
      return before ? { grant: copyGrant(before)!, previous: true } : null;
    },
    async rotate(id, expected, next) {
      const g = grants.get(id);
      if (!g || g.refreshHash !== expected) return false;
      grants.set(id, { ...g, ...next, previousRefreshHash: expected });
      return true;
    },
    async touch(id, at) {
      const g = grants.get(id);
      if (g) g.lastUsedAt = at;
    },
    async deleteGrant(id) {
      return grants.delete(id);
    },
    async deleteGrantsOfAccount(accountId) {
      let n = 0;
      for (const g of [...grants.values()]) {
        if (g.accountId === accountId) n += Number(grants.delete(g.id));
      }
      return n;
    },
    async listGrants(accountId) {
      return [...grants.values()]
        .filter((g) => accountId === undefined || g.accountId === accountId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((g) => copyGrant(g)!);
    },
    async deleteExpired(now) {
      let n = 0;
      for (const g of [...grants.values()]) {
        if (g.refreshUntil <= now) n += Number(grants.delete(g.id));
      }
      return n;
    },
  };
  const forget = (accountId: string) => {
    for (const g of [...grants.values()]) if (g.accountId === accountId) grants.delete(g.id);
  };
  return { repo, forget };
}
