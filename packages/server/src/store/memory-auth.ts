import type {
  PendingRepo,
  PendingSignIn,
  RecoveryRepo,
  SettingsRepo,
  TotpRecord,
  TotpRepo,
} from "./types.js";

/** Second factor, pending sign-ins and settings in memory; `forget` drops an account's rows (cascade). */
export function memoryAuthRepos(exists: (accountId: string) => boolean) {
  const totp = new Map<string, TotpRecord>();
  const recovery = new Map<string, Set<string>>();
  const pending = new Map<string, PendingSignIn>();
  const settings = new Map<string, string>();
  const need = (id: string) => {
    if (!exists(id)) throw new Error("No such account");
  };

  const totpRepo: TotpRepo = {
    async get(id) {
      const r = totp.get(id);
      return r ? { ...r } : null;
    },
    async putDraft(id, draft, expiresAt) {
      need(id);
      const r = totp.get(id) ?? {
        sealedSecret: null,
        confirmedAt: null,
        lastStep: null,
        draftSecret: null,
        draftExpiresAt: null,
      };
      totp.set(id, { ...r, draftSecret: draft, draftExpiresAt: expiresAt });
    },
    async confirmDraft(id, draft, step, now) {
      const r = totp.get(id);
      if (!r || r.draftSecret !== draft) return false;
      totp.set(id, {
        sealedSecret: draft,
        confirmedAt: now,
        lastStep: step,
        draftSecret: null,
        draftExpiresAt: null,
      });
      return true;
    },
    async useStep(id, expected, step) {
      const r = totp.get(id);
      if (!r || r.lastStep !== expected) return false;
      r.lastStep = step;
      return true;
    },
    async remove(id) {
      totp.delete(id);
    },
  };
  const recoveryRepo: RecoveryRepo = {
    async replace(id, hashes) {
      need(id);
      recovery.set(id, new Set(hashes));
    },
    async use(id, hash) {
      return recovery.get(id)?.delete(hash) ?? false;
    },
    async count(id) {
      return recovery.get(id)?.size ?? 0;
    },
    async removeAll(id) {
      recovery.delete(id);
    },
  };
  const pendingRepo: PendingRepo = {
    async create(p) {
      need(p.accountId);
      pending.set(p.tokenHash, { ...p });
    },
    async find(hash) {
      const p = pending.get(hash);
      return p ? { ...p } : null;
    },
    async fail(hash) {
      const p = pending.get(hash);
      if (!p) return 0;
      p.failures += 1;
      return p.failures;
    },
    async delete(hash) {
      return pending.delete(hash);
    },
    async deleteExpired(now) {
      let n = 0;
      for (const [k, p] of pending) if (p.expiresAt <= now) n += Number(pending.delete(k));
      return n;
    },
  };
  const settingsRepo: SettingsRepo = {
    async get<T>(key: string) {
      const v = settings.get(key);
      return v === undefined ? null : (JSON.parse(v) as T);
    },
    async set(key, value) {
      if (value === undefined || value === null) settings.delete(key);
      else settings.set(key, JSON.stringify(value));
    },
  };
  const forget = (id: string) => {
    totp.delete(id);
    recovery.delete(id);
    for (const [k, p] of pending) if (p.accountId === id) pending.delete(k);
  };
  return {
    totp: totpRepo,
    recovery: recoveryRepo,
    pending: pendingRepo,
    settings: settingsRepo,
    forget,
  };
}
