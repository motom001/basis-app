// From Ablago (motom001/dms), server/src/sicherung/sicherung-hilfen.ts (SicherungsQuellen) and grundlagen/fehler.ts.
/**
 * Ports of the backup module: everything it needs from the app comes through these small interfaces (ADR 0002,
 * section 3). Nothing here reaches into accounts, a database or a framework.
 */
import type { ListEntry, Metadata } from "./plan.js";
import { text, texts, type Locale, type TextKey, type TextValues } from "./texts.js";

/** Settings of the app; keys of this module start with `backup.`. Same shape as the store's `SettingsRepo`. */
export interface Settings {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests and for apps without a store yet. */
export function memorySettings(initial: Record<string, unknown> = {}): Settings {
  const values = new Map<string, unknown>(Object.entries(initial));
  return {
    async get<T>(key: string) {
      return values.has(key) ? (structuredClone(values.get(key)) as T) : null;
    },
    async set(key: string, value: unknown) {
      if (value === null || value === undefined) values.delete(key);
      else values.set(key, structuredClone(value));
    },
  };
}

/** Milliseconds since 1970. */
export type Clock = () => number;

/** The log of events: who did what, never titles or contents of user data. */
export interface EventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/** Who is asking; an admin has the role `"admin"`. */
export interface Actor {
  id: string;
  email: string;
  role: string;
}

/** A text in every language of the package, for e-mails to the admins. */
export type LocalizedText = Record<Locale, string>;

/** A notice to all admins (e-mail or similar), sent once per incident. */
export interface AdminNotice {
  kind: "backup-failed" | "backup-too-old" | "test-restore-failed";
  subject: LocalizedText;
  body: LocalizedText;
}

/** A text by key and values, translated where it is shown. */
export interface Message {
  key: TextKey;
  values?: TextValues;
}

/** Both languages of a message (for notices). */
export function localized(key: TextKey, values?: TextValues): LocalizedText {
  return { en: text("en", key, values), de: text("de", key, values) };
}

/**
 * A failure a person can act on: an HTTP status and a text key. `message` is the English text; the HTTP layer
 * answers in the language of the request.
 */
export class BackupError extends Error {
  constructor(
    readonly status: number,
    readonly key: TextKey,
    readonly values: TextValues = {},
    readonly extra: Record<string, unknown> = {},
  ) {
    super(text("en", key, values));
    this.name = "BackupError";
  }
  toMessage(): Message {
    return { key: this.key, values: this.values };
  }
}

/**
 * A message from any error: a `BackupError` keeps its key, and so does the error of a source from another package
 * that names a key of ours (`postgresSource`). Any other error becomes "error.other".
 */
export function messageOf(e: unknown): Message {
  if (e instanceof BackupError) return e.toMessage();
  const { key, values } = (e ?? {}) as { key?: unknown; values?: TextValues };
  if (typeof key === "string" && Object.hasOwn(texts.en, key))
    return { key: key as TextKey, values: values ?? {} };
  return { key: "error.other", values: { message: (e as Error)?.message ?? String(e) } };
}

/**
 * Extension point for an off-site copy (WebDAV target and others, later). The module tells it about every new
 * backup; retention asks it whether a copy is still on its way and whether "keep only the newest locally" is safe.
 */
export interface OffsiteHook {
  /** A backup is complete in the folder (archive and metadata). Errors here never fail the backup. */
  backupCreated(name: string, metadata: Metadata): Promise<void>;
  /** Is a copy of this backup still being made? Then retention keeps it (at most 2 days). */
  inTransit?(name: string): Promise<boolean>;
  /** Did the last copy succeed recently enough that only the newest backup may stay locally? */
  keepOnlyNewestPossible?(): Promise<boolean>;
  /** Backups are gone from the folder: removed by retention, or deleted by a person. Errors here are ignored. */
  backupsRemoved?(removed: ListEntry[], by: "retention" | "person"): Promise<void>;
}

/** A lock that is held until `release`. */
export interface HeldLock {
  release(): Promise<void>;
}

/** How the key is handled after a restore with another key (#202). */
export type RestoreKeyChoice = "adopt" | "reencrypt";

/** What the key step of a restore did, and whether every encrypted value is readable afterwards (#202). */
export interface RestoreKeyOutcome {
  /** `kept`: the backup had the current key; `adopted`: its key is now the server key; `reencrypted`: every value was sealed anew with the current key. */
  choice: "kept" | "adopted" | "reencrypted";
  /** Fingerprint of the server key after the restore. */
  fingerprint: string | null;
  /** Does the check word fit the key in place? null = no word. */
  checkWord: boolean | null;
  /** Values sealed anew (re-encrypt). */
  resealed: number;
  /** Where the previous key file was moved (adopt with a key in place), or null. */
  previousKeyFile: string | null;
  /** Every registered value is readable with the key in place. */
  readable: boolean;
  /** Per kind of encrypted value: counts in both languages, unreadable ones named. */
  kinds: Array<{
    id: string;
    label: LocalizedText;
    count: number;
    unreadable: number;
    unencrypted: number;
    failed: boolean;
  }>;
}

/**
 * The encryption part, as the restore needs it (#202): the `Encryption` class fits this port. The sealed check word
 * goes into the manifest of every backup, so a key typed in from the emergency sheet is checked against it before
 * anything is touched.
 */
export interface RestoreKeys {
  /** The check word as stored (sealed with the current key); null = none yet. */
  sealedCheckWord(): Promise<string | null>;
  /** Does this sealed check word open with `key` and name a known word? */
  checkWordFitsWith(key: Buffer, sealed: string): boolean;
  /** After the sources are in place: keep, adopt or re-encrypt, then report what is readable. */
  afterRestore(
    key: Buffer,
    choice: RestoreKeyChoice | "keep",
    actor: string | null,
  ): Promise<RestoreKeyOutcome>;
}
