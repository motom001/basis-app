/**
 * Everything @basis-app/server keeps goes through a `Store` (ADR 0001, decision 2). Each area has its own
 * repository; areas are added issue by issue. Methods are async so that a store on a network database
 * (PostgreSQL for Ablago) fits the same interface. Operations that must be atomic are single methods of a
 * repository, never a transaction spanning calls.
 */

/** Built-in roles. An app may define more; the package treats every other role like `person`. */
export type Role = "admin" | "person" | (string & {});

export interface Account {
  /** Stable random id; never reused, never derived from the e-mail address (single sign-on later). */
  id: string;
  /** Lower case, trimmed; unique. */
  email: string;
  name: string;
  role: Role;
  /** A locked account cannot sign in; its sessions and connections end when it is locked. */
  locked: boolean;
  /** Preferred language of the pages, for example `de` or `en`; null follows the browser. */
  locale: string | null;
  /** Last successful sign-in; null if the account was never used (then it may still be deleted). */
  lastSignInAt: number | null;
  /** Milliseconds since 1970. */
  createdAt: number;
  updatedAt: number;
}

export type NewAccount = Omit<Account, "createdAt" | "updatedAt" | "lastSignInAt">;
export type AccountPatch = Partial<
  Pick<Account, "email" | "name" | "role" | "locked" | "locale" | "lastSignInAt">
>;

export interface AccountRepo {
  /** Throws `StoreConflict` when the e-mail address is taken. */
  create(account: NewAccount, now: number): Promise<Account>;
  get(id: string): Promise<Account | null>;
  findByEmail(email: string): Promise<Account | null>;
  /** All accounts, ordered by name, then e-mail. */
  list(): Promise<Account[]>;
  /** Null when the account does not exist. Throws `StoreConflict` when the new e-mail address is taken. */
  update(id: string, patch: AccountPatch, now: number): Promise<Account | null>;
  /** False when the account did not exist. */
  delete(id: string): Promise<boolean>;
}

/** How an action reached the server. */
export type Via = "session" | "connection" | "api" | "system" | "rescue";

/** Outcome of a logged action. `previewed` and `confirmed` belong to the confirmation flow. */
export type LogResult = "ok" | "refused" | "previewed" | "confirmed" | "failed";

/** What a caller hands to the log. Details must never hold secrets (passwords, tokens, codes). */
export interface LogInput {
  at: number;
  /** Account that acted; null for the system itself or an unknown person (failed sign-in). */
  actor: string | null;
  via: Via;
  /** Session, connection or API key id, when there is one. */
  viaId: string | null;
  /** Dotted name, for example `account.lock`, `signin.password` or `tool.call`. */
  action: string;
  /** What the action was about: an account id, a tool name … */
  target: string | null;
  result: LogResult;
  details: Record<string, unknown>;
}

export interface LogEntry extends LogInput {
  seq: number;
  prevHash: string;
  hash: string;
}

export interface LogQuery {
  actor?: string;
  /** Entries about this target (for example an account id). */
  target?: string;
  /** Prefix of the action, for example `signin.`. */
  action?: string;
  /** Only entries with `seq` below this (paging backwards). */
  before?: number;
  /** At most this many, newest first. Default 100. */
  limit?: number;
}

/** The log can only grow through this interface; there is no update and no delete of single entries. */
export interface LogRepo {
  /** Appends atomically, chained to the entry before (`log/chain.ts`). */
  append(entry: LogInput): Promise<LogEntry>;
  /** Newest first. */
  query(q: LogQuery): Promise<LogEntry[]>;
  /** Entries with `seq` from `from` on, oldest first, for checking the chain. */
  range(from: number, limit: number): Promise<LogEntry[]>;
  /** Removes entries older than `at` (retention); returns how many. */
  trimBefore(at: number): Promise<number>;
}

export interface StoredPassword {
  /** Argon2id in PHC format (`signin/password-hash.ts`). */
  hash: string;
  updatedAt: number;
}

export interface PasswordRepo {
  get(accountId: string): Promise<StoredPassword | null>;
  set(accountId: string, hash: string, now: number): Promise<void>;
  remove(accountId: string): Promise<void>;
}

export interface Session {
  id: string;
  /** SHA-256 of the cookie value; the value itself is never stored. */
  tokenHash: string;
  accountId: string;
  createdAt: number;
  lastUsedAt: number;
  /** Absolute end, whatever the activity. */
  expiresAt: number;
  /** Browser as it named itself, shortened. */
  userAgent: string;
  /** Address shortened for display (IPv4 /24, IPv6 /48). */
  address: string;
  /** Until when a sensitive action needs no new password (#42); null when not fresh. */
  freshUntil: number | null;
}

export interface SessionRepo {
  create(session: Session): Promise<void>;
  get(id: string): Promise<Session | null>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  listByAccount(accountId: string): Promise<Session[]>;
  /** Changes `lastUsedAt` and, when given, `freshUntil`. */
  touch(id: string, lastUsedAt: number, freshUntil?: number | null): Promise<void>;
  delete(id: string): Promise<boolean>;
  /** Ends all sessions of an account except `exceptId`; returns how many. */
  deleteByAccount(accountId: string, exceptId?: string): Promise<number>;
  /** Removes sessions past their end or idle since before `idleBefore`. */
  deleteStale(now: number, idleBefore: number): Promise<number>;
}

export interface TotpRecord {
  /** The active secret, sealed with the server key (`seal.ts`); null while only a setup is under way. */
  sealedSecret: string | null;
  /** When the active secret was confirmed. */
  confirmedAt: number | null;
  /** The last time step used, so that each code counts only once. */
  lastStep: number | null;
  /** A new secret during setup or replacement; the active one keeps working until this is confirmed. */
  draftSecret: string | null;
  draftExpiresAt: number | null;
}

export interface TotpRepo {
  get(accountId: string): Promise<TotpRecord | null>;
  /** Starts a setup: keeps the active secret, replaces any earlier draft. */
  putDraft(accountId: string, sealedDraft: string, expiresAt: number): Promise<void>;
  /**
   * Atomically makes the draft the active secret, if it is still `sealedDraft` (two confirmations at once
   * succeed only once).
   */
  confirmDraft(accountId: string, sealedDraft: string, step: number, now: number): Promise<boolean>;
  /** Atomically moves `lastStep` from `expected` to `step`; false when another request used a code in between. */
  useStep(accountId: string, expected: number | null, step: number): Promise<boolean>;
  remove(accountId: string): Promise<void>;
}

export interface RecoveryRepo {
  /** Replaces all recovery codes of an account with these hashes. */
  replace(accountId: string, codeHashes: string[], now: number): Promise<void>;
  /** Uses a code once: true when it existed and is now gone. */
  use(accountId: string, codeHash: string): Promise<boolean>;
  count(accountId: string): Promise<number>;
  removeAll(accountId: string): Promise<void>;
}

/** A sign-in that passed the password and waits for the second factor. */
export interface PendingSignIn {
  tokenHash: string;
  accountId: string;
  expiresAt: number;
  /** Wrong codes so far; the sign-in is dropped after a few. */
  failures: number;
}

export interface PendingRepo {
  create(pending: PendingSignIn): Promise<void>;
  find(tokenHash: string): Promise<PendingSignIn | null>;
  /** Counts a wrong code; returns the new count. */
  fail(tokenHash: string): Promise<number>;
  delete(tokenHash: string): Promise<boolean>;
  deleteExpired(now: number): Promise<number>;
}

/** Small settings of the package (for example which roles must use a second factor), as JSON values. */
export interface SettingsRepo {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** One entry of the short-lived state. */
export interface ShortEntry {
  key: string;
  count: number;
  value: unknown;
  /** End in milliseconds; null = no end. */
  until: number | null;
}

/**
 * Short-lived state shared by every process on the same store: counters with a window, "only once" claims and
 * entries that expire (taken over from Ablago's `Kurzzustand`). Every method is atomic; expired entries count
 * as absent. Sign-in protection, one-time links and daily notices build on it.
 */
export interface ShortState {
  /**
   * Adds `by` (default 1) and returns the new count. A missing or expired entry starts a new window of
   * `windowMs` (null = no end). `sliding`: every call moves the end to now + `windowMs`; otherwise the end of
   * the running window stays (fixed window).
   */
  count(
    kind: string,
    key: string,
    windowMs: number | null,
    options?: { sliding?: boolean; by?: number },
  ): Promise<{ count: number; until: number | null }>;
  /** Changes the count of a valid entry (window and value stay, never below 0); null when there is none. */
  add(kind: string, key: string, by?: number): Promise<number | null>;
  get(kind: string, key: string): Promise<ShortEntry | null>;
  /** Valid entries of a kind, optionally only keys with this prefix, sorted by key. */
  list(kind: string, prefix?: string, max?: number): Promise<ShortEntry[]>;
  set(
    kind: string,
    key: string,
    value: unknown,
    until: number | null,
    count?: number,
  ): Promise<void>;
  /** Creates the entry only if there is no valid one. True = created, so this caller may go on. */
  claim(kind: string, key: string, ttlMs: number | null, value?: unknown): Promise<boolean>;
  /** Redeems once: deletes a valid entry and returns it; null = unknown, expired or already taken. */
  take(kind: string, key: string): Promise<ShortEntry | null>;
  /** Deletes one key, all keys with a prefix, or without a key the whole kind. Returns how many. */
  delete(kind: string, key?: string, options?: { prefix?: boolean }): Promise<number>;
  /** Removes expired entries. */
  cleanUp(): Promise<number>;
}

export interface Store {
  readonly accounts: AccountRepo;
  readonly short: ShortState;
  readonly totp: TotpRepo;
  readonly recovery: RecoveryRepo;
  readonly pending: PendingRepo;
  readonly settings: SettingsRepo;
  readonly log: LogRepo;
  readonly passwords: PasswordRepo;
  readonly sessions: SessionRepo;
  close(): Promise<void>;
}

/** A unique value (such as an e-mail address) is already taken. */
export class StoreConflict extends Error {
  constructor(public readonly field: string) {
    super(`${field} is already taken`);
    this.name = "StoreConflict";
  }
}

/** Lower case and trimmed, the form in which e-mail addresses are stored and compared. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
