import { GENESIS, entryHash } from "../log/chain.js";
import { type Clock, systemClock } from "../clock.js";
import { memoryApiKeyRepo } from "./api-keys-memory.js";
import { memoryAuthRepos } from "./memory-auth.js";
import { memoryOAuthRepo } from "./oauth-memory.js";
import { memoryPasskeyRepo } from "./passkeys-memory.js";
import { memoryShortState } from "./short-memory.js";
import { memoryServiceAccountRepo } from "../service-accounts/memory.js";
import {
  type Account,
  type ImportRepo,
  type AccountPatch,
  type AccountRepo,
  type LogEntry,
  type LogRepo,
  type NewAccount,
  type PasswordRepo,
  type Session,
  type SessionRepo,
  type Store,
  type StoredPassword,
  StoreConflict,
  normalizeEmail,
} from "./types.js";

/**
 * A store in memory, for tests and trials. Everything is gone when the process ends. `clock` decides when
 * short-lived entries expire (tests move it forward).
 */
export function memoryStore(options: { clock?: Clock } = {}): Store {
  const clock = options.clock ?? systemClock;
  const accounts = new Map<string, Account>();
  const copy = (a: Account | undefined) => (a ? { ...a } : null);
  const emailTaken = (email: string, except?: string) =>
    [...accounts.values()].some((a) => a.email === email && a.id !== except);

  const repo: AccountRepo = {
    async create(input: NewAccount, now: number) {
      const account: Account = {
        ...input,
        email: normalizeEmail(input.email),
        lastSignInAt: null,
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
      // Like ON DELETE CASCADE in SQLite.
      passwords.delete(id);
      auth.forget(id);
      oauth.forget(id);
      apiKeys.forget(id);
      passkeys.forget(id);
      for (const x of [...sessions.values()]) if (x.accountId === id) sessions.delete(x.id);
      return accounts.delete(id);
    },
  };

  const entries: LogEntry[] = [];
  let lastSeq = 0;
  let lastHash = GENESIS;
  const log: LogRepo = {
    async append(input) {
      const seq = lastSeq + 1;
      const entry: LogEntry = {
        ...structuredClone(input),
        seq,
        prevHash: lastHash,
        hash: entryHash(lastHash, seq, input),
      };
      entries.push(entry);
      lastSeq = seq;
      lastHash = entry.hash;
      return structuredClone(entry);
    },
    async query(q) {
      return entries
        .filter(
          (e) =>
            (q.actor === undefined || e.actor === q.actor) &&
            (q.target === undefined || e.target === q.target) &&
            (q.action === undefined || e.action.startsWith(q.action)) &&
            (q.before === undefined || e.seq < q.before) &&
            (q.via === undefined || e.via === q.via) &&
            (q.viaId === undefined || e.viaId === q.viaId),
        )
        .reverse()
        .slice(0, q.limit ?? 100)
        .map((e) => structuredClone(e));
    },
    async range(from, limit) {
      return entries
        .filter((e) => e.seq >= from)
        .slice(0, limit)
        .map((e) => structuredClone(e));
    },
    async trimBefore(at) {
      // The newest entry always stays, so that the chain goes on from it.
      const keep = entries.filter((e, i) => e.at >= at || i === entries.length - 1);
      const removed = entries.length - keep.length;
      entries.splice(0, entries.length, ...keep);
      return removed;
    },
  };

  const passwords = new Map<string, StoredPassword>();
  const sessions = new Map<string, Session>();
  const passwordRepo: PasswordRepo = {
    async get(id) {
      const p = passwords.get(id);
      return p ? { ...p } : null;
    },
    async set(id, hash, now) {
      if (!accounts.has(id)) throw new Error("No such account");
      passwords.set(id, { hash, updatedAt: now });
    },
    async remove(id) {
      passwords.delete(id);
    },
  };
  const sessionRepo: SessionRepo = {
    async create(session) {
      if (!accounts.has(session.accountId)) throw new Error("No such account");
      sessions.set(session.id, { ...session });
    },
    async get(id) {
      const found = sessions.get(id);
      return found ? { ...found } : null;
    },
    async findByTokenHash(tokenHash) {
      const found = [...sessions.values()].find((x) => x.tokenHash === tokenHash);
      return found ? { ...found } : null;
    },
    async listByAccount(accountId) {
      return [...sessions.values()]
        .filter((x) => x.accountId === accountId)
        .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
        .map((x) => ({ ...x }));
    },
    async touch(id, lastUsedAt, freshUntil) {
      const found = sessions.get(id);
      if (!found) return;
      found.lastUsedAt = lastUsedAt;
      if (freshUntil !== undefined) found.freshUntil = freshUntil;
    },
    async delete(id) {
      return sessions.delete(id);
    },
    async deleteByAccount(accountId, exceptId) {
      let n = 0;
      for (const x of [...sessions.values()]) {
        if (x.accountId === accountId && x.id !== exceptId) n += Number(sessions.delete(x.id));
      }
      return n;
    },
    async deleteStale(now, idleBefore) {
      let n = 0;
      for (const x of [...sessions.values()]) {
        if (x.expiresAt <= now || x.lastUsedAt < idleBefore) n += Number(sessions.delete(x.id));
      }
      return n;
    },
  };

  const auth = memoryAuthRepos((id) => accounts.has(id));
  const oauth = memoryOAuthRepo((id) => accounts.has(id));
  const apiKeys = memoryApiKeyRepo((id) => accounts.has(id));
  const passkeys = memoryPasskeyRepo((id) => accounts.has(id));

  // Memory: the batch was checked before, so nothing fails half-way; the check for accounts and the writes
  // run without waiting in between.
  const imports: ImportRepo = {
    async importAll(batch) {
      if (accounts.size > 0) throw new StoreConflict("accounts");
      const emails = new Set(batch.accounts.map((a) => normalizeEmail(a.email)));
      if (emails.size !== batch.accounts.length) throw new StoreConflict("email");
      for (const a of batch.accounts) accounts.set(a.id, { ...a, email: normalizeEmail(a.email) });
      for (const p of batch.passwords)
        passwords.set(p.accountId, { hash: p.hash, updatedAt: p.updatedAt });
      const writes: Promise<unknown>[] = [];
      for (const t of batch.totp) {
        writes.push(auth.totp.putDraft(t.accountId, t.sealedSecret, 0));
        writes.push(
          auth.totp.confirmDraft(t.accountId, t.sealedSecret, t.lastStep ?? -1, t.confirmedAt),
        );
      }
      for (const r of batch.recovery)
        writes.push(auth.recovery.replace(r.accountId, r.codeHashes, r.createdAt));
      for (const p of batch.passkeys) writes.push(passkeys.repo.add(p, Infinity));
      for (const k of batch.apiKeys) writes.push(apiKeys.repo.create(k.key, k.hash, Infinity));
      for (const s of batch.settings) writes.push(auth.settings.set(s.key, s.value));
      await Promise.all(writes);
    },
  };

  return {
    imports,
    accounts: repo,
    oauth: oauth.repo,
    short: memoryShortState(clock),
    totp: auth.totp,
    recovery: auth.recovery,
    pending: auth.pending,
    settings: auth.settings,
    log,
    passwords: passwordRepo,
    sessions: sessionRepo,
    passkeys: passkeys.repo,
    serviceAccounts: memoryServiceAccountRepo(),
    async close() {},
    apiKeys: apiKeys.repo,
  };
}

function definedOnly<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
}
