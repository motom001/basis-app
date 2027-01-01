/**
 * Ports (ADR 0002, section 3): everything the package manager needs from the app, and nothing else.
 * The app passes them in; tests pass the fakes from `testing.ts`.
 */

/** Settings and package state. Values are plain JSON. Same idea as the `Store` of ADR 0001. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

/** Log fields: who did it comes from the request context of the app, the rest from here. */
export type LogFields = Record<string, unknown>;

/** The key of a text of the Workbench (with values), to show a line of the log in a person's language. */
export type LogSay =
  string | { readonly key: string; readonly values?: Readonly<Record<string, string | number>> };

export interface Logger {
  debug(message: string, fields?: LogFields, say?: LogSay): void;
  info(message: string, fields?: LogFields, say?: LogSay): void;
  warn(message: string, fields?: LogFields, say?: LogSay): void;
  error(message: string, fields?: LogFields, say?: LogSay): void;
}

/** `t(key, values)` in the language of the account; the package brings English and German. */
export type Texts = (key: string, values?: Record<string, string | number>) => string;

/** "May this account see or change area X?" Routes ask it; the package manager itself does not. */
export interface Rights {
  may(actor: Actor, area: string, action: "see" | "change"): boolean | Promise<boolean>;
}

/** A public key of the app's own project for its official catalogue. */
export interface ProjectKey {
  /** What the key is for: the CI signs with `signing`; `reserve` stays offline and replaces it. */
  role: "signing" | "reserve";
  /** Ed25519 public key as PEM (SPKI), as `openssl pkey -pubout` prints it. */
  pem: string;
  /** Test key: its private half is public. The preview warns. */
  test?: boolean;
}

/** What the package manager knows about the app. The app must set it; there is no default. */
export interface AppInfo {
  /** Display name, e.g. "CustosHome". */
  name: string;
  /** The running version, `X.Y.Z`; other text (a development build) fits every range. */
  version: string;
  repository?: string;
  manualUrl?: string;
  sponsorUrl?: string;
  /** Address of the official catalogue (`…/catalogue.json`). */
  catalogueUrl: string;
  /** Public keys for the official catalogue. Built into the app, never from settings. */
  catalogueKeys: readonly ProjectKey[];
  /** The app's own publisher id as a reversed domain, e.g. `app.ablago`. */
  publisher: string;
}

/** Who acts: a person or a service account. */
export interface Actor {
  id: string;
  /** For the log, e.g. an e-mail address or the name of a service account. */
  name?: string;
}

/**
 * A content kind of the app (Ablago: folder types, views, numbering, automations; CustosHome its own). The extension
 * point of the install step: the app checks, previews and applies the contents of its kinds. Without `apply`, the
 * contents are only kept in the store (`PackageManager.contents`), where the app reads them.
 */
export interface ContentKind {
  /** Key in the manifest and in the catalogue's content summary, e.g. `folderTypes`. */
  kind: string;
  /** Text key of the name of the kind, e.g. "Folder types". */
  label: string;
  /** Problems of one content file (short texts in the account's language); none: it can be installed. */
  check?(content: unknown, pkg: PackageRef): string[];
  /** What installing or updating changes, as names; `before` is the installed content or null. */
  preview?(content: unknown, before: unknown, pkg: PackageRef): ContentChange;
  /**
   * Applies a content: `content` null removes it (`keepData` false: also what people made with it). Must undo
   * itself when called again with the earlier content, since a failed step is rolled back that way.
   */
  apply?(
    pkg: PackageRef,
    content: unknown,
    before: unknown,
    o: { keepData: boolean },
  ): Promise<void>;
  /** What stays when the package is removed with its data kept, as names (e.g. "12 folders"). */
  kept?(before: unknown, pkg: PackageRef): string[];
}

export interface PackageRef {
  id: string;
  name: string;
  version: string;
}

/** What a content brings or changes, by name. */
export interface ContentChange {
  added: string[];
  changed: string[];
  removed: string[];
}

export interface Contents {
  kinds(): readonly ContentKind[];
}

/** Bytes the package manager keeps: the code module of each package with code. */
export interface Blobs {
  get(key: string): Promise<Uint8Array | undefined>;
  set(key: string, value: Uint8Array): Promise<void>;
  delete(key: string): Promise<void>;
}

/** A request of a package to the app's API. The app decides which paths exist. */
export interface ApiRequest {
  method: string;
  path: string;
  body?: unknown;
  /** A binary body (api_binary) and its content type. */
  binary?: Uint8Array;
  type?: string;
}

/**
 * Service accounts of packages (#72, built in `@basis-app/server`). Every call a package's code makes goes
 * through its service account, so the log shows which package did what.
 */
export interface ServiceAccounts {
  /** Creates or updates the service account of a package with exactly these rights. */
  ensure(pkg: { id: string; name: string }, rights: readonly string[]): Promise<Actor>;
  /** Removes it together with the package. */
  remove(packageId: string): Promise<void>;
  /** A paused service account stops the package's code without removing it. */
  paused(packageId: string): Promise<boolean>;
  /** Calls the app's API as this service account. */
  call(account: Actor, request: ApiRequest): Promise<{ status: number; body: Uint8Array }>;
}

/**
 * What the app offers package code: its events and its rights. The runner knows none of them; Ablago names
 * "document uploaded" and so on, CustosHome its own.
 */
export interface RunnerApp {
  /** Event name → text key of its label. */
  events: Readonly<Record<string, string>>;
  /** Right → text key of its label, e.g. `devices.read`. */
  rights: Readonly<Record<string, string>>;
}
