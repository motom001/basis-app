// From Ablago (motom001/dms), server/src/loeschen/anschluss.ts and papierkorb.ts.
import { text } from "./texts.js";

/**
 * Ports of the recycle bin (#34): what the app passes in. Each is a small interface so that the bin knows nothing of
 * the app's own items (Ablago: folders and documents), its database or its accounts.
 */

/** Who is asking. Admin = role `"admin"`. */
export interface Actor {
  id: string;
  email: string;
  role: string;
}

/** Settings of the whole app; keys of the bin start with `recycleBin.`. Same shape as the store's `SettingsRepo`. */
export interface SettingsPort {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Event log. Never titles or contents of what was deleted: only kinds, ids and counts. */
export interface LogPort {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/** Milliseconds since 1970. */
export type Clock = () => number;

/** One item of the app: its kind and its id within that kind. */
export interface ItemRef {
  kind: string;
  id: string;
}

/**
 * An item kind the app registers (Ablago: `folder`, `document`). The bin itself only keeps entries; the handler does
 * the work on the app's data. **Contract:**
 *
 * - `moveToBin(ids)`: from now on the items appear nowhere else: not in lists, counts, search, link pickers or the
 *   API, and they **block no unique values** (a new item may take the same invoice number). Files and what belongs
 *   to the items stay until `purge`.
 * - `restore(ids)`: brings the items back with what belongs to them (files, links, versions). If a unique value was
 *   taken in the meantime, the handler decides what happens (Ablago: the item lands under "To do"). It may refuse by
 *   throwing a `RecycleBinError`; the entries then stay in the bin.
 * - `purge(ids)`: deletes the items for good, with everything that belongs to them. Also called directly when the bin
 *   is switched off (0 days); then the items were never moved to the bin.
 * - `related(id)`: optional, items that go with this one into the bin and come back with it (Ablago: the parts of an
 *   invoice). They join the same batch.
 * - `describe(ids)`: optional, what a person sees in the list: a title for each id (used by search). Never logged.
 *
 * Every call gets ids of this kind only, at most a few thousand at once. Throwing leaves the bin unchanged for the
 * items of that call.
 */
export interface ItemKind {
  kind: string;
  moveToBin(ids: string[]): Promise<void>;
  restore(ids: string[]): Promise<void>;
  purge(ids: string[]): Promise<void>;
  related?(id: string): Promise<ItemRef[]>;
  describe?(ids: string[]): Promise<Map<string, { title: string }>>;
}

/** One item in the bin. Items deleted together share a `batchId` and come back together. */
export interface RecycleBinEntry {
  id: string;
  batchId: string;
  kind: string;
  itemId: string;
  /** Account that deleted it; `null` for the system. */
  deletedBy: string | null;
  deletedAt: number;
  expiresAt: number;
}

/** Error with an HTTP status and a text key (see `texts.ts`); routes turn it into JSON in the asker's language. */
export class RecycleBinError extends Error {
  constructor(
    readonly status: number,
    readonly key: string,
    readonly values: Record<string, string | number> = {},
    readonly code?: string,
  ) {
    super(text("en", key, values));
    this.name = "RecycleBinError";
  }
}
