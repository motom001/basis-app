// From Ablago (motom001/dms), server/src/sicherung/sicherung-extern.ts and sicherung-entfernt.ts.
/**
 * Off-site copies made by packages: the app has packages for WebDAV, S3 and others, and each keeps copies at its own
 * target. The backup tells them about every new backup; they read the encrypted file in chunks and report how far
 * they are. Backups that are gone locally stay in the list while a copy exists, and a package that can list its
 * target brings them back: size and SHA-256 are checked before a file gets its name.
 *
 * The other way is `Offsite` with one built-in target. Both plug into the backup as its `offsite` hook.
 */
import { open, readFile, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BASIS_FORMAT, kindFromName, readMetadata, type BackupFormat } from "../file-format.js";
import { sha256Of } from "../format.js";
import { TOO_OLD_DAYS, type ListEntry, type Metadata } from "../plan.js";
import type { Actor, Clock, EventLog, HeldLock, OffsiteHook, Settings } from "../ports.js";
import { DAY_MS } from "../time.js";
import type { FetchRun } from "./offsite.js";
import {
  hasArrived,
  isBackupName,
  isWaiting,
  lineOf,
  PACKAGE_LIST_MAX,
  readReport,
  readTargetList,
  reasonOf,
  whyNotFetchable,
  type NotFetchable,
  type OffsitePackage,
  type PackageCopyState,
  type PackagePort,
  type TargetList,
} from "./package-target.js";
import {
  OffsiteError,
  withoutCredentials,
  type OffsiteMessage,
  type OffsiteNotice,
  type SlimMetadata,
} from "./ports.js";
import { text, type Locale, type TextKey } from "./texts.js";

/** Settings keys of the copies made by packages. */
export const PACKAGE_OFFSITE_KEYS = {
  copies: "backup.offsite.packages.copies",
  removed: "backup.offsite.packages.removed",
  hidden: "backup.offsite.packages.hidden",
  notified: "backup.offsite.packages.notified",
} as const;

/** The largest chunk a package reads or brings in one call. */
export const CHUNK_MAX = 8 * 1024 * 1024;
/** At most this many backups that are only off site are remembered (the newest). */
export const REMOVED_MAX = 100;
/** The list of a target counts this long before the package is asked again. */
const LIST_MS = 2 * 60_000;
const LIST_TIMEOUT_MS = 30_000;
/** A package brings as much as it can in one call and is asked again for the rest. */
const FETCH_TIMEOUT_MS = 15 * 60_000;
/** Without progress in this many calls in a row fetching ends. */
const STUCK_MAX = 3;
const CALLS_MAX = 500;

/** A backup that is gone locally, at one package's target. */
export interface PackageRemoteBackup {
  name: string;
  file: string;
  package: string;
  packageName: string;
  target: string | null;
  size: number | null;
  sha256: string | null;
  start: string | null;
  /** Why it can't be fetched back; left out when it can. */
  notFetchable?: NotFetchable;
}

export interface HiddenRemoteBackup extends PackageRemoteBackup {
  by: string;
  at: string;
}

export interface PackageRemoteState {
  /** Backups that exist only off site, newest first. */
  only: PackageRemoteBackup[];
  /** Taken off the list by a person; nothing was deleted at the target. */
  hidden: HiddenRemoteBackup[];
  /** Local backups that a target holds too: name → packages. */
  alsoAtTarget: Record<string, string[]>;
  /** Targets whose list did not come. */
  errors: Array<{ package: string; packageName: string; reason: OffsiteMessage }>;
}

/** How a call of a package about a new backup ended. */
export interface PackageAnswer {
  ok: boolean;
  /** When the call began (ms): a report during the call counts more than its end. */
  began: number;
  /** The package's report in its answer, as for `report`. */
  report?: unknown;
  /** Not ok: no retry will help. */
  final?: boolean;
  error?: string;
}

export interface PackageOffsiteOptions {
  /** The backup folder (the same as the backup part's). */
  folder: string;
  settings: Settings;
  packages: PackagePort;
  /** Names in the backup files, the same as the backup part's. */
  format?: BackupFormat;
  /** One at a time across processes while a backup is fetched back: `() => backups.lock()`. */
  lock?(): Promise<HeldLock>;
  /** Content of `<name>.json` next to a backup that was fetched back, when the app wants one. */
  metadataFile?(metadata: SlimMetadata): string;
  /** A backup is back in the folder, its checksum was just compared. */
  fetched?(name: string): Promise<void>;
  /** Tell all admins (e-mail), once per incident. */
  notifyAdmins?(notice: OffsiteNotice): Promise<void>;
  log?: EventLog;
  clock?: Clock;
}

type States = Record<string, Record<string, PackageCopyState>>;
type Copy = PackageCopyState & { name: string; package: string };
/** A copy whose backup is gone locally. */
interface Remembered {
  metadata: SlimMetadata;
  state: PackageCopyState;
}
type Removed = Record<string, Record<string, Remembered>>;
type Hidden = Record<string, { by: string; at: string; row: PackageRemoteBackup }>;
/** On disk while a backup is fetched, so that any process of the app takes the chunks. */
interface Wanted {
  package: string;
  name: string;
  size: number;
}

const iso = (ms: number) => new Date(ms).toISOString();
const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const newestFirst = (a: PackageRemoteBackup, b: PackageRemoteBackup) =>
  (b.start ?? b.name).localeCompare(a.start ?? a.name);

export class PackageOffsite implements OffsiteHook {
  readonly now: Clock;
  private readonly format: BackupFormat;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly lists = new Map<string, { at: number; list: TargetList }>();
  private fetchRun: FetchRun | null = null;

  constructor(readonly options: PackageOffsiteOptions) {
    this.now = options.clock ?? Date.now;
    this.format = options.format ?? BASIS_FORMAT;
  }

  private record(action: string, by: string | null, details: Record<string, unknown>) {
    try {
      void Promise.resolve(this.options.log?.record({ action, actor: by, details })).catch(
        () => {},
      );
    } catch {
      /* the log never fails a copy */
    }
  }

  private path(name: string) {
    if (!isBackupName(name)) throw new OffsiteError(422, "error.invalidName");
    return join(this.options.folder, `${name}${this.format.extension}`);
  }

  private isLocal = async (name: string) =>
    !!(await stat(this.path(name)).catch(() => null))?.isFile();

  private async stored<T>(key: string): Promise<Record<string, T>> {
    const value = await this.options.settings.get<Record<string, T>>(key);
    return isObject(value) ? value : {};
  }

  /** Change one of our settings, one after the other: reports of several packages arrive at once. */
  private change<T>(key: string, f: (all: Record<string, T>) => boolean): Promise<void> {
    const next = this.chain.then(async () => {
      const all = await this.stored<T>(key);
      if (f(all)) await this.options.settings.set(key, Object.keys(all).length ? all : null);
    });
    this.chain = next.catch(() => {});
    return next;
  }

  /** Installed packages, those that still need settings included; none when the app can't say. */
  async packages(): Promise<OffsitePackage[]> {
    return this.options.packages.installed().catch(() => []);
  }

  private async readyPackages() {
    return (await this.packages()).filter((p) => p.ready !== false);
  }

  /* ---------- States ---------- */

  /** The state of every copy: backup → package → state. */
  copies(): Promise<States> {
    return this.stored<Record<string, PackageCopyState>>(PACKAGE_OFFSITE_KEYS.copies);
  }

  private async setState(name: string, id: string, before: PackageCopyState, s: PackageCopyState) {
    await this.change<States[string]>(PACKAGE_OFFSITE_KEYS.copies, (all) => {
      all[name] = { ...all[name], [id]: s };
      return true;
    });
    // Failed and given up after that is one failure, not two.
    if (s.status === "failed" && before.status !== "failed")
      this.record("backup.offsite.failed", null, { name, package: id });
    else if (s.status !== before.status && hasArrived(s))
      this.record("backup.offsite.copied", null, {
        name,
        package: id,
        verified: s.verification ?? null,
      });
    if (s.final) void this.notify().catch(() => {});
  }

  /* ---------- Hook of the backup part ---------- */

  async backupCreated(name: string, metadata: Metadata): Promise<void> {
    const packages = await this.readyPackages();
    if (!packages.length) return;
    const at = iso(this.now());
    const waiting: PackageCopyState = { status: "waiting", start: metadata.start, since: at, at };
    await this.change<States[string]>(PACKAGE_OFFSITE_KEYS.copies, (all) => {
      all[name] = Object.fromEntries(packages.map((p) => [p.id, { ...waiting }]));
      return true;
    });
    const slim = slimOf(name, metadata, this.format);
    await this.options.packages.announce(
      name,
      slim,
      packages.map((p) => p.id),
    );
  }

  async inTransit(name: string): Promise<boolean> {
    return Object.values((await this.copies())[name] ?? {}).some(isWaiting);
  }

  /** Remember the copies that arrived, so that the backup stays in the list; forget the states. */
  async backupsRemoved(removed: ListEntry[]): Promise<void> {
    const states = await this.copies();
    const kept: Removed = {};
    for (const { name, metadata } of removed) {
      const arrived = Object.entries(states[name] ?? {}).filter(([, s]) => hasArrived(s));
      if (!metadata?.sha256 || !arrived.length) continue;
      const slim = slimOf(name, metadata, this.format);
      kept[name] = Object.fromEntries(
        arrived.map(([id, state]) => [id, { metadata: slim, state }]),
      );
    }
    if (Object.keys(kept).length)
      await this.change<Removed[string]>(PACKAGE_OFFSITE_KEYS.removed, (all) => {
        Object.assign(all, kept);
        const start = (name: string) => Object.values(all[name] ?? {})[0]?.metadata.start ?? "";
        const old = Object.keys(all).sort((a, b) => start(b).localeCompare(start(a)));
        for (const name of old.slice(REMOVED_MAX)) delete all[name];
        return true;
      });
    await this.change(PACKAGE_OFFSITE_KEYS.copies, (all) => {
      const known = removed.filter(({ name }) => name in all);
      for (const { name } of known) delete all[name];
      return known.length > 0;
    });
  }

  /** Only with a package whose last copy arrived, without a failure after it and at most 2 days behind. */
  async keepOnlyNewestPossible(): Promise<boolean> {
    const s = await this.status();
    return !!s?.last && !s.failure && !s.tooOld && s.packages.some((p) => p.ready !== false);
  }

  /* ---------- Calls of a package ---------- */

  /** A package may only touch a backup it was told about. */
  private async access(id: string, name: string) {
    const path = this.path(name);
    const s = await stat(path).catch(() => null);
    if (!s?.isFile()) throw new OffsiteError(404, "error.localMissing");
    const state = (await this.copies())[name]?.[id];
    if (!state) throw new OffsiteError(403, "packages.notTold");
    return { path, size: s.size, state };
  }

  /** The metadata a package stores next to its copy. */
  async metadata(id: string, name: string): Promise<SlimMetadata> {
    await this.access(id, name);
    const file = `${name}${this.format.extension}`;
    const content = await readFile(join(this.options.folder, `${name}.json`), "utf8").catch(
      () => "",
    );
    const metadata = readMetadata(content, file, this.format);
    if (!metadata) throw new OffsiteError(404, "packages.noMetadata");
    return slimOf(name, metadata, this.format);
  }

  /** A part of the encrypted file, at most `CHUNK_MAX` bytes. */
  async chunk(
    id: string,
    name: string,
    offset = 0,
    length = CHUNK_MAX,
  ): Promise<{ data: Buffer; size: number }> {
    const { path, size } = await this.access(id, name);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > size)
      throw new OffsiteError(422, "packages.offset", { max: size });
    if (!Number.isSafeInteger(length) || length < 1 || length > CHUNK_MAX)
      throw new OffsiteError(422, "packages.length", { max: CHUNK_MAX });
    const data = Buffer.alloc(Math.min(length, size - offset));
    const file = await open(path, "r");
    try {
      const { bytesRead } = await file.read(data, 0, data.length, offset);
      return { data: data.subarray(0, bytesRead), size };
    } finally {
      await file.close();
    }
  }

  /** How far the package is, in its own words; every field is checked. */
  async report(id: string, name: string, input: unknown): Promise<PackageCopyState> {
    const { state } = await this.access(id, name);
    const next = readReport(input, state, iso(this.now()));
    await this.setState(name, id, state, next);
    return next;
  }

  /**
   * The end of the call that told a package about a backup. With a report in the answer that one counts. Otherwise
   * a success changes nothing, and an error is shown while the app tries again.
   */
  async answered(id: string, name: string, answer: PackageAnswer): Promise<void> {
    const state = (await this.copies())[name]?.[id];
    if (!state) return;
    if (answer.report !== undefined) {
      await this.report(id, name, answer.report).catch((e: unknown) =>
        this.record("backup.offsite.report_refused", null, {
          name,
          package: id,
          reason: reasonOf(e).key,
        }),
      );
      return;
    }
    if (answer.ok || hasArrived(state) || Date.parse(state.at) >= answer.began) return;
    // What the last report said does not hold for this attempt.
    const { verification: _, final: __, ...before } = state;
    const message = lineOf(answer.error, 500);
    await this.setState(name, id, state, {
      ...before,
      status: answer.final ? "failed" : "running",
      ...(answer.final ? { final: true } : {}),
      reason: message
        ? { key: "error.other", values: { message } }
        : { key: "packages.unknownError" },
      at: iso(this.now()),
    });
  }

  /** The app has stopped trying to reach the package for this backup. */
  async gaveUp(id: string, name: string, error?: string | null): Promise<void> {
    const state = (await this.copies())[name]?.[id];
    if (!state || hasArrived(state)) return;
    const known = state.status === "failed" ? state.reason?.values?.message : undefined;
    const reason = lineOf(known, 450) ?? lineOf(error, 450);
    await this.setState(name, id, state, {
      ...state,
      status: "failed",
      final: true,
      reason: reason
        ? { key: "packages.gaveUp", values: { reason } }
        : { key: "packages.gaveUpUnknown" },
      at: iso(this.now()),
    });
  }

  /* ---------- State and notices ---------- */

  /**
   * The last copy that arrived, a failure after it, and whether newer backups wait for more than 2 days. null
   * without a package. Only packages that are still installed and set up count.
   */
  async status() {
    const packages = await this.packages();
    if (!packages.length) return null;
    const counted = new Set(packages.filter((p) => p.ready !== false).map((p) => p.id));
    const newest: Copy[][] = [];
    for (const [name, all] of Object.entries(await this.copies())) {
      const same = Object.entries(all)
        .filter(([id]) => counted.has(id))
        .map(([id, state]) => ({ ...state, name, package: id }));
      // A file that someone took away by hand is no open copy.
      if (same.length && isBackupName(name) && (await this.isLocal(name))) newest.push(same);
    }
    newest.sort((a, b) => b[0]!.start.localeCompare(a[0]!.start));
    let last: Copy | null = null;
    let failure: Copy | null = null;
    let oldestOpen: string | null = null;
    for (const same of newest) {
      last = same.find(hasArrived) ?? null;
      if (last) break;
      failure ??= same.find((c) => c.status === "failed") ?? null;
      oldestOpen = same[0]!.since;
    }
    // Removed here, still there: that copy counts too.
    for (const [name, all] of Object.entries(await this.removed()))
      for (const [id, { state }] of Object.entries(all))
        if (counted.has(id) && (!last || state.start > last.start))
          last = { ...state, name, package: id };
    return {
      packages: packages.map((p) => ({
        ...p,
        address: p.address ? withoutCredentials(p.address) : null,
        target:
          newest
            .flat()
            .filter((c) => c.package === p.id && c.target)
            .sort((a, b) => b.at.localeCompare(a.at))[0]?.target ?? null,
      })),
      last,
      failure,
      tooOld: !!oldestOpen && this.now() - Date.parse(oldestOpen) > TOO_OLD_DAYS * DAY_MS,
    };
  }

  /** Once per incident a notice to all admins. It names the target, never credentials. */
  async notify(): Promise<string | null> {
    const s = await this.status();
    if (!s) return null;
    const nameOf = (p: (typeof s.packages)[number] | undefined, id: string) => {
      const where = p?.address ?? p?.target;
      return p ? `${p.name}${where ? ` (${where})` : ""}` : id;
    };
    const say = (kind: OffsiteNotice["kind"], subject: TextKey, body: (l: Locale) => string) => ({
      kind,
      subject: { en: text("en", subject), de: text("de", subject) },
      body: { en: body("en"), de: body("de") },
    });
    const reason = (l: Locale, m?: OffsiteMessage) =>
      text(l, m?.key ?? "packages.unknownError", m?.values);
    const { last, failure } = s;
    if (failure?.final)
      return this.notifyOnce(
        `failed:${failure.name}:${failure.package}`,
        say("offsite-failed", "notice.failedSubject", (l) =>
          text(l, "notice.failedBody", {
            name: failure.name,
            target: nameOf(
              s.packages.find((p) => p.id === failure.package),
              failure.package,
            ),
            reason: reason(l, failure.reason),
          }),
        ),
      );
    if (!s.tooOld) return null;
    return this.notifyOnce(
      `old:${last?.name ?? "never"}`,
      say("offsite-too-old", "notice.tooOldSubject", (l) =>
        text(l, "notice.tooOldBody", {
          last: last ? text(l, "notice.lastCopy", { at: last.start }) : text(l, "notice.noCopyYet"),
          target: s.packages.map((p) => nameOf(p, p.id)).join(", "),
          days: TOO_OLD_DAYS,
          error: failure ? text(l, "notice.lastError", { reason: reason(l, failure.reason) }) : "",
        }),
      ),
    );
  }

  private async notifyOnce(incident: string, notice: OffsiteNotice): Promise<string | null> {
    const key = PACKAGE_OFFSITE_KEYS.notified;
    if ((await this.options.settings.get<string>(key)) === incident) return null;
    await this.options.settings.set(key, incident);
    this.record("backup.offsite.admins_notified", null, { kind: notice.kind });
    // E-mail not sent: the state stays in the Workbench.
    await this.options.notifyAdmins?.(notice).catch(() => {});
    return incident;
  }

  /* ---------- Backups that are only off site ---------- */

  private removed(): Promise<Removed> {
    return this.stored<Removed[string]>(PACKAGE_OFFSITE_KEYS.removed);
  }

  private async listOf(p: OffsitePackage, fresh: boolean): Promise<TargetList> {
    const known = this.lists.get(p.id);
    if (known && !fresh && this.now() - known.at < LIST_MS) return known.list;
    const { list: ask } = this.options.packages;
    if (!ask) throw new OffsiteError(503, "packages.unavailable");
    const list = readTargetList(await ask(p.id, LIST_TIMEOUT_MS), this.format.extension);
    this.lists.set(p.id, { at: this.now(), list });
    return list;
  }

  /** What lies off site, next to the names of the local backups. null without a package. */
  async remote(local: string[], fresh = false): Promise<PackageRemoteState | null> {
    const packages = await this.packages();
    if (!packages.length) return null;
    const here = new Set(local);
    const removed = await this.removed();
    const state: PackageRemoteState = { only: [], hidden: [], alsoAtTarget: {}, errors: [] };
    for (const p of packages) {
      let list: TargetList | null = null;
      if (p.canFetch && p.ready !== false)
        try {
          list = await this.listOf(p, fresh);
        } catch (e) {
          state.errors.push({ package: p.id, packageName: p.name, reason: reasonOf(e) });
        }
      const remembered = Object.keys(removed).filter((name) => removed[name]?.[p.id]);
      const names = new Set([...remembered, ...(list?.backups ?? []).map((b) => b.name)]);
      for (const name of names) {
        const there = list?.backups.find((b) => b.name === name);
        if (!here.has(name)) state.only.push(this.row(p, list, there, name, removed));
        else if (there) (state.alsoAtTarget[name] ??= []).push(p.id);
      }
    }
    state.only.sort(newestFirst);
    return this.withoutHidden(state, here);
  }

  private row(
    p: OffsitePackage,
    list: TargetList | null,
    there: TargetList["backups"][number] | undefined,
    name: string,
    removed: Removed,
  ): PackageRemoteBackup {
    const own = removed[name]?.[p.id];
    const metadata = own?.metadata ?? there?.metadata ?? null;
    const notFetchable = whyNotFetchable(p, list, there, metadata);
    const address = p.address ? withoutCredentials(p.address) : null;
    return {
      name,
      file: `${name}${this.format.extension}`,
      package: p.id,
      packageName: p.name,
      target: list?.target ?? own?.state.target ?? address,
      size: metadata?.size ?? there?.size ?? null,
      sha256: metadata?.sha256 ?? null,
      start: metadata?.start ?? null,
      ...(notFetchable ? { notFetchable } : {}),
    };
  }

  /** The same name with another checksum is another backup and shows again. */
  private async withoutHidden(state: PackageRemoteState, here: Set<string>) {
    const hidden = await this.stored<Hidden[string]>(PACKAGE_OFFSITE_KEYS.hidden);
    const isHidden = (b: PackageRemoteBackup) => hidden[b.name]?.row.sha256 === b.sha256;
    const seen = new Set<string>();
    for (const b of state.only.filter((x) => hidden[x.name] && isHidden(x))) {
      const { by, at } = hidden[b.name]!;
      state.hidden.push({ ...b, by, at });
      seen.add(b.name);
    }
    state.only = state.only.filter((b) => !hidden[b.name] || !isHidden(b));
    // The target does not answer right now: show what was known when it was hidden.
    for (const [name, { by, at, row }] of Object.entries(hidden))
      if (!seen.has(name) && !here.has(name))
        state.hidden.push({ ...row, notFetchable: row.notFetchable ?? "unreachable", by, at });
    state.hidden.sort(newestFirst);
    return state;
  }

  /** Take backups off the list that are only off site. Nothing is deleted at the target. */
  async hide(names: unknown, local: string[], actor: Actor): Promise<string[]> {
    const max = REMOVED_MAX + PACKAGE_LIST_MAX;
    if (!Array.isArray(names) || !names.length || names.length > max || !names.every(isBackupName))
      throw new OffsiteError(422, "error.invalidName");
    const wanted = [...new Set(names)];
    if (wanted.some((name) => local.includes(name)))
      throw new OffsiteError(409, "packages.hideLocal");
    const only = (await this.remote(local))?.only ?? [];
    const rows = wanted.map((name) => {
      const row = only.find((b) => b.name === name);
      if (!row) throw new OffsiteError(404, "error.notAtTarget");
      return row;
    });
    const at = iso(this.now());
    await this.change<Hidden[string]>(PACKAGE_OFFSITE_KEYS.hidden, (all) => {
      for (const row of rows) all[row.name] = { by: actor.email, at, row };
      return true;
    });
    this.record("backup.offsite.hidden", actor.id, { names: wanted });
    return wanted;
  }

  async show(name: string, actor: Actor): Promise<void> {
    let found = false;
    await this.change<Hidden[string]>(PACKAGE_OFFSITE_KEYS.hidden, (all) => {
      found = name in all;
      delete all[name];
      return found;
    });
    if (!found) throw new OffsiteError(404, "error.notAtTarget");
    this.record("backup.offsite.shown", actor.id, { name });
  }

  /* ---------- Fetching back ---------- */

  currentFetch(): FetchRun | null {
    return this.fetchRun ? structuredClone(this.fetchRun) : null;
  }

  private fetchFiles(name: string) {
    this.path(name); // refuses anything that is no name of a backup
    const start = join(this.options.folder, `.${name}.fetch`);
    return { data: `${start}.part`, wanted: `${start}.json.part` };
  }

  /**
   * Ask a package to bring a backup back. It delivers in chunks (`receive`); at the end size and SHA-256 are
   * compared with our own record or the target's, and only then the file gets its name. Afterwards it is a local
   * backup like any other.
   */
  async fetchBack(
    name: string,
    actor: Actor | null,
    packageId?: string,
  ): Promise<{ run: FetchRun; finished: Promise<FetchRun> }> {
    if (this.fetchRun?.status === "running") throw new OffsiteError(409, "error.busy");
    if (await this.isLocal(name)) throw new OffsiteError(409, "error.alreadyLocal");
    const only = (await this.remote([], true))?.only ?? [];
    const from = only.find((b) => b.name === name && (!packageId || b.package === packageId));
    if (!from) throw new OffsiteError(404, "error.notAtTarget");
    if (from.notFetchable) throw new OffsiteError(409, `packages.${from.notFetchable}`);
    const metadata =
      (await this.removed())[name]?.[from.package]?.metadata ??
      this.lists.get(from.package)?.list.backups.find((b) => b.name === name)?.metadata;
    if (!metadata) throw new OffsiteError(409, "packages.noChecksum");
    const space = await statfs(this.options.folder).catch(() => null);
    if (space && space.bavail * space.bsize < metadata.size)
      throw new OffsiteError(507, "error.tooLittleSpace", {
        size: Math.ceil(metadata.size / 1024 ** 2),
      });
    // Another call may have started one while this one asked the target.
    if (this.currentFetch()?.status === "running") throw new OffsiteError(409, "error.busy");
    const run: FetchRun = {
      name,
      status: "running",
      bytes: 0,
      total: metadata.size,
      started: iso(this.now()),
    };
    this.fetchRun = run;
    let lock: HeldLock | undefined;
    try {
      lock = await this.options.lock?.();
    } catch (e) {
      this.fetchRun = null;
      throw e;
    }
    this.record("backup.offsite.fetch_started", actor?.id ?? null, {
      name,
      package: from.package,
    });
    const finished = this.fetchAll(run, from.package, metadata, actor).finally(() =>
      lock?.release().catch(() => {}),
    );
    return { run: { ...run }, finished };
  }

  private async fetchAll(
    run: FetchRun,
    id: string,
    metadata: SlimMetadata,
    actor: Actor | null,
  ): Promise<FetchRun> {
    const { name } = run;
    const files = this.fetchFiles(name);
    const wanted: Wanted = { package: id, name, size: metadata.size };
    let error: OffsiteMessage | null = null;
    try {
      await writeFile(files.data, "", { mode: 0o600 });
      await writeFile(files.wanted, JSON.stringify(wanted), { mode: 0o600 });
      await this.collect(run, id, metadata, files.data);
      if ((await sha256Of(files.data)) !== metadata.sha256)
        throw new OffsiteError(422, "error.checksumMismatch");
      const content = this.options.metadataFile?.(metadata);
      if (content !== undefined)
        await writeFile(join(this.options.folder, `${name}.json`), content, { mode: 0o600 });
      await rename(files.data, this.path(name));
      await this.options.fetched?.(name).catch(() => {});
      await this.change(PACKAGE_OFFSITE_KEYS.removed, (all) => name in all && delete all[name]);
      this.lists.delete(id);
    } catch (e) {
      error = reasonOf(e);
    }
    // Tidy up first, then report: whoever watches the run never sees it ended next to a leftover file.
    for (const path of Object.values(files)) await rm(path, { force: true }).catch(() => {});
    run.ended = iso(this.now());
    if (error) run.error = error;
    run.status = error ? "failed" : "done";
    this.record(
      error ? "backup.offsite.fetch_failed" : "backup.offsite.fetched",
      actor?.id ?? null,
      { name, package: id, ...(error ? { reason: error.key } : { bytes: metadata.size }) },
    );
    return { ...run };
  }

  /** Ask again and again until the whole file is there, or nothing more comes. */
  private async collect(run: FetchRun, id: string, metadata: SlimMetadata, part: string) {
    const { fetch: ask } = this.options.packages;
    if (!ask) throw new OffsiteError(503, "packages.unavailable");
    const { name, total: size } = run;
    let stuck = 0;
    for (let call = 0; call < CALLS_MAX && run.bytes < size; call++) {
      const wanted = { name, file: metadata.file, offset: run.bytes, size };
      const error = await ask(id, wanted, FETCH_TIMEOUT_MS).then(
        () => null,
        (e: unknown) => e ?? new Error("?"),
      );
      const bytes = (await stat(part)).size;
      stuck = bytes > run.bytes ? 0 : stuck + 1;
      run.bytes = bytes;
      if (stuck === STUCK_MAX) throw error ?? new OffsiteError(502, "packages.stuck");
    }
    if (run.bytes !== size) throw new OffsiteError(502, "packages.stuck");
  }

  /**
   * A chunk from a package: only of the backup that was asked of exactly this package, without gaps and never more
   * than its size. What is wanted stands in the folder, so another process than the asking one may take it.
   */
  async receive(
    id: string,
    name: string,
    offset: number,
    data: Uint8Array,
  ): Promise<{ offset: number; size: number }> {
    const files = this.fetchFiles(name);
    const content = await readFile(files.wanted, "utf8").catch(() => "null");
    const wanted = JSON.parse(content) as Wanted | null;
    const have = (await stat(files.data).catch(() => null))?.size;
    if (!wanted || wanted.package !== id || wanted.name !== name || have === undefined)
      throw new OffsiteError(403, "packages.notAsked");
    if (!data.length || data.length > CHUNK_MAX)
      throw new OffsiteError(422, "packages.length", { max: CHUNK_MAX });
    if (offset !== have) throw new OffsiteError(409, "packages.nextOffset", { offset: have });
    if (have + data.length > wanted.size)
      throw new OffsiteError(422, "packages.tooMuch", { size: wanted.size });
    const file = await open(files.data, "r+");
    try {
      // At its place and not at the end: the same chunk twice at once does no harm.
      await file.write(data, 0, data.length, offset);
    } finally {
      await file.close();
    }
    return { offset: offset + data.length, size: wanted.size };
  }
}

/** What a package gets to know: no counts, no person, no versions. */
function slimOf(name: string, m: Metadata, format: BackupFormat): SlimMetadata {
  return {
    format: 1,
    slim: true,
    file: `${name}${format.extension}`,
    size: m.sizes.archiveBytes,
    sha256: m.sha256,
    start: m.start,
    kind: m.kind ?? kindFromName(name, format) ?? "manual",
    encryption: { method: m.encryption.method, fingerprint: m.encryption.fingerprint },
  };
}
