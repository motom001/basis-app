import type { RequestDetailsRepo } from "../log/requests.js";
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
export type Via = "session" | "connection" | "api" | "system" | "rescue" | "service";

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
  /** Only entries that came this way, for example `service` for everything service accounts did (#72). */
  via?: Via;
  /** Only entries with this `viaId`, for example the package id of a service account (#72). */
  viaId?: string;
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
  /** `undefined` or `null` removes the setting, so `get` gives `null` again. */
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

/** How an app came to be known: registered itself (RFC 7591), set up by an admin, or a metadata document. */
export type OAuthClientSource = "registered" | "fixed" | "metadata";
export type OAuthAuthMethod = "none" | "client_secret_post" | "client_secret_basic";

/** An app that may ask people for access (MCP connector, for example Claude). */
export interface OAuthClient {
  /** Random for registered and fixed apps; the https address of the document for metadata apps. */
  id: string;
  /** As the app named itself, cleaned; shown on the consent page. */
  name: string;
  redirectUris: string[];
  auth: OAuthAuthMethod;
  /** SHA-256 of the client secret; null for public apps. */
  secretHash: string | null;
  source: OAuthClientSource;
  createdAt: number;
  /** For metadata apps: when the document was last read. */
  fetchedAt: number | null;
}

/**
 * A connected app: what one person allowed one app. Holds the hashes of the current access and refresh token;
 * the refresh token is replaced on every use, and the one before is kept to notice a stolen copy.
 */
export interface OAuthGrant {
  id: string;
  clientId: string;
  accountId: string;
  /** The scopes the person agreed to. */
  scopes: string[];
  /** The protected resource (RFC 8707) the tokens are for. */
  resource: string;
  createdAt: number;
  lastUsedAt: number | null;
  accessHash: string;
  accessUntil: number;
  refreshHash: string;
  refreshUntil: number;
  previousRefreshHash: string | null;
}

export type OAuthTokens = Pick<
  OAuthGrant,
  "accessHash" | "accessUntil" | "refreshHash" | "refreshUntil"
>;

export interface OAuthRepo {
  /** Adds or replaces a client. */
  putClient(client: OAuthClient): Promise<void>;
  getClient(id: string): Promise<OAuthClient | null>;
  listClients(source?: OAuthClientSource): Promise<OAuthClient[]>;
  /** Removes a client and its grants. */
  deleteClient(id: string): Promise<boolean>;
  /**
   * Keeps at most `keep` self-registered and metadata clients: those without a grant go first, oldest first.
   * Fixed clients are never removed here. Returns how many went.
   */
  pruneClients(keep: number): Promise<number>;
  /** Adds a grant and, atomically, ends any earlier grant of the same client and account. */
  createGrant(grant: OAuthGrant): Promise<void>;
  getGrant(id: string): Promise<OAuthGrant | null>;
  findGrantByAccess(accessHash: string): Promise<OAuthGrant | null>;
  /** The grant whose current (`previous: false`) or last (`previous: true`) refresh token has this hash. */
  findGrantByRefresh(refreshHash: string): Promise<{ grant: OAuthGrant; previous: boolean } | null>;
  /**
   * Atomically replaces the tokens if the refresh token is still `expectedRefreshHash`; the old refresh hash
   * becomes `previousRefreshHash`. False when another request was first.
   */
  rotate(id: string, expectedRefreshHash: string, next: OAuthTokens, now: number): Promise<boolean>;
  touch(id: string, lastUsedAt: number): Promise<void>;
  deleteGrant(id: string): Promise<boolean>;
  /** Ends every grant of an account; returns how many. */
  deleteGrantsOfAccount(accountId: string): Promise<number>;
  /** Grants of one account, or all; newest first. */
  listGrants(accountId?: string): Promise<OAuthGrant[]>;
  /** Removes grants whose refresh token ended. */
  deleteExpired(now: number): Promise<number>;
}

/**
 * A passkey (#44, WebAuthn). Only public data: the public key, the counter, a name and times. Whoever reads the
 * store cannot sign in with it.
 */
export interface StoredPasskey {
  /** Own random id for pages and routes (not the authenticator's). */
  id: string;
  accountId: string;
  /** The authenticator's credential id, base64url; unique across all accounts. */
  credentialId: string;
  /** Public key as COSE, base64url. */
  publicKey: string;
  /** Signature counter as last reported; 0 when the authenticator does not count. */
  counter: number;
  name: string;
  /** The relying party (host name) the passkey was made for; it works only there. */
  rpId: string;
  transports: string[];
  /** Synced to several devices (a password manager, the phone's cloud). */
  multiDevice: boolean;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface PasskeyRepo {
  /**
   * Adds a passkey unless the account already has `max`: false then. Throws `StoreConflict("credential")` when
   * the credential id is known already.
   */
  add(passkey: StoredPasskey, max: number): Promise<boolean>;
  /** Oldest first. */
  listByAccount(accountId: string): Promise<StoredPasskey[]>;
  findByCredential(credentialId: string): Promise<StoredPasskey | null>;
  rename(accountId: string, id: string, name: string): Promise<boolean>;
  /**
   * Atomically moves the counter from `expected` to `counter` and notes the use; false when another request
   * used the passkey in between (or it is gone).
   */
  use(id: string, expected: number, counter: number, at: number): Promise<boolean>;
  remove(accountId: string, id: string): Promise<boolean>;
  /** Removes every passkey of an account; returns how many. */
  removeAll(accountId: string): Promise<number>;
}

export interface Store {
  readonly accounts: AccountRepo;
  readonly oauth: OAuthRepo;
  readonly short: ShortState;
  readonly totp: TotpRepo;
  readonly recovery: RecoveryRepo;
  readonly pending: PendingRepo;
  readonly settings: SettingsRepo;
  readonly log: LogRepo;
  readonly passwords: PasswordRepo;
  readonly sessions: SessionRepo;
  /** Passkeys (#44). */
  readonly passkeys: PasskeyRepo;
  /** Service accounts of packages and programs (#72); both built-in stores have it. */
  readonly serviceAccounts?: ServiceAccountRepo;
  close(): Promise<void>;
  /** API keys for scripts and home automation (#45). */
  readonly apiKeys: ApiKeyRepo;
  /** Details of the request log on the disk (#338); the SQLite store has them. */
  readonly requests?: RequestDetailsRepo;
  /** Takes over the accounts of an app's own store at once (#346); both built-in stores have it. */
  readonly imports?: ImportRepo;
}

/**
 * Everything an import writes (#346), already checked and in the store's own form: accounts with their times,
 * password hashes, second factors (secret sealed), recovery code hashes, passkeys, API key hashes and settings.
 */
export interface ImportBatch {
  accounts: Account[];
  passwords: { accountId: string; hash: string; updatedAt: number }[];
  totp: { accountId: string; sealedSecret: string; confirmedAt: number; lastStep: number | null }[];
  recovery: { accountId: string; codeHashes: string[]; createdAt: number }[];
  passkeys: StoredPasskey[];
  apiKeys: { key: ApiKey; hash: string }[];
  /** Settings of the package, such as admin areas and absences, by key. */
  settings: { key: string; value: unknown }[];
}

export interface ImportRepo {
  /**
   * Writes the whole batch in one transaction, only into a store without accounts: throws
   * `StoreConflict("accounts")` when there is one already, and writes nothing when any row fails.
   */
  importAll(batch: ImportBatch): Promise<void>;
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

/**
 * How much an API key may do (#45): `read` reads what the person may read, `write` reads and changes what the
 * person may, `tool` only uses one narrow tool or endpoint (for example a counter for a wall display).
 */
export type ApiKeyLevel = "read" | "write" | "tool";

/** An API key of one person, without its secret; only the SHA-256 hash of the key is stored. */
export interface ApiKey {
  id: string;
  accountId: string;
  /** What the key is for, for example "Office scanner". */
  name: string;
  /** The visible start of the key, for example `bas_key_AbC123…`, so that a person recognizes it. */
  prefix: string;
  level: ApiKeyLevel;
  /** For the level `tool`: the one tool the key may use; null otherwise. */
  tool: string | null;
  /**
   * Extra rights the app defines that this key was given (#349), for example `passwords` (Ablago: read password
   * fields in plain text), sorted. Fixed when the key is made.
   */
  extras: string[];
  /** End in milliseconds; null = no end. */
  expiresAt: number | null;
  createdAt: number;
  lastUsedAt: number | null;
}

export type ApiKeyPatch = Partial<Pick<ApiKey, "name" | "expiresAt">>;

export interface ApiKeyRepo {
  /**
   * Adds a key if the account has fewer than `max` keys, atomically. False when the account is at the limit.
   * Throws when the account does not exist.
   */
  create(key: ApiKey, hash: string, max: number): Promise<boolean>;
  get(id: string): Promise<ApiKey | null>;
  findByHash(hash: string): Promise<ApiKey | null>;
  /** The keys of one account, or of everyone; oldest first. */
  list(accountId?: string): Promise<ApiKey[]>;
  /** Null when the key does not exist. */
  update(id: string, patch: ApiKeyPatch): Promise<ApiKey | null>;
  touch(id: string, lastUsedAt: number): Promise<void>;
  delete(id: string): Promise<boolean>;
  /** Removes every key of an account; returns how many. */
  deleteByAccount(accountId: string): Promise<number>;
}

/** What a service account belongs to: an installed package or a connected program (#72). */
export type ServiceAccountOwner = "package" | "program";

/**
 * The account under which a package's code or a connected program acts (#72). Not a person: it has no e-mail
 * address, no password, no second factor and no role, so it can never sign in or become an admin.
 */
export interface ServiceAccount {
  /** `package:<package id>` or `program:<program id>`; the same again after a reinstall, so the log stays readable. */
  id: string;
  owner: ServiceAccountOwner;
  /** The package id or the program id. */
  ownerId: string;
  /** Shown in lists and the log, for example the package name. */
  name: string;
  /** Exactly the rights confirmed at install, sorted. */
  rights: string[];
  /** A paused account acts no more; the package's code is stopped. */
  paused: boolean;
  pausedAt: number | null;
  /** Account id of the admin who paused it. */
  pausedBy: string | null;
  createdAt: number;
  updatedAt: number;
  /** Last time it acted; null when never. */
  lastActiveAt: number | null;
}

export type NewServiceAccount = Omit<
  ServiceAccount,
  "createdAt" | "updatedAt" | "lastActiveAt" | "paused" | "pausedAt" | "pausedBy"
>;
export type ServiceAccountPatch = Partial<
  Pick<ServiceAccount, "name" | "rights" | "paused" | "pausedAt" | "pausedBy">
>;

export interface ServiceAccountRepo {
  /** Throws `StoreConflict("id")` when the account exists. */
  create(account: NewServiceAccount, now: number): Promise<ServiceAccount>;
  get(id: string): Promise<ServiceAccount | null>;
  /** All, packages first, then by name. */
  list(): Promise<ServiceAccount[]>;
  /** Null when it does not exist. */
  update(id: string, patch: ServiceAccountPatch, now: number): Promise<ServiceAccount | null>;
  /** Sets the last activity. */
  touch(id: string, at: number): Promise<void>;
  /** False when it did not exist. */
  delete(id: string): Promise<boolean>;
}
