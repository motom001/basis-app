// From Ablago (motom001/dms), server/src/loeschen/papierkorb.ts, loeschen.dienst.ts and mit-verknuepften.ts.
/**
 * The recycle bin (#34): what a person deletes goes here for a number of days, then it is deleted for good. Generic:
 * the app registers its item kinds (Ablago: folders and documents) and the bin keeps only entries; the kinds hide,
 * bring back and delete their items. Every step goes to the log without titles or contents.
 */
import { newId } from "../secrets.js";
import type { RecycleBinQuery, RecycleBinRepo } from "./repo.js";
import {
  type Actor,
  type Clock,
  type ItemKind,
  type ItemRef,
  type LogPort,
  RecycleBinError,
  type RecycleBinEntry,
  type SettingsPort,
} from "./types.js";

/** Days in the bin unless set otherwise. */
export const DEFAULT_RETENTION_DAYS = 30;
/** Highest retention in days (ten years). */
export const MAX_RETENTION_DAYS = 3650;
/** Items per request (Ablago's `MAX_AUSWAHL`). */
export const MAX_SELECTION = 5000;
/** The bin is tidied up hourly. */
export const EXPIRY_INTERVAL_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SETTING_RETENTION = "recycleBin.retentionDays";
/** Per account: `recycleBin.emptyOnSignOut.<accountId>`. */
export const SETTING_EMPTY_ON_SIGN_OUT = "recycleBin.emptyOnSignOut";

/**
 * How an item left the bin, in the log's `details.way`: by hand, emptied, emptied on sign-out, bin switched off,
 * deleted directly with the bin off, account removed.
 */
export type PurgeWay = "by-hand" | "emptied" | "sign-out" | "switched-off" | "bin-off" | "account";

export interface RecycleBinOptions {
  repo: RecycleBinRepo;
  settings: SettingsPort;
  kinds: readonly ItemKind[];
  log?: LogPort;
  clock?: Clock;
  newId?: () => string;
  /** Hourly by default. */
  intervalMs?: number;
  /** Errors of the timer; by default written to the console. */
  onError?: (error: unknown) => void;
}

/** An entry as a person sees it: with a title (if the kind gives one) and how many entries share its batch. */
export interface RecycleBinItem extends RecycleBinEntry {
  title: string | null;
  batchSize: number;
}

export interface ListOptions {
  /** Everything (admins only); otherwise only what this person deleted. */
  all?: boolean;
  /** Part of the title, any case. */
  search?: string;
  kind?: string;
  /** Admins only. */
  deletedBy?: string;
  since?: number;
  until?: number;
}

/** Result of restoring or deleting several: one batch after the other; what failed stays in the bin with its reason. */
export interface BatchResult {
  done: ItemRef[];
  failed: Array<{
    id: string;
    status: number;
    key: string;
    values: Record<string, string | number>;
  }>;
}

const isAdmin = (a: Actor) => a.role === "admin";

export class RecycleBin {
  private readonly repo: RecycleBinRepo;
  private readonly settings: SettingsPort;
  private readonly kinds: Map<string, ItemKind>;
  private readonly log: LogPort | undefined;
  private readonly clock: Clock;
  private readonly makeId: () => string;
  private readonly intervalMs: number;
  private readonly onError: (error: unknown) => void;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RecycleBinOptions) {
    this.repo = options.repo;
    this.settings = options.settings;
    this.kinds = new Map();
    for (const k of options.kinds) {
      if (this.kinds.has(k.kind)) throw new Error(`Item kind registered twice: ${k.kind}`);
      this.kinds.set(k.kind, k);
    }
    this.log = options.log;
    this.clock = options.clock ?? Date.now;
    this.makeId = options.newId ?? newId;
    this.intervalMs = options.intervalMs ?? EXPIRY_INTERVAL_MS;
    this.onError = options.onError ?? ((e) => console.error("recycle bin: tidying up failed", e));
  }

  /* ---------- settings ---------- */

  /** Days in the bin; 0 = no bin, deleting is final at once. */
  async retentionDays(): Promise<number> {
    const days = await this.settings.get<number>(SETTING_RETENTION);
    return typeof days === "number" && Number.isInteger(days) && days >= 0
      ? days
      : DEFAULT_RETENTION_DAYS;
  }

  /**
   * Change the retention. 0 switches the bin off and empties it for good; while anything is in it, that needs
   * `confirm: true` (else 409 with code `confirm` and the count). Other values apply to what is in the bin already.
   */
  async setRetentionDays(
    input: unknown,
    actor: Actor | null,
    options: { confirm?: boolean } = {},
  ): Promise<{ retentionDays: number; purged: number }> {
    const days = typeof input === "string" && input.trim() !== "" ? Number(input) : input;
    if (
      typeof days !== "number" ||
      !Number.isInteger(days) ||
      days < 0 ||
      days > MAX_RETENTION_DAYS
    )
      throw new RecycleBinError(422, "invalidDays");
    if (days === 0) {
      const count = await this.repo.count();
      if (count && options.confirm !== true)
        throw new RecycleBinError(409, "switchOffConfirm", { count }, "confirm");
    }
    await this.settings.set(SETTING_RETENTION, days);
    await this.record("recycle-bin.retention-changed", actor?.id ?? null, { days });
    if (days === 0) {
      const purged = await this.purgeEntries(
        await this.repo.list(),
        actor?.id ?? null,
        "switched-off",
      );
      return { retentionDays: 0, purged };
    }
    await this.repo.reschedule(days * DAY_MS);
    return { retentionDays: days, purged: await this.purgeExpired() };
  }

  /** Whether this person's bin is emptied when they sign out. */
  async emptyOnSignOut(accountId: string): Promise<boolean> {
    return (await this.settings.get<boolean>(`${SETTING_EMPTY_ON_SIGN_OUT}.${accountId}`)) === true;
  }

  async setEmptyOnSignOut(accountId: string, on: unknown): Promise<boolean> {
    if (typeof on !== "boolean") throw new RecycleBinError(422, "invalidRequest");
    await this.settings.set(`${SETTING_EMPTY_ON_SIGN_OUT}.${accountId}`, on);
    return on;
  }

  /* ---------- delete ---------- */

  /**
   * Delete items: into the bin as one batch (with their related items), or for good at once when the bin is off.
   * The app checks rights before; the bin checks nothing about the items themselves.
   */
  async delete(
    items: readonly ItemRef[],
    actor: Actor | null,
  ): Promise<{ batchId: string | null; final: boolean; items: ItemRef[] }> {
    if (!items.length) throw new RecycleBinError(422, "nothingSelected");
    if (items.length > MAX_SELECTION)
      throw new RecycleBinError(422, "tooMany", { max: MAX_SELECTION });
    for (const item of items) {
      this.handler(item.kind);
      if (await this.repo.findItem(item.kind, item.id))
        throw new RecycleBinError(409, "alreadyInBin");
    }
    const all = await this.withRelated(items);
    const by = actor?.id ?? null;
    const days = await this.retentionDays();
    if (days === 0) {
      for (const [kind, ids] of groupByKind(all)) await this.handler(kind).purge(ids);
      await this.record("recycle-bin.purged", by, { way: "bin-off", ...counted(all) });
      return { batchId: null, final: true, items: all };
    }
    const moved: Array<[string, string[]]> = [];
    try {
      for (const [kind, ids] of groupByKind(all)) {
        await this.handler(kind).moveToBin(ids);
        moved.push([kind, ids]);
      }
    } catch (error) {
      // What already went is brought back, so that nothing hangs between the app and the bin.
      for (const [kind, ids] of moved.reverse())
        await this.handler(kind)
          .restore(ids)
          .catch(() => undefined);
      throw error;
    }
    const now = this.clock();
    const batchId = this.makeId();
    await this.repo.add(
      all.map((item) => ({
        id: this.makeId(),
        batchId,
        kind: item.kind,
        itemId: item.id,
        deletedBy: by,
        deletedAt: now,
        expiresAt: now + days * DAY_MS,
      })),
    );
    await this.record("recycle-bin.moved", by, { batch: batchId, ...counted(all) });
    return { batchId, final: false, items: all };
  }

  /** The items and, breadth first, everything their kinds say goes with them; each once, none that is in the bin. */
  private async withRelated(items: readonly ItemRef[]): Promise<ItemRef[]> {
    const seen = new Set<string>();
    const result: ItemRef[] = [];
    let level = [...items];
    while (level.length) {
      const next: ItemRef[] = [];
      for (const item of level) {
        const key = `${item.kind}\u0000${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (result.length >= MAX_SELECTION)
          throw new RecycleBinError(422, "tooMany", { max: MAX_SELECTION });
        result.push(item);
        const handler = this.handler(item.kind);
        if (handler.related) next.push(...(await handler.related(item.id)));
      }
      level = [];
      for (const r of next)
        if (!seen.has(`${r.kind}\u0000${r.id}`) && !(await this.repo.findItem(r.kind, r.id)))
          level.push(r);
    }
    return result;
  }

  /* ---------- read ---------- */

  /** What this person deleted, or (admins with `all`) everything; newest first. */
  async list(actor: Actor, options: ListOptions = {}): Promise<RecycleBinItem[]> {
    const all = this.wantsAll(actor, options.all);
    const query: RecycleBinQuery = {};
    if (!all) query.deletedBy = actor.id;
    else if (options.deletedBy !== undefined) query.deletedBy = options.deletedBy;
    if (options.kind !== undefined) query.kind = options.kind;
    if (options.since !== undefined) query.since = options.since;
    if (options.until !== undefined) query.until = options.until;
    let items = await this.withTitles(await this.repo.list(query));
    const search = options.search?.trim().toLocaleLowerCase();
    if (search) items = items.filter((e) => e.title?.toLocaleLowerCase().includes(search));
    return items;
  }

  /** One entry this person may see; else 404. */
  async get(id: string, actor: Actor, options: { all?: boolean } = {}): Promise<RecycleBinItem> {
    const e = await this.visible(id, actor, this.wantsAll(actor, options.all));
    return (await this.withTitles([e]))[0]!;
  }

  /** For the Workbench overview and the confirm before switching off: count, oldest, retention. */
  async summary(): Promise<{ count: number; oldest: number | null; retentionDays: number }> {
    const entries = await this.repo.list();
    return {
      count: entries.length,
      oldest: entries.reduce<number | null>(
        (m, e) => (m === null || e.deletedAt < m ? e.deletedAt : m),
        null,
      ),
      retentionDays: await this.retentionDays(),
    };
  }

  private async withTitles(entries: RecycleBinEntry[]): Promise<RecycleBinItem[]> {
    const titles = new Map<string, string>();
    for (const [kind, ids] of groupByKind(entries.map((e) => ({ kind: e.kind, id: e.itemId })))) {
      const describe = this.kinds.get(kind)?.describe;
      if (!describe) continue;
      for (const [id, d] of await describe.call(this.kinds.get(kind), ids))
        titles.set(`${kind}\u0000${id}`, d.title);
    }
    const sizes = new Map<string, number>();
    const batches = [...new Set(entries.map((e) => e.batchId))];
    for (const e of batches.length ? await this.repo.list({ batchIds: batches }) : [])
      sizes.set(e.batchId, (sizes.get(e.batchId) ?? 0) + 1);
    return entries.map((e) => ({
      ...e,
      title: titles.get(`${e.kind}\u0000${e.itemId}`) ?? null,
      batchSize: sizes.get(e.batchId) ?? 1,
    }));
  }

  /* ---------- restore, delete for good, empty ---------- */

  /** Restore entries; each brings its whole batch back. Batch by batch; what failed stays with its reason. */
  async restore(
    ids: readonly string[],
    actor: Actor,
    options: { all?: boolean } = {},
  ): Promise<BatchResult> {
    return this.perBatch(
      ids,
      actor,
      options.all,
      async (entries) => {
        for (const [kind, group] of groupByKind(
          entries.map((e) => ({ kind: e.kind, id: e.itemId })),
        )) {
          await this.handler(kind).restore(group);
          await this.repo.remove(entries.filter((e) => e.kind === kind).map((e) => e.id));
        }
        const items = entries.map((e) => ({ kind: e.kind, id: e.itemId }));
        await this.record("recycle-bin.restored", actor.id, {
          batch: entries[0]!.batchId,
          ...counted(items),
        });
        return items;
      },
      "notRestored",
    );
  }

  /** Delete entries for good; each takes its whole batch along (nothing is left behind without what it belongs to). */
  async purge(
    ids: readonly string[],
    actor: Actor,
    options: { all?: boolean } = {},
  ): Promise<BatchResult> {
    return this.perBatch(
      ids,
      actor,
      options.all,
      async (entries) => {
        const items = entries.map((e) => ({ kind: e.kind, id: e.itemId }));
        await this.purgeBatch(entries);
        await this.record("recycle-bin.purged", actor.id, {
          way: "by-hand",
          batch: entries[0]!.batchId,
          ...counted(items),
        });
        return items;
      },
      "notDeleted",
    );
  }

  /** Empty this person's bin, or (admins with `all`) the whole bin. Entries of unknown kinds stay. */
  async empty(actor: Actor, options: { all?: boolean } = {}): Promise<number> {
    const all = this.wantsAll(actor, options.all);
    const entries = await this.repo.list(all ? {} : { deletedBy: actor.id });
    return this.purgeEntries(entries, actor.id, "emptied", all ? { whole: true } : {});
  }

  /** Hook for the app's sign-out: empties the person's bin if they chose so. The app does not call it while an admin acts as that person. */
  async onSignOut(accountId: string): Promise<number> {
    if (!(await this.emptyOnSignOut(accountId))) return 0;
    return this.purgeEntries(await this.repo.list({ deletedBy: accountId }), accountId, "sign-out");
  }

  /** Before an account is removed: delete for good what that person has in the bin (the entries would go with the account). */
  async onAccountRemoved(accountId: string): Promise<number> {
    return this.purgeEntries(await this.repo.list({ deletedBy: accountId }), null, "account");
  }

  /** Delete for good what has passed its retention. Runs hourly after `start()`. */
  async purgeExpired(): Promise<number> {
    if ((await this.retentionDays()) === 0) return 0;
    const entries = await this.repo.list({ expiredAt: this.clock() });
    let n = 0;
    for (const batch of batches(entries)) {
      if (!this.knows(batch)) continue;
      await this.purgeBatch(batch);
      n += batch.length;
    }
    if (n) await this.record("recycle-bin.expired", null, { count: n });
    return n;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.purgeExpired().catch(this.onError);
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /* ---------- inside ---------- */

  private handler(kind: string): ItemKind {
    const h = this.kinds.get(kind);
    if (!h) throw new RecycleBinError(409, "unknownKind", { kind });
    return h;
  }

  private knows(entries: readonly RecycleBinEntry[]): boolean {
    return entries.every((e) => this.kinds.has(e.kind));
  }

  private wantsAll(actor: Actor, all: boolean | undefined): boolean {
    if (all && !isAdmin(actor)) throw new RecycleBinError(403, "adminOnly");
    return all === true;
  }

  /** An entry this person may act on: their own, or any for an admin with `all`; else 404 (as if it were not there). */
  private async visible(id: string, actor: Actor, all: boolean): Promise<RecycleBinEntry> {
    const e = await this.repo.get(id);
    if (!e || !(all || e.deletedBy === actor.id)) throw new RecycleBinError(404, "notInBin");
    return e;
  }

  private async perBatch(
    ids: readonly string[],
    actor: Actor,
    allOption: boolean | undefined,
    run: (entries: RecycleBinEntry[]) => Promise<ItemRef[]>,
    failKey: string,
  ): Promise<BatchResult> {
    const all = this.wantsAll(actor, allOption);
    if (!ids.length) throw new RecycleBinError(422, "nothingSelected");
    if (ids.length > MAX_SELECTION)
      throw new RecycleBinError(422, "tooMany", { max: MAX_SELECTION });
    const result: BatchResult = { done: [], failed: [] };
    const doneBatches = new Set<string>();
    for (const id of new Set(ids)) {
      try {
        const e = await this.visible(id, actor, all);
        if (doneBatches.has(e.batchId)) continue;
        const entries = await this.repo.list({ batchIds: [e.batchId] });
        for (const x of entries) this.handler(x.kind);
        result.done.push(...(await run(entries)));
        doneBatches.add(e.batchId);
      } catch (error) {
        if (error instanceof RecycleBinError)
          result.failed.push({ id, status: error.status, key: error.key, values: error.values });
        else {
          this.onError(error);
          result.failed.push({ id, status: 500, key: failKey, values: {} });
        }
      }
    }
    return result;
  }

  private async purgeBatch(entries: readonly RecycleBinEntry[]): Promise<void> {
    for (const [kind, group] of groupByKind(entries.map((e) => ({ kind: e.kind, id: e.itemId })))) {
      await this.handler(kind).purge(group);
      await this.repo.remove(entries.filter((e) => e.kind === kind).map((e) => e.id));
    }
  }

  /** Delete these entries for good, batch by batch, skipping batches of unknown kinds; one log line. */
  private async purgeEntries(
    entries: readonly RecycleBinEntry[],
    by: string | null,
    way: PurgeWay,
    extra: Record<string, unknown> = {},
  ): Promise<number> {
    let n = 0;
    for (const batch of batches(entries)) {
      if (!this.knows(batch)) continue;
      await this.purgeBatch(batch);
      n += batch.length;
    }
    if (n) await this.record("recycle-bin.emptied", by, { way, count: n, ...extra });
    return n;
  }

  private async record(action: string, actor: string | null, details: Record<string, unknown>) {
    await this.log?.record({ action, actor, details });
  }
}

/** Ids per kind, in the order the kinds first appear. */
function groupByKind(items: readonly ItemRef[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const i of items) m.set(i.kind, [...(m.get(i.kind) ?? []), i.id]);
  return m;
}

function batches(entries: readonly RecycleBinEntry[]): RecycleBinEntry[][] {
  const m = new Map<string, RecycleBinEntry[]>();
  for (const e of entries) m.set(e.batchId, [...(m.get(e.batchId) ?? []), e]);
  return [...m.values()];
}

/** For the log: how many and which ids per kind; never titles. */
function counted(items: readonly ItemRef[]): { count: number; items: Record<string, string[]> } {
  return { count: items.length, items: Object.fromEntries(groupByKind(items)) };
}
