import { type PasskeyRepo, type StoredPasskey, StoreConflict } from "./types.js";

/** Passkeys (#44) in memory; `forget` drops an account's passkeys (cascade). */
export function memoryPasskeyRepo(exists: (accountId: string) => boolean) {
  const keys = new Map<string, StoredPasskey>();
  const copy = (p: StoredPasskey | undefined) =>
    p ? { ...p, transports: [...p.transports] } : null;
  const ofAccount = (accountId: string) =>
    [...keys.values()]
      .filter((p) => p.accountId === accountId)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const repo: PasskeyRepo = {
    async add(passkey, max) {
      if (!exists(passkey.accountId)) throw new Error("No such account");
      if ([...keys.values()].some((p) => p.credentialId === passkey.credentialId))
        throw new StoreConflict("credential");
      if (ofAccount(passkey.accountId).length >= max) return false;
      keys.set(passkey.id, copy(passkey)!);
      return true;
    },
    async listByAccount(accountId) {
      return ofAccount(accountId).map((p) => copy(p)!);
    },
    async findByCredential(credentialId) {
      return copy([...keys.values()].find((p) => p.credentialId === credentialId));
    },
    async rename(accountId, id, name) {
      const p = keys.get(id);
      if (!p || p.accountId !== accountId) return false;
      p.name = name;
      return true;
    },
    async use(id, expected, counter, at) {
      const p = keys.get(id);
      if (!p || p.counter !== expected) return false;
      p.counter = counter;
      p.lastUsedAt = at;
      return true;
    },
    async remove(accountId, id) {
      const p = keys.get(id);
      if (!p || p.accountId !== accountId) return false;
      return keys.delete(id);
    },
    async removeAll(accountId) {
      let n = 0;
      for (const p of ofAccount(accountId)) n += Number(keys.delete(p.id));
      return n;
    },
  };
  const forget = (accountId: string) => {
    for (const p of ofAccount(accountId)) keys.delete(p.id);
  };
  return { repo, forget };
}
