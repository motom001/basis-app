import {
  type Account,
  type AccountPatch,
  type AccountRepo,
  type NewAccount,
  type Store,
  StoreConflict,
  normalizeEmail,
} from "./types.js";

/** A store in memory, for tests and trials. Everything is gone when the process ends. */
export function memoryStore(): Store {
  const accounts = new Map<string, Account>();
  const copy = (a: Account | undefined) => (a ? { ...a } : null);
  const emailTaken = (email: string, except?: string) =>
    [...accounts.values()].some((a) => a.email === email && a.id !== except);

  const repo: AccountRepo = {
    async create(input: NewAccount, now: number) {
      const account: Account = {
        ...input,
        email: normalizeEmail(input.email),
        createdAt: now,
        updatedAt: now,
      };
      if (accounts.has(account.id)) throw new StoreConflict("id");
      if (emailTaken(account.email)) throw new StoreConflict("email");
      accounts.set(account.id, account);
      return { ...account };
    },
    async get(id) {
      return copy(accounts.get(id));
    },
    async findByEmail(email) {
      const wanted = normalizeEmail(email);
      return copy([...accounts.values()].find((a) => a.email === wanted));
    },
    async list() {
      return [...accounts.values()]
        .map((a) => ({ ...a }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
    },
    async update(id, patch: AccountPatch, now) {
      const current = accounts.get(id);
      if (!current) return null;
      const next: Account = { ...current, ...definedOnly(patch), updatedAt: now };
      next.email = normalizeEmail(next.email);
      if (emailTaken(next.email, id)) throw new StoreConflict("email");
      accounts.set(id, next);
      return { ...next };
    },
    async delete(id) {
      return accounts.delete(id);
    },
  };

  return {
    accounts: repo,
    async close() {},
  };
}

function definedOnly<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}
