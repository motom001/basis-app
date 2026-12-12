// From Ablago (motom001/dms), server/src/geheimnisse/geheimnisse.ts (kinds "zweifaktor" and "mail").
import { MAIL_SETTINGS_KEYS } from "../mail/mail.js";
import type { Store } from "../store/types.js";
import type { Encryption } from "./encryption.js";
import type { SecretKind, StoredSecret } from "./kinds.js";
import type { Label, Settings } from "./ports.js";
import { texts } from "./texts.js";

/** The purpose `SecondFactor` seals TOTP secrets with (`signin/second-factor.ts`). */
export const SECOND_FACTOR_PURPOSE = "totp";
/** The purpose the mail password is sealed with (`mailSecrets`). */
export const MAIL_PASSWORD_PURPOSE = "mail.password";

const label = (key: keyof typeof texts.en): Label => ({ en: texts.en[key], de: texts.de[key] });

/**
 * The secrets of the second factor (TOTP), active ones and drafts, through the existing `TotpRepo` API: listed
 * per account; at a key change the active secret is put back through `putDraft` + `confirmDraft` (which keeps the
 * last used step and the time it was confirmed) and a draft still under way through `putDraft`.
 */
export function secondFactorKind(store: Pick<Store, "accounts" | "totp">): SecretKind {
  return {
    id: "second-factor",
    label: label("kindSecondFactor"),
    where: label("kindSecondFactorWhere"),
    purpose: SECOND_FACTOR_PURPOSE,
    async list() {
      const out: StoredSecret[] = [];
      for (const account of await store.accounts.list()) {
        const r = await store.totp.get(account.id);
        if (!r) continue;
        if (r.sealedSecret)
          out.push({ ref: `${account.id}:active`, value: r.sealedSecret, title: account.name });
        if (r.draftSecret)
          out.push({ ref: `${account.id}:draft`, value: r.draftSecret, title: account.name });
      }
      return out;
    },
    async replace(values) {
      const byAccount = new Map<string, { active?: string; draft?: string }>();
      for (const v of values) {
        const [id = "", which] = v.ref.split(":");
        const entry = byAccount.get(id) ?? {};
        if (which === "active") entry.active = v.value;
        else entry.draft = v.value;
        byAccount.set(id, entry);
      }
      for (const [id, change] of byAccount) {
        const r = await store.totp.get(id);
        if (!r) continue;
        const draftUntil = r.draftExpiresAt ?? 0;
        if (change.active && r.sealedSecret && r.confirmedAt !== null) {
          await store.totp.putDraft(id, change.active, draftUntil);
          await store.totp.confirmDraft(id, change.active, r.lastStep ?? 0, r.confirmedAt);
        }
        const draft = change.draft ?? (change.active ? r.draftSecret : null);
        if (draft) await store.totp.putDraft(id, draft, draftUntil);
      }
    },
  };
}

/**
 * One secret field of a JSON setting, such as the password in `mail.sending` – for the app's or a package's
 * settings (package settings with secret fields register one kind per field). `afterChange` lets the owner read
 * the setting again (for example `mail.reload()`).
 */
export function settingsFieldKind(options: {
  id: string;
  label: Label;
  where?: Label;
  purpose: string;
  settings: Settings;
  key: string;
  field: string;
  afterChange?: () => Promise<void>;
}): SecretKind {
  const { settings, key, field } = options;
  return {
    id: options.id,
    label: options.label,
    ...(options.where ? { where: options.where } : {}),
    purpose: options.purpose,
    async list() {
      const value = await settings.get<Record<string, unknown>>(key);
      const secret = value?.[field];
      return typeof secret === "string" && secret ? [{ ref: key, value: secret }] : [];
    },
    async replace(values) {
      const value = await settings.get<Record<string, unknown>>(key);
      const update = values[0];
      if (!value || !update || value[field] !== update.before) return;
      await settings.set(key, { ...value, [field]: update.value });
    },
    ...(options.afterChange ? { afterChange: options.afterChange } : {}),
  };
}

/** The mail password in `mail.sending` as a kind; pass `() => mail.reload()` so the mail part reads it again. */
export function mailPasswordKind(
  settings: Settings,
  afterChange?: () => Promise<void>,
): SecretKind {
  return settingsFieldKind({
    id: "mail.password",
    label: label("kindMail"),
    where: label("kindMailWhere"),
    purpose: MAIL_PASSWORD_PURPOSE,
    settings,
    key: MAIL_SETTINGS_KEYS.sending,
    field: "password",
    ...(afterChange ? { afterChange } : {}),
  });
}

/** The `secrets` port of the mail part (`Mail`), from the server key. */
export function mailSecrets(encryption: Encryption): {
  seal(plain: string): string;
  unseal(sealed: string): string;
} {
  return encryption.secrets(MAIL_PASSWORD_PURPOSE);
}
