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

export interface Store {
  readonly accounts: AccountRepo;
  readonly log: LogRepo;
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
