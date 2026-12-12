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
  /** Milliseconds since 1970. */
  createdAt: number;
  updatedAt: number;
}

export type NewAccount = Omit<Account, "createdAt" | "updatedAt">;
export type AccountPatch = Partial<Pick<Account, "email" | "name" | "role" | "locked" | "locale">>;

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

export interface Store {
  readonly accounts: AccountRepo;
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
