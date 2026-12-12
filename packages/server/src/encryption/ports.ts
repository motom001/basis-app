// From Ablago (motom001/dms), server/src/geheimnisse/tresor.ts (the ports it took from Ablago's core).

/** Settings of the app, keyed by name. Same shape as `SettingsRepo` of the `Store`. Keys here start with `encryption.`. */
export interface Settings {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests and trials. Values are copied in and out; null or undefined removes. */
export function memorySettings(initial: Record<string, unknown> = {}): Settings {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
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

/** Milliseconds since 1970. */
export type Clock = () => number;

/** Log of events. Never a key, a code, a password or contents of user data. */
export interface EventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/** Text in English and German, for kinds that the app or a package registers. */
export interface Label {
  en: string;
  de: string;
}

/** The settings keys of this module. */
export const ENCRYPTION_KEYS = {
  /** `{ fingerprint, createdAt }` of the key the stored values are sealed with. */
  key: "encryption.key",
  /** The check word, sealed: shows after a restore whether the right key is in place. */
  checkWord: "encryption.checkWord",
  /** `{ fingerprint, startedAt }` while a key change runs (or was interrupted). */
  change: "encryption.change",
  /** The last emergency sheet: when, by whom, for which key, and the hash of its emergency code. */
  sheet: "encryption.sheet",
  /** `{ internet, by, at }`: may the emergency code be used from the internet? */
  emergency: "encryption.emergency",
  /** Uses of the emergency code, newest last, at most 20. */
  emergencyUsed: "encryption.emergencyUsed",
} as const;
