import { type ServerKey, seal, unseal } from "../seal.js";

/** Settings of the app, keyed by name. Same shape as `SettingsRepo` of the `Store`. Keys here start with `sso.`. */
export interface SettingsPort {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests. Values are copied in and out; null or undefined removes. */
export function memorySettings(): SettingsPort {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.has(key) ? (structuredClone(map.get(key)) as T) : null;
    },
    async set(key, value) {
      if (value === null || value === undefined) map.delete(key);
      else map.set(key, structuredClone(value));
    },
  };
}

/** Log of events. Never a key, a token or contents of user data. */
export interface EventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/**
 * Encrypts the private signing key. `unseal` returns null or throws when the value cannot be opened (another
 * server key). `encryption.secrets(SIGNING_KEY_PURPOSE)` fits, and so does `serverKeySecrets`.
 */
export interface SecretsPort {
  seal(plain: string): string;
  unseal(sealed: string): string | null;
}

/** The purpose the private signing key is sealed with. */
export const SIGNING_KEY_PURPOSE = "sso.signing-key";

/** `SecretsPort` on the server key (`seal.ts`), AES-256-GCM bound to `purpose`. */
export function serverKeySecrets(key: ServerKey, purpose = SIGNING_KEY_PURPOSE): SecretsPort {
  return {
    seal: (plain) => seal(key, purpose, Buffer.from(plain, "utf8")),
    unseal: (sealed) => {
      try {
        return unseal(key, purpose, sealed).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}

/** The settings keys of this module. */
export const SSO_KEYS = {
  /** `{ current, previous }`: the signing keys, private part sealed. */
  keys: "sso.keys",
  /** Client ids of fixed apps an admin marked as "app of this home". */
  apps: "sso.apps",
} as const;
