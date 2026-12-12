// From Ablago (motom001/dms), server/src/konten/konto-repo-speicher.ts (service accounts of packages).
import { type ServiceAccount, type ServiceAccountRepo, StoreConflict } from "../store/types.js";

/** Packages first, then by name, then by id: the order of every list of service accounts. */
export function compareServiceAccounts(a: ServiceAccount, b: ServiceAccount): number {
  if (a.owner !== b.owner) return a.owner === "package" ? -1 : 1;
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

const copy = (a: ServiceAccount | undefined) => (a ? { ...a, rights: [...a.rights] } : null);

/** Service accounts in memory, for tests and trials. */
export function memoryServiceAccountRepo(): ServiceAccountRepo {
  const accounts = new Map<string, ServiceAccount>();
  return {
    async create(input, now) {
      if (accounts.has(input.id)) throw new StoreConflict("id");
      if (
        [...accounts.values()].some((a) => a.owner === input.owner && a.ownerId === input.ownerId)
      )
        throw new StoreConflict("owner");
      const account: ServiceAccount = {
        ...input,
        rights: [...input.rights],
        paused: false,
        pausedAt: null,
        pausedBy: null,
        createdAt: now,
        updatedAt: now,
        lastActiveAt: null,
      };
      accounts.set(account.id, account);
      return copy(account)!;
    },
    async get(id) {
      return copy(accounts.get(id));
    },
    async list() {
      return [...accounts.values()].map((a) => copy(a)!).sort(compareServiceAccounts);
    },
    async update(id, patch, now) {
      const current = accounts.get(id);
      if (!current) return null;
      const defined = Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined),
      ) as typeof patch;
      const next: ServiceAccount = {
        ...current,
        ...defined,
        rights: [...(defined.rights ?? current.rights)],
        updatedAt: now,
      };
      accounts.set(id, next);
      return copy(next);
    },
    async touch(id, at) {
      const found = accounts.get(id);
      if (found) found.lastActiveAt = at;
    },
    async delete(id) {
      return accounts.delete(id);
    },
  };
}
