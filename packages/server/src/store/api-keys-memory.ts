import type { ApiKey, ApiKeyRepo } from "./types.js";

/** API keys in memory (#45); `forget` drops an account's keys (cascade). */
export function memoryApiKeyRepo(exists: (accountId: string) => boolean) {
  const keys = new Map<string, { key: ApiKey; hash: string }>();
  const copy = (k: ApiKey | undefined) => (k ? { ...k, extras: [...k.extras] } : null);
  const all = () => [...keys.values()];

  const repo: ApiKeyRepo = {
    async create(key, hash, max) {
      if (!exists(key.accountId)) throw new Error("No such account");
      if (keys.has(key.id) || all().some((k) => k.hash === hash)) throw new Error("Key exists");
      if (all().filter((k) => k.key.accountId === key.accountId).length >= max) return false;
      keys.set(key.id, { key: { ...key, extras: [...(key.extras ?? [])] }, hash });
      return true;
    },
    async get(id) {
      return copy(keys.get(id)?.key);
    },
    async findByHash(hash) {
      return copy(all().find((k) => k.hash === hash)?.key);
    },
    async list(accountId) {
      return all()
        .map((k) => k.key)
        .filter((k) => accountId === undefined || k.accountId === accountId)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((k) => copy(k)!);
    },
    async update(id, patch) {
      const found = keys.get(id);
      if (!found) return null;
      if (patch.name !== undefined) found.key.name = patch.name;
      if (patch.expiresAt !== undefined) found.key.expiresAt = patch.expiresAt;
      return copy(found.key);
    },
    async touch(id, at) {
      const found = keys.get(id);
      if (found) found.key.lastUsedAt = at;
    },
    async delete(id) {
      return keys.delete(id);
    },
    async deleteByAccount(accountId) {
      let n = 0;
      for (const [id, k] of [...keys])
        if (k.key.accountId === accountId) n += Number(keys.delete(id));
      return n;
    },
  };
  const forget = (accountId: string) => {
    for (const [id, k] of [...keys]) if (k.key.accountId === accountId) keys.delete(id);
  };
  return { repo, forget };
}
