// From Ablago (motom001/dms), server/src/fassungen/fassungen.ts.
/**
 * Versions of the app's entries (#625): who changed what and when, comparing two and restoring one, the same for every
 * kind the app registers. After each save the app calls `keep`, for deleting it uses `remove`; who did it comes from
 * `as`, which holds for everything that runs inside.
 *
 *   await versions.as({ author: { kind: "person", id: actor.id } }, async () => {
 *     await rooms.save(room);
 *     await versions.keep("room", room.id);
 *   });
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { newId } from "../secrets.js";
import type { VersionsRepo } from "./repo.js";
import { goesOn, sameState } from "./rules.js";
import { text } from "./texts.js";
import {
  VersionsError,
  type DeletedItem,
  type StoredVersion,
  type VersionAuthor,
  type VersionKind,
  type VersionPreview,
  type VersionsActor,
  type VersionsList,
} from "./types.js";

/** Versions kept for each item; the oldest go first. */
export const DEFAULT_MAX_VERSIONS = 200;
const RECONCILED = "versions.reconciled";

export interface VersionsOptions {
  repo: VersionsRepo;
  kinds: readonly VersionKind[];
  /** Name of a person for the list; `null` when the account is gone. */
  personName(id: string): string | null | Promise<string | null>;
  /** Remembers for which version of the app `reconcile` has run; without it, it runs at every start. */
  settings?: {
    get<T>(key: string): Promise<T | null>;
    set(key: string, value: unknown): Promise<void>;
  };
  /** Restoring is logged with kind, id and number, never with names or contents. */
  log?: {
    record(event: {
      action: string;
      actor?: string | null;
      details?: Record<string, unknown>;
    }): void | Promise<void>;
  };
  clock?: () => number;
  maxPerItem?: number;
}

interface Context {
  author: VersionAuthor;
  operation: string;
  restoredFrom: number | null;
}

/** JSON form, so that memory and database compare alike. */
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null)) as unknown;

const stateOf = (v: StoredVersion | undefined): string | null =>
  v ? `${String(v.number)}@${String(v.endedAt)}` : null;

export class Versions {
  private readonly repo: VersionsRepo;
  private readonly kinds: ReadonlyMap<string, VersionKind>;
  private readonly clock: () => number;
  private readonly max: number;
  private readonly context = new AsyncLocalStorage<Context>();
  private readonly waiting = new Map<string, Promise<unknown>>();

  constructor(private readonly options: VersionsOptions) {
    this.repo = options.repo;
    this.kinds = new Map(options.kinds.map((k) => [k.kind, k]));
    if (this.kinds.size !== options.kinds.length) throw new Error("A kind is registered twice");
    this.clock = options.clock ?? Date.now;
    this.max = Math.max(1, options.maxPerItem ?? DEFAULT_MAX_VERSIONS);
  }

  /** Everything `keep` and `remove` note inside `work` is by this author and one operation. */
  as<T>(by: { author: VersionAuthor; operation?: string }, work: () => T | Promise<T>): Promise<T> {
    const context: Context = {
      author: by.author,
      operation: by.operation ?? newId(),
      restoredFrom: null,
    };
    return this.context.run(context, async () => work());
  }

  /** Keeps the state an item has now: a new version, the last one going on, or nothing when nothing changed. */
  async keep(kind: string, item: string): Promise<void> {
    const k = this.registered(kind);
    await this.inTurn(kind, item, async () => {
      const now = await k.read(item);
      if (now) await this.note(kind, item, now);
    });
  }

  /**
   * Deletes an item through `work` and keeps only its last version, with who deleted it and when. When the item is
   * still there afterwards (it may not go, or goes back to a default), that state is kept instead.
   */
  async remove(kind: string, item: string, work: () => Promise<void>): Promise<void> {
    const k = this.registered(kind);
    await this.keep(kind, item);
    await work();
    await this.inTurn(kind, item, async () => {
      const now = await k.read(item);
      if (now) await this.note(kind, item, now);
      else await this.markDeleted(kind, item);
    });
  }

  /** Removes every trace of an item, such as when somebody asks for their data to be erased. */
  async forget(kind: string, item: string): Promise<void> {
    await this.inTurn(kind, item, () => this.repo.removeBefore(kind, item));
  }

  /** The versions of an item, newest first, each with what changed. */
  async list(
    kind: string,
    item: string,
    actor: VersionsActor,
    locale = "en",
  ): Promise<VersionsList> {
    const k = await this.allowed(kind, item, actor);
    const stored = await this.repo.list(kind, item);
    const versions = await Promise.all(
      stored.map(async (v, i) => {
        const before = stored[i + 1];
        const changes = before
          ? await k.describe(before.data, v.data, locale)
          : [text(locale, v.number === 1 && v.author.kind !== "update" ? "created" : "first")];
        if (v.restoredFrom !== null)
          changes.unshift(text(locale, "restored", { number: v.restoredFrom }));
        return {
          number: v.number,
          name: v.name,
          who: await this.who(v.author, locale),
          startedAt: v.startedAt,
          endedAt: v.endedAt,
          changes,
          restoredFrom: v.restoredFrom,
          deleted: v.deleted
            ? { at: v.deleted.at, who: await this.who(v.deleted.author, locale) }
            : null,
          current: i === 0 && !v.deleted,
        };
      }),
    );
    return { versions, state: stateOf(stored[0]) };
  }

  /** What changed from one version to another. */
  async compare(
    kind: string,
    item: string,
    from: number,
    to: number,
    actor: VersionsActor,
    locale = "en",
  ): Promise<string[]> {
    const k = await this.allowed(kind, item, actor);
    const [a, b] = [await this.version(kind, item, from), await this.version(kind, item, to)];
    return k.describe(a.data, b.data, locale);
  }

  /** What restoring this version would change, and what to mind. */
  async preview(
    kind: string,
    item: string,
    number: number,
    actor: VersionsActor,
    locale = "en",
  ): Promise<VersionPreview> {
    const k = await this.allowed(kind, item, actor);
    const v = await this.version(kind, item, number);
    const now = await this.now(k, item);
    const same = sameState(now, v.data);
    return {
      number,
      changes: same ? [] : await k.describe(now, v.data, locale),
      warnings: same ? [] : ((await k.warnings?.(item, now, v.data, locale)) ?? []),
      state: stateOf((await this.repo.list(kind, item, 1))[0]),
    };
  }

  /**
   * Restores a version through the kind's normal save. The result is a new version, so this can be undone too. Only on
   * the state the person has seen (`state`).
   */
  async restore(
    kind: string,
    item: string,
    number: number,
    actor: VersionsActor,
    options: { state: string | null; confirmed?: boolean },
  ): Promise<void> {
    const k = await this.allowed(kind, item, actor);
    const v = await this.version(kind, item, number);
    if (options.state !== stateOf((await this.repo.list(kind, item, 1))[0]))
      throw new VersionsError(409, "conflict");
    if (sameState(await this.now(k, item), v.data)) throw new VersionsError(409, "alreadyCurrent");
    const context: Context = {
      author: { kind: "person", id: actor.id },
      operation: newId(),
      restoredFrom: number,
    };
    await this.context.run(context, async () => {
      // What was saved without `keep` would otherwise be gone for good.
      await this.as({ author: { kind: "system" } }, () => this.keep(kind, item));
      await k.restore(item, structuredClone(v.data), {
        actor,
        confirmed: options.confirmed === true,
      });
      await this.keep(kind, item);
    });
    await this.options.log?.record({
      action: "version.restored",
      actor: actor.id,
      details: { kind, item, number },
    });
  }

  /** Deleted items of these kinds (default all) that this person may see, the last deleted first. */
  async deleted(
    actor: VersionsActor,
    kinds: readonly string[] = [...this.kinds.keys()],
    locale = "en",
  ): Promise<DeletedItem[]> {
    const found: DeletedItem[] = [];
    for (const kind of new Set(kinds))
      for (const v of await this.repo.latest(this.registered(kind).kind))
        if (v.deleted && (await this.may(this.registered(kind), v.item, actor)))
          found.push({
            kind,
            item: v.item,
            name: v.name,
            number: v.number,
            at: v.deleted.at,
            who: await this.who(v.deleted.author, locale),
          });
    return found.sort((a, b) => b.at - a.at);
  }

  /**
   * Call it at the start, after the app's migrations: what an update changed becomes a version "Update to …", items
   * without a version get their first one, and what is gone gets its note. Once for each version of the app.
   */
  async reconcile(appVersion: string): Promise<void> {
    if ((await this.options.settings?.get<string>(RECONCILED)) === appVersion) return;
    await this.as({ author: { kind: "update", version: appVersion } }, async () => {
      for (const k of this.kinds.values()) {
        if (!k.all) continue;
        const there = new Set(await k.all());
        for (const item of there) await this.keep(k.kind, item);
        for (const v of await this.repo.latest(k.kind))
          if (!v.deleted && !there.has(v.item))
            await this.inTurn(k.kind, v.item, () => this.markDeleted(k.kind, v.item));
      }
    });
    await this.options.settings?.set(RECONCILED, appVersion);
  }

  private async note(
    kind: string,
    item: string,
    now: { name: string; data: unknown },
  ): Promise<void> {
    const data = plain(now.data);
    const [last, before] = await this.repo.list(kind, item, 2);
    if (last && !last.deleted && sameState(last.data, data)) return;
    const at = this.clock();
    const next = { ...this.current(), startedAt: at };
    if (last && goesOn(last, next)) {
      // Back to the state before: this version changed nothing.
      if (before && !before.deleted && last.restoredFrom === null && sameState(before.data, data))
        await this.repo.remove(kind, item, last.number);
      else await this.repo.put({ ...last, name: now.name, data, endedAt: at });
      return;
    }
    const number = (last?.number ?? 0) + 1;
    await this.repo.put({
      ...next,
      kind,
      item,
      number,
      name: now.name,
      data,
      endedAt: at,
      deleted: null,
    });
    if (number > this.max) await this.repo.removeBefore(kind, item, number - this.max + 1);
  }

  private async markDeleted(kind: string, item: string): Promise<void> {
    const [last] = await this.repo.list(kind, item, 1);
    if (!last || last.deleted) return;
    const { author } = this.current();
    await this.repo.put({ ...last, deleted: { at: this.clock(), author } });
    await this.repo.removeBefore(kind, item, last.number);
  }

  private current(): Context | (Omit<Context, "operation"> & { operation: null }) {
    return (
      this.context.getStore() ?? {
        author: { kind: "system" },
        operation: null,
        restoredFrom: null,
      }
    );
  }

  private registered(kind: string): VersionKind {
    const k = this.kinds.get(kind);
    if (!k) throw new VersionsError(404, "notFound");
    return k;
  }

  private async may(k: VersionKind, item: string, actor: VersionsActor): Promise<boolean> {
    return k.may ? k.may(actor, item) : actor.role === "admin";
  }

  private async allowed(kind: string, item: string, actor: VersionsActor): Promise<VersionKind> {
    const k = this.registered(kind);
    if (!(await this.may(k, item, actor))) throw new VersionsError(403, "forbidden");
    return k;
  }

  private async version(kind: string, item: string, number: number): Promise<StoredVersion> {
    const v = Number.isSafeInteger(number) ? await this.repo.get(kind, item, number) : null;
    if (!v) throw new VersionsError(404, "notFound");
    return v;
  }

  private async now(k: VersionKind, item: string): Promise<unknown> {
    const now = await k.read(item);
    if (!now) throw new VersionsError(409, "gone");
    return plain(now.data);
  }

  private async who(author: VersionAuthor, locale: string): Promise<string> {
    switch (author.kind) {
      case "person":
        return (await this.options.personName(author.id)) ?? text(locale, "unknownPerson");
      case "package": {
        const name = [author.name ?? author.id, author.version].filter(Boolean).join(" ");
        return text(locale, "package", { name });
      }
      case "automation":
        return text(locale, "automation", { name: author.name ?? author.id });
      case "update":
        return text(locale, "update", { version: author.version });
      default:
        return text(locale, "system");
    }
  }

  /** One after the other for each item, so that two saves at once never get the same number. */
  private async inTurn<T>(kind: string, item: string, work: () => Promise<T>): Promise<T> {
    const key = JSON.stringify([kind, item]);
    const turn = (this.waiting.get(key) ?? Promise.resolve()).then(work, work);
    this.waiting.set(key, turn);
    try {
      return await turn;
    } finally {
      if (this.waiting.get(key) === turn) this.waiting.delete(key);
    }
  }
}
