// From Ablago (motom001/dms), shared/src/fassungen.ts.
import { text, type VersionsTextKey } from "./texts.js";

/** Who is asking. Admin = role `"admin"`. */
export interface VersionsActor {
  id: string;
  role: string;
}

/**
 * Who wrote a version. `person` is somebody signed in, `package` a package while it was installed or updated (or its
 * service account), `automation` an automation, `update` what an update of the app changed at the start, `system` the
 * app itself. Of a person only the id is kept; the name is looked up when the list is read.
 */
export type VersionAuthor =
  | { kind: "person"; id: string }
  | { kind: "package"; id: string; name?: string; version?: string }
  | { kind: "automation"; id: string; name?: string }
  | { kind: "update"; version: string }
  | { kind: "system" };

/** One version as it is kept. */
export interface StoredVersion {
  kind: string;
  item: string;
  /** Counts up within the item, from 1. */
  number: number;
  /** Name of the item at that time, for lists and deleted items. */
  name: string;
  /** The whole state, as JSON; never secrets. */
  data: unknown;
  author: VersionAuthor;
  /** Steps of one operation (one request, one installation) make one version. */
  operation: string | null;
  /** The version that was restored with this one. */
  restoredFrom: number | null;
  startedAt: number;
  /** Grows while the same person goes on working. */
  endedAt: number;
  /** Set on the last version of an item that is gone. */
  deleted: { at: number; author: VersionAuthor } | null;
}

/**
 * A kind of item the app keeps versions of, such as a folder type or an automation. **Contract:**
 *
 * - `read(item)`: name and whole state as JSON, `null` when it is gone. **Without secrets** and without times that
 *   change by themselves: everything in it is shown to those who may see the versions.
 * - `restore(item, data, options)`: saves the old state the normal way, with all the checks of a normal save. Throw a
 *   `RestoreRefused` to say no or to ask first; asked again, `options.confirmed` is true.
 * - `describe(before, after, locale)`: what changed, in sentences people understand; `describeFields` does it for
 *   simple items.
 * - `may(actor, item)`: who may see and restore its versions. Default: only admins.
 * - `warnings(item, now, target, locale)`: what to mind before restoring, such as values that get lost.
 * - `all()`: every item there is, for `reconcile`.
 */
export interface VersionKind {
  kind: string;
  read(item: string): Promise<{ name: string; data: unknown } | null>;
  restore(
    item: string,
    data: unknown,
    options: { actor: VersionsActor; confirmed: boolean },
  ): Promise<void>;
  describe(before: unknown, after: unknown, locale: string): string[] | Promise<string[]>;
  may?(actor: VersionsActor, item: string): boolean | Promise<boolean>;
  warnings?(item: string, now: unknown, target: unknown, locale: string): Promise<string[]>;
  all?(): Promise<string[]>;
}

/** One version in a list, ready to be shown. */
export interface VersionItem {
  number: number;
  name: string;
  who: string;
  startedAt: number;
  endedAt: number;
  /** What changed since the version before. */
  changes: string[];
  restoredFrom: number | null;
  deleted: { at: number; who: string } | null;
  /** The state the item has now. */
  current: boolean;
}

export interface VersionsList {
  /** Newest first. */
  versions: VersionItem[];
  /** Hand it back when restoring: somebody else may have saved in the meantime. */
  state: string | null;
}

export interface VersionPreview {
  number: number;
  changes: string[];
  warnings: string[];
  state: string | null;
}

export interface DeletedItem {
  kind: string;
  item: string;
  name: string;
  number: number;
  at: number;
  who: string;
}

/** Error with an HTTP status and a text key; routes turn it into JSON in the asker's language. */
export class VersionsError extends Error {
  constructor(
    readonly status: number,
    readonly key: VersionsTextKey,
  ) {
    super(text("en", key));
    this.name = "VersionsError";
  }
}

/**
 * The app does not restore this, or wants to ask first (`ask`). `message` is shown to the person, so it is written in
 * their language and names no secrets.
 */
export class RestoreRefused extends Error {
  readonly ask: boolean;
  constructor(message: string, options: { ask?: boolean } = {}) {
    super(message);
    this.name = "RestoreRefused";
    this.ask = options.ask ?? false;
  }
}
