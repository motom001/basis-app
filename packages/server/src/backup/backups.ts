// From Ablago (motom001/dms), server/src/sicherung/sicherung.ts, sicherung-basis.ts, sicherung-anlegen.ts, sicherung-extern.ts (state and notices), erste-sicherung.ts.
/**
 * Backups: all sources at the same point in time, encrypted with a key derived from the app's key, next to it the
 * metadata as readable JSON. Schedule, retention, storage space, notices on problems and the test restore.
 */
import { createReadStream } from "node:fs";
import {
  open,
  readFile,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  statfs,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import {
  envelope,
  findZips,
  lookIntoZip,
  type Download,
  type EnvelopeOptions,
} from "./envelope.js";
import {
  BASIS_FORMAT,
  changeMetadata,
  kindFromName,
  readMetadata,
  writeMetadata,
  type BackupFormat,
} from "./file-format.js";
import {
  deriveKey,
  fingerprint,
  readArchive,
  readHeader,
  sha256Of,
  writeArchive,
  type Entry,
} from "./format.js";
import {
  BackupError,
  localized,
  messageOf,
  type Actor,
  type AdminNotice,
  type Clock,
  type EventLog,
  type HeldLock,
  type Message,
  type OffsiteHook,
  type RestoreKeys,
  type Settings,
} from "./ports.js";
import {
  CATCH_UP_BLOCK_MS,
  causeOf,
  cleanPlan,
  cleanReason,
  cleanTestPlan,
  GB,
  isCaughtUp,
  keep,
  PLAN_DEFAULT,
  PLAN_NEW,
  projection,
  TEST_DAYS,
  KEYS,
  TEST_PLAN_DEFAULT,
  TOO_OLD_DAYS,
  type CheckResult,
  type FailureCause,
  type FailureState,
  type Kind,
  type ListEntry,
  type Metadata,
  type Plan,
  type Run,
  type SourceSummary,
  type TestPlan,
  type TestResult,
} from "./plan.js";
import { Restorer, type RestoreSummary } from "./restore.js";
import { text } from "./texts.js";
import type { BackupSource, SourceDump } from "./sources.js";
import { DAY_MS, dueDays, localTime, runDue, weekdayOf, type Rhythm } from "./time.js";

export interface BackupsOptions {
  /** Folder of the backups (ideally its own disk or volume). */
  folder: string;
  /** What goes into a backup, in this order (e.g. `sqliteSource`, `folderSource`, the app's own). */
  sources: BackupSource[];
  settings: Settings;
  /** The app's key (32 bytes); the archive key is derived from it. null = no key yet: no backup. */
  backupKey(): Promise<Buffer | null>;
  /** Was the emergency sheet with the current key downloaded? Only then may the schedule be switched on. */
  emergencySheetDownloaded(): Promise<boolean>;
  /** Is maintenance mode active? Then the schedule and the test restore pause. */
  maintenanceActive?(): boolean;
  /** Switch maintenance mode on and off (restore on the running system). */
  setMaintenance?(on: boolean): Promise<void>;
  /** Tell all admins (e-mail), once per incident. */
  notifyAdmins?(notice: AdminNotice): Promise<void>;
  /** Versions of the app and platform for the metadata; default Node, platform, architecture. */
  versions?(): Promise<Record<string, string>>;
  log?: EventLog;
  clock?: Clock;
  /** Time zone of schedule and names, default the zone of the process. */
  timeZone?: string;
  /** Extension point for the off-site copy (later). */
  offsite?: OffsiteHook;
  /** Names in the backup files; default the package's own (`.backup`). For an app that wrote backups before. */
  format?: BackupFormat;
  /** Downloads as a ZIP with instructions (`GET …/<name>/zip`). Without it there is only the bare file. */
  envelope?: EnvelopeOptions;
  /**
   * With several processes on the same folder: take the one lock for backup, check and restore, or null when another
   * process holds it (e.g. `() => locks.take({ space: 4711 }, "backup")` with `LockConnection` of
   * `@basis-app/postgres`). It is held until the work ends. The state of a run lives in the process that does it.
   */
  lock?(): Promise<HeldLock | null>;
  /** After a restore was put in place (e.g. restart the app). */
  afterRestore?(summary: RestoreSummary): void | Promise<void>;
  /**
   * The app keeps the results of test restores itself, in its own words, instead of the settings `backup.tests` and
   * `backup.testLast`. It then also tells the admins about a failed one.
   */
  saveTestResult?(result: { name: string; ok: boolean; info: Message }): Promise<void>;
  /**
   * The app itself carries its notes about backup files and runs (last runs, checks, test results) into the restored
   * data, e.g. in `check` of `postgresSource`. Without this, a restore writes them back after the switch.
   */
  carriesNotes?: boolean;
  /** The encryption part (#202): check word in each manifest, key handling after a restore with another key. */
  keys?: RestoreKeys;
}

const NAME = /^[\w.-]+$/;
const NO_LOCK: HeldLock = { release: async () => {} };
const iso = (ms: number) => new Date(ms).toISOString();

export class Backups {
  readonly folder: string;
  readonly sources: BackupSource[];
  readonly settings: Settings;
  readonly format: BackupFormat;
  readonly restorer: Restorer;
  protected run: Run | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  readonly now: Clock;

  constructor(readonly options: BackupsOptions) {
    this.folder = options.folder;
    this.sources = options.sources;
    this.settings = options.settings;
    this.now = options.clock ?? Date.now;
    this.format = options.format ?? BASIS_FORMAT;
    const names = new Set<string>();
    for (const s of options.sources) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(s.name) || names.has(s.name))
        throw new Error(`Backup source name "${s.name}" is invalid or used twice.`);
      names.add(s.name);
    }
    this.restorer = new Restorer(this);
  }

  /* ---------- Key ---------- */

  /** The app's key and its fingerprint; null without a key. */
  async key(): Promise<{ key: Buffer; fingerprint: string } | null> {
    const key = await this.options.backupKey();
    if (!key || key.length !== 32) return null;
    return { key, fingerprint: fingerprint(key) };
  }

  record(action: string, actor: Actor | null | undefined, details?: Record<string, unknown>) {
    try {
      void Promise.resolve(
        this.options.log?.record({
          action,
          actor: actor?.id ?? null,
          ...(details ? { details } : {}),
        }),
      ).catch(() => {});
    } catch {
      /* the log never fails a backup */
    }
  }

  /* ---------- Run ---------- */

  currentRun(): Run | null {
    return this.run ? structuredClone(this.run) : null;
  }
  running() {
    return this.run?.status === "running";
  }

  /** The lock between processes, for one backup, check or restore; throws when another process holds it. */
  async lock(): Promise<HeldLock> {
    if (!this.options.lock) return NO_LOCK;
    const lock = await this.options.lock();
    if (!lock) throw new BackupError(409, "error.busyElsewhere");
    return lock;
  }

  /**
   * Is a run of this rhythm due? Then record it under `key` and return with the lock held, so that several processes
   * run it once. null = nothing due, or another process is at work (then it is looked at again a minute later).
   */
  async takeDue(key: string, rhythm: Rhythm): Promise<{ day: string; lock: HeldLock } | null> {
    const now = localTime(this.now(), this.options.timeZone);
    const last = await this.settings.get<string>(key);
    if (!dueDays(typeof last === "string" ? last : null, now, rhythm).length) return null;
    const lock = await this.lock().catch(() => null);
    if (!lock) return null;
    // Read again under the lock: another process may have run it meanwhile.
    const days = await runDue(this.settings, key, now, rhythm, async () => {}).catch(() => []);
    const day = days.at(-1);
    if (day) return { day, lock };
    await lock.release();
    return null;
  }

  /** One run at a time (backup, check); not during a restore, except the backup before it. */
  occupy(kind: Run["kind"], title: Message, beforeRestore = false): Run {
    if (this.running()) throw new BackupError(409, "error.busy", {}, { run: this.run!.title });
    if (!beforeRestore && this.restorer.busy()) throw new BackupError(409, "error.restoreRunning");
    this.run = {
      kind,
      title,
      status: "running",
      step: { key: "step.prepare" },
      bytes: 0,
      total: 0,
      started: iso(this.now()),
    };
    return this.run;
  }

  /* ---------- Plans ---------- */

  async plan(): Promise<Plan> {
    const stored = await this.settings.get<unknown>(KEYS.plan);
    try {
      return stored ? cleanPlan(stored) : { ...PLAN_DEFAULT };
    } catch {
      return { ...PLAN_DEFAULT };
    }
  }

  async savePlan(input: unknown, actor: Actor | null): Promise<Plan> {
    const previous = await this.plan();
    const next = cleanPlan({ ...(input as object), activeSince: undefined }, previous);
    next.activeSince = next.active
      ? previous.active
        ? previous.activeSince
        : iso(this.now())
      : null;
    if (next.active && !previous.active && !(await this.options.emergencySheetDownloaded()))
      throw new BackupError(409, "error.emergencySheetFirst");
    // "Keep only the newest locally" only with an off-site copy that last succeeded – otherwise data loss.
    if (next.keepOnlyNewest && !previous.keepOnlyNewest && !(await this.keepOnlyNewestPossible()))
      throw new BackupError(409, "error.keepOnlyNewestWithoutOffsite");
    await this.settings.set(KEYS.plan, next);
    this.record("backup.plan_changed", actor, { ...next });
    return next;
  }

  async testPlan(): Promise<TestPlan> {
    const stored = await this.settings.get<Partial<TestPlan>>(KEYS.testPlan);
    try {
      return cleanTestPlan(stored ?? {}, TEST_PLAN_DEFAULT);
    } catch {
      return { ...TEST_PLAN_DEFAULT };
    }
  }

  async saveTestPlan(input: unknown, actor: Actor | null): Promise<TestPlan> {
    const next = cleanTestPlan(input, await this.testPlan());
    await this.settings.set(KEYS.testPlan, next);
    this.record("backup.test_plan_changed", actor, { ...next });
    return next;
  }

  async keepOnlyNewestPossible(): Promise<boolean> {
    try {
      return (await this.options.offsite?.keepOnlyNewestPossible?.()) === true;
    } catch {
      return false;
    }
  }

  /**
   * New installation: switch the automatic backup on (every night at 02:00, retention 7/4/3) and make the first
   * backup right away, then restore it as a test. Only when no plan is stored and there is no backup yet, and only
   * with the emergency sheet downloaded. Returns whether it did so.
   */
  async enableForNewInstallation(actor: Actor | null): Promise<boolean> {
    if (await this.settings.get(KEYS.plan)) return false;
    if ((await this.list()).length) return false;
    if (!(await this.options.emergencySheetDownloaded())) return false;
    await this.settings.set(KEYS.plan, { ...PLAN_NEW, activeSince: iso(this.now()) });
    // The first backup counts for today; the next one comes at the set time.
    await this.settings.set(KEYS.lastAuto, localTime(this.now(), this.options.timeZone).date);
    this.record("backup.enabled_new_installation", actor);
    try {
      const { finished } = await this.create("automatic", actor);
      void finished.then(async (m) => {
        if (m) await (await this.restorer.startTest(this.nameOf(m.file), actor)).finished;
      });
    } catch {
      /* reported like every failed backup */
    }
    return true;
  }

  /* ---------- Space ---------- */

  private async freeBytes(): Promise<{ free: number; total: number } | null> {
    try {
      await mkdir(this.folder, { recursive: true });
      const f = await statfs(this.folder);
      return { free: f.bavail * f.bsize, total: f.blocks * f.bsize };
    } catch {
      return null;
    }
  }

  /** Is at least the minimum free space there? */
  async enoughSpace(): Promise<boolean> {
    const f = await this.freeBytes();
    return !f || f.free >= (await this.plan()).minimumFreeGB * GB;
  }

  /** Size of the sources today. */
  async sourceSizes(): Promise<Record<string, number>> {
    const sizes: Record<string, number> = {};
    for (const s of this.sources) sizes[s.name] = await s.size().catch(() => 0);
    return sizes;
  }

  /** Estimated size of the next backup: the last complete one, otherwise the sources today. */
  async estimatedSize(list?: ListEntry[]): Promise<number> {
    const last = (list ?? (await this.list())).find((x) => x.metadata)?.bytes;
    if (last !== undefined) return last;
    return Object.values(await this.sourceSizes()).reduce((a, b) => a + b, 0);
  }

  /** Will the space probably last for the next backup, with the minimum free space left afterwards? */
  async spaceForNext(list?: ListEntry[]) {
    const minimum = (await this.plan()).minimumFreeGB * GB;
    const estimated = await this.estimatedSize(list);
    const f = await this.freeBytes();
    return {
      enough: !f || f.free - estimated >= minimum,
      free: f?.free ?? null,
      estimated,
      minimum,
    };
  }

  /** Storage calculation: sources today, projection for the retention, space used by backups, free space. */
  async storage() {
    const sizes = await this.sourceSizes();
    const sourcesBytes = Object.values(sizes).reduce((a, b) => a + b, 0);
    const list = await this.list();
    const backupsBytes = list.reduce((s, x) => s + x.bytes, 0);
    const f = await this.freeBytes();
    const plan = await this.plan();
    const onlyNewest = plan.keepOnlyNewest && (await this.keepOnlyNewestPossible());
    const last = list.find((x) => x.metadata)?.bytes ?? sourcesBytes;
    const minimumBytes = plan.minimumFreeGB * GB;
    return {
      sources: sizes,
      sourcesBytes,
      backupsBytes,
      count: list.length,
      free: f?.free ?? null,
      total: f?.total ?? null,
      projection: projection(plan, onlyNewest, sourcesBytes),
      minimumBytes,
      /** Less free than the minimum or than two more backups. */
      low: f !== null && (f.free < minimumBytes || f.free < 2 * last),
    };
  }

  /** Storage location: warning when the backup folder is on the same disk as a source's data. */
  async location() {
    const dev = async (p: string) => (await stat(p).catch(() => null))?.dev ?? null;
    await mkdir(this.folder, { recursive: true }).catch(() => {});
    const own = await dev(this.folder);
    const sources: Array<{ name: string; sameDisk: boolean | null }> = [];
    for (const s of this.sources) {
      if (!s.path) continue;
      const other = await dev(s.path);
      sources.push({
        name: s.name,
        sameDisk: own === null || other === null ? null : own === other,
      });
    }
    const known = sources.filter((s) => s.sameDisk !== null);
    return {
      folder: this.folder,
      sameDisk: known.length ? known.some((s) => s.sameDisk) : null,
      sources,
    };
  }

  /* ---------- List ---------- */

  /** Name of a backup from its file name. */
  nameOf(file: string) {
    return file.slice(0, -this.format.extension.length);
  }

  async list(): Promise<ListEntry[]> {
    let names: string[];
    try {
      names = await readdir(this.folder);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const checks = (await this.settings.get<Record<string, CheckResult>>(KEYS.checks)) ?? {};
    const tests = (await this.settings.get<Record<string, TestResult>>(KEYS.tests)) ?? {};
    const result: ListEntry[] = [];
    for (const n of names.filter((x) => x.endsWith(this.format.extension) && !x.startsWith("."))) {
      const name = this.nameOf(n);
      const s = await stat(join(this.folder, n)).catch(() => null);
      if (!s?.isFile()) continue;
      const metadata = await this.metadataOf(name);
      const fp =
        metadata?.encryption.fingerprint ??
        (await readHeader(join(this.folder, n), this.format).then(
          (h) => h.header.fingerprint,
          () => null,
        ));
      result.push({
        name,
        metadata,
        bytes: s.size,
        fingerprint: fp,
        ...(checks[name] ? { check: checks[name] } : {}),
        ...(tests[name] ? { test: tests[name] } : {}),
      });
    }
    const start = (x: ListEntry) => x.metadata?.start ?? x.name;
    return result.sort((a, b) => start(b).localeCompare(start(a)));
  }

  /**
   * Backups inside a ZIP in the folder, as they were downloaded: for restoring, testing and checking, never for
   * retention. A bare file of the same name goes first.
   */
  async inZips(list?: ListEntry[]): Promise<ListEntry[]> {
    const known = new Set((list ?? (await this.list())).map((x) => x.name));
    const checks = (await this.settings.get<Record<string, CheckResult>>(KEYS.checks)) ?? {};
    const tests = (await this.settings.get<Record<string, TestResult>>(KEYS.tests)) ?? {};
    const result: ListEntry[] = [];
    for (const z of await findZips(this.folder, known, this.format)) {
      const { file, location, problem } = z;
      const name = z.name ?? file;
      const fp =
        z.metadata?.encryption.fingerprint ??
        (location
          ? await readHeader(location, this.format).then(
              (h) => h.header.fingerprint,
              () => null,
            )
          : null);
      result.push({
        name,
        metadata: z.metadata ?? null,
        bytes: location?.size ?? 0,
        fingerprint: fp,
        ...(checks[name] ? { check: checks[name] } : {}),
        ...(tests[name] ? { test: tests[name] } : {}),
        zip: { file, ...(location ? { location } : {}), ...(problem ? { problem } : {}) },
      });
    }
    return result;
  }

  /** Everything that can be restored: the backups in the folder, then those inside a ZIP. */
  async restorable(): Promise<ListEntry[]> {
    const list = await this.list();
    return [...list, ...(await this.inZips(list))];
  }

  /** Path of an archive; throws for an invalid name. */
  path(name: string) {
    if (!NAME.test(name) || name.startsWith(".")) throw new BackupError(422, "error.invalidName");
    return join(this.folder, `${name}${this.format.extension}`);
  }

  async metadataOf(name: string): Promise<Metadata | null> {
    this.path(name);
    try {
      const content = await readFile(join(this.folder, `${name}.json`), "utf8");
      return readMetadata(content, `${name}${this.format.extension}`, this.format);
    } catch {
      return null;
    }
  }

  /** Delete several backups at once (one confirmation in the UI). Exactly these; failures are listed. */
  async remove(names: unknown, actor: Actor | null) {
    if (!Array.isArray(names) || !names.length || names.some((n) => typeof n !== "string"))
      throw new BackupError(422, "error.namesList");
    const deleted: string[] = [];
    const known = await this.list();
    const failed: Array<{ name: string; error: Message }> = [];
    for (const name of new Set(names as string[])) {
      try {
        const p = this.path(name);
        if (!(await stat(p).catch(() => null))) throw new BackupError(404, "error.notFound");
        await rm(p, { force: true });
        await rm(join(this.folder, `${name}.json`), { force: true });
        deleted.push(name);
      } catch (e) {
        failed.push({ name, error: messageOf(e) });
      }
    }
    await this.forget(deleted);
    await this.tellRemoved(known, deleted, "person");
    if (deleted.length) this.record("backup.deleted", actor, { names: deleted });
    return { deleted, failed };
  }

  /** Tell the off-site part which backups are gone; a failure there changes nothing here. */
  private async tellRemoved(known: ListEntry[], names: string[], by: "retention" | "person") {
    if (!names.length) return;
    const removed = known.filter((x) => names.includes(x.name));
    await this.options.offsite?.backupsRemoved?.(removed, by).catch(() => {});
  }

  /** Forget checks and test results of backups that are gone. */
  private async forget(names: string[]) {
    if (!names.length) return;
    for (const key of [KEYS.checks, KEYS.tests]) {
      const all = (await this.settings.get<Record<string, unknown>>(key)) ?? {};
      if (!names.some((n) => n in all)) continue;
      for (const n of names) delete all[n];
      await this.settings.set(key, Object.keys(all).length ? all : null);
    }
  }

  /** The encrypted archive for download, unchanged. ETag is the SHA-256 from the metadata. */
  async file(name: string) {
    const p = this.path(name);
    const s = await stat(p).catch(() => null);
    if (!s?.isFile()) throw new BackupError(404, "error.notFound");
    const m = await this.metadataOf(name);
    const sha256 =
      typeof m?.sha256 === "string" && /^[0-9a-f]{64}$/.test(m.sha256) ? m.sha256 : null;
    return { name, path: p, filename: `${name}${this.format.extension}`, size: s.size, sha256 };
  }

  /** The bare file as a download. */
  async bare(name: string): Promise<Download> {
    const f = await this.file(name);
    return {
      filename: f.filename,
      size: f.size,
      etag: f.sha256,
      type: "application/octet-stream",
      open: (r) => createReadStream(f.path, r),
    };
  }

  /** A backup as a ZIP with instructions; null when the app offers none. */
  async zip(name: string): Promise<Download | null> {
    if (!this.options.envelope) return null;
    const f = await this.file(name);
    const m = await this.metadataOf(name);
    if (!m) throw new BackupError(404, "error.metadataMissing");
    return envelope(f.path, f.size, m, this.options.envelope, this.format);
  }

  /**
   * Take a backup file that was downloaded earlier back into the folder (#204), e.g. on a new machine. Only the
   * archive: versions and counts come from its manifest once the key fits (`compare`). Never overwrites; the file
   * is written next to the others under a hidden name and only appears when it is complete and its header is a
   * backup of this format. A ZIP from `zip()` stays a ZIP and shows up in `inZips()`. `size` is the announced length (Content-Length), checked against the free space.
   */
  async receive(
    fileName: string,
    data: AsyncIterable<Uint8Array>,
    size: number | null,
    actor: Actor | null,
  ): Promise<ListEntry> {
    const { extension } = this.format;
    const isZip = /\.zip$/i.test(fileName);
    // Browsers name a second download "… (1).zip"; the name of the ZIP does not matter.
    const file = isZip ? fileName.replace(/[^\w.-]+/g, "-") : fileName;
    if (!(isZip || file.endsWith(extension)) || !NAME.test(file) || file.startsWith("."))
      throw new BackupError(422, "error.uploadName", { extension });
    const target = join(this.folder, file);
    if (await stat(target).catch(() => null)) throw new BackupError(409, "error.exists");
    const f = await this.freeBytes();
    const minimum = (await this.plan()).minimumFreeGB * GB;
    if (f && size !== null && f.free - size < minimum)
      throw new BackupError(507, "error.uploadSpace", {
        free: (f.free / GB).toFixed(1),
        size: (size / GB).toFixed(1),
        minimum: (minimum / GB).toFixed(0),
      });
    const part = join(this.folder, `.${file}.upload`);
    let written = 0;
    try {
      const out = await open(part, "wx");
      try {
        for await (const chunk of data) {
          await out.write(chunk);
          written += chunk.byteLength;
        }
      } finally {
        await out.close();
      }
      if (written === 0) throw new BackupError(422, "error.uploadEmpty");
      if (isZip) await this.checkZip(part, file);
      else await readHeader(part, this.format);
      if (await stat(target).catch(() => null)) throw new BackupError(409, "error.exists");
      await rename(part, target);
    } catch (e) {
      await rm(part, { force: true }).catch(() => {});
      if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new BackupError(409, "error.busy");
      throw e;
    }
    this.record("backup.uploaded", actor, { name: file, bytes: written });
    const entry = (await this.restorable()).find((x) =>
      isZip ? x.zip?.file === file : !x.zip && x.name === this.nameOf(file),
    );
    if (!entry) throw new BackupError(404, "error.notFound");
    return entry;
  }

  /** Is there exactly one readable backup in this ZIP? */
  private async checkZip(path: string, fileName: string) {
    const found = await lookIntoZip(path, fileName, this.format);
    if (!found) throw new BackupError(422, "format.notBackup");
    if (found.problem) throw new BackupError(422, found.problem.key, found.problem.values);
    await readHeader(found.location!, this.format);
  }

  /** The metadata file unchanged, for download. */
  async metadataFile(name: string): Promise<{ content: Buffer; filename: string }> {
    this.path(name);
    const content = await readFile(join(this.folder, `${name}.json`)).catch(() => null);
    if (!content) throw new BackupError(404, "error.metadataMissing");
    return { content, filename: `${name}.json` };
  }

  /** Change "What for?" later; empty removes it. */
  async setReason(name: string, input: unknown, actor: Actor | null): Promise<string | null> {
    const reason = cleanReason(input);
    this.path(name);
    const file = join(this.folder, `${name}.json`);
    const content = await readFile(file, "utf8").catch(() => null);
    if (!content) throw new BackupError(404, "error.metadataMissing");
    const change = ({ reason: _before, ...m }: Metadata): Metadata =>
      reason ? { ...m, reason } : m;
    const next = changeMetadata(content, `${name}${this.format.extension}`, change, this.format);
    if (!next) throw new BackupError(404, "error.metadataMissing");
    const part = join(this.folder, `.${name}.json.part`);
    await writeFile(part, next, { mode: 0o600 });
    await rename(part, file);
    this.record("backup.reason_changed", actor, { name });
    return reason;
  }

  /* ---------- Check ---------- */

  private async rememberCheck(name: string, r: CheckResult) {
    const all = (await this.settings.get<Record<string, CheckResult>>(KEYS.checks)) ?? {};
    await this.settings.set(KEYS.checks, { ...all, [name]: r });
  }

  /**
   * Check a backup in the background: checksum against the metadata, then decrypt the whole archive with the
   * current key (GCM tag). `finished` resolves with the result.
   */
  check(name: string, actor: Actor | null): { run: Run; finished: Promise<CheckResult | null> } {
    const file = this.path(name);
    const run = this.occupy("check", { key: "run.check", values: { name } });
    const finished = (async () => {
      let lock = NO_LOCK;
      try {
        lock = await this.lock();
        const s = await stat(file).catch(() => null);
        const z = s ? null : (await this.inZips()).find((x) => x.name === name);
        if (z?.zip?.problem) throw new BackupError(422, z.zip.problem.key, z.zip.problem.values);
        if (!s && !z) throw new BackupError(404, "error.notFound");
        const p = z?.zip?.location ?? file;
        const m = z ? z.metadata : await this.metadataOf(name);
        run.step = { key: "step.checksum" };
        run.total = s?.size ?? z!.bytes;
        const sha = await sha256Of(p, (n) => {
          run.bytes = n;
        });
        const checksum: CheckResult["checksum"] = !m?.sha256
          ? "missing"
          : sha === m.sha256
            ? "ok"
            : "changed";
        let decrypt: CheckResult["decrypt"] = "skipped";
        const k = await this.key();
        const { header } = await readHeader(p, this.format);
        if (k && k.fingerprint === header.fingerprint && checksum !== "changed") {
          run.step = { key: "step.decrypt" };
          run.bytes = 0;
          try {
            const progress = (n: number) => (run.bytes = n);
            const archiveKey = deriveKey(k.key, this.format);
            for await (const _ of readArchive(p, archiveKey, progress, this.format)) {
              /* read everything: the GCM tag is checked at the end */
            }
            decrypt = "ok";
          } catch {
            decrypt = "failed";
          }
        }
        const result: CheckResult = {
          at: iso(this.now()),
          ok: checksum !== "changed" && decrypt !== "failed",
          checksum,
          decrypt,
        };
        await this.rememberCheck(name, result);
        this.record("backup.checked", actor, { name, ok: result.ok, checksum, decrypt });
        run.result = result;
        run.status = "done";
        return result;
      } catch (e) {
        run.error = messageOf(e);
        run.status = "failed";
        return null;
      } finally {
        run.ended = iso(this.now());
        run.step = { key: "step.finished" };
        await lock.release().catch(() => {});
      }
    })();
    return { run: { ...run }, finished };
  }

  /* ---------- Create ---------- */

  /**
   * Starts a backup in the background. `finished` resolves at the end of the run with the metadata, or null when it
   * failed (the reason is in the run and in the status). `held`: the lock of the caller, released at the end.
   */
  async create(
    kind: Kind,
    actor: Actor | null,
    extras: { reason?: unknown; caughtUp?: boolean } = {},
    held: HeldLock | null = null,
  ): Promise<{ run: Run; finished: Promise<Metadata | null> }> {
    let lock = held;
    try {
      const reason = kind === "manual" ? cleanReason(extras.reason) : null;
      const k = await this.prepare(kind);
      if (this.running()) throw new BackupError(409, "error.busy", {}, { run: this.run!.title });
      lock ??= await this.lock();
      const title = { key: `run.${kind}` as "run.manual" };
      const run = this.occupy("backup", title, kind === "before-restore");
      const finished = this.execute(run, kind, actor, k, {
        ...(reason ? { reason } : {}),
        caughtUp: extras.caughtUp === true,
      }).finally(() => lock?.release().catch(() => {}));
      return { run: { ...run }, finished };
    } catch (e) {
      await lock?.release().catch(() => {});
      throw e;
    }
  }

  /** Is there a key, a folder and enough space for a backup? Otherwise report it and throw. */
  private async prepare(kind: Kind): Promise<{ key: Buffer; fingerprint: string }> {
    const k = await this.key();
    if (!k) {
      this.record("backup.failed", null, { kind, reason: "error.noKey", cause: "key" });
      throw new BackupError(409, "error.noKey");
    }
    const plan = await this.plan();
    await mkdir(this.folder, { recursive: true });
    const f = await this.freeBytes();
    if (f) {
      const minimum = plan.minimumFreeGB * GB;
      // Will the space probably not last? Rather skip and report than fill the disk.
      const estimated = f.free < minimum ? 0 : await this.estimatedSize();
      if (f.free < minimum || f.free - estimated < minimum) {
        const values = {
          free: (f.free / GB).toFixed(1),
          estimated: (estimated / GB).toFixed(1),
          minimum: plan.minimumFreeGB,
        };
        const error = new BackupError(
          507,
          f.free < minimum ? "error.tooLittleSpace" : "error.spaceWillNotLast",
          values,
        );
        await this.rememberFailure(kind, error.toMessage(), "space");
        throw error;
      }
    }
    return k;
  }

  private async rememberFailure(kind: Kind, reason: Message, cause: FailureCause) {
    const f: FailureState = { at: iso(this.now()), kind, reason };
    await this.settings.set(KEYS.lastError, f);
    this.record("backup.failed", null, { kind, reason: reason.key, cause });
  }

  private async freeName(kind: Kind): Promise<string> {
    const t = localTime(this.now(), this.options.timeZone);
    const base = `${t.date}_${t.time.replace(":", "")}-${this.format.kinds[kind]}`;
    for (let i = 1; ; i++) {
      const name = i === 1 ? base : `${base}-${i}`;
      if (!(await stat(join(this.folder, `${name}${this.format.extension}`)).catch(() => null)))
        return name;
    }
  }

  /**
   * The run changes exactly once from "running" to "done" or "failed" – only after the off-site hook and retention
   * are through. Everything after `occupy()` is inside the `try`.
   */
  private async execute(
    run: Run,
    kind: Kind,
    actor: Actor | null,
    k: { key: Buffer; fingerprint: string },
    extra: { reason?: string; caughtUp: boolean },
  ): Promise<Metadata | null> {
    const start = this.now();
    const partial: string[] = [];
    const dumps: SourceDump[] = [];
    let done: Metadata | null = null;
    try {
      const name = await this.freeName(kind);
      const part = join(this.folder, `.${name}${this.format.extension}.part`);
      partial.push(part, join(this.folder, `.${name}.json.part`));
      this.record("backup.started", actor, {
        name,
        kind,
        ...(extra.caughtUp ? { caughtUp: true } : {}),
      });
      const versions = await this.versions();
      const sizes = await this.sourceSizes();
      run.total = Object.values(sizes).reduce((a, b) => a + b, 0);
      // Same point in time: every source takes its snapshot before the first item is written.
      const tempDir = join(this.folder, ".tmp");
      for (const s of this.sources) {
        run.step = { key: "step.snapshot", values: { source: s.name } };
        dumps.push(await s.dump({ tempDir }));
      }
      const summaries: SourceSummary[] = this.sources.map((s, i) => ({
        name: s.name,
        info: dumps[i]!.info ?? {},
        counts: { ...dumps[i]!.counts },
        bytes: 0,
      }));
      const sources = this.sources;
      const created = iso(start);
      const checkWord = await this.options.keys?.sealedCheckWord().catch(() => null);
      async function* entries(): AsyncGenerator<Entry> {
        yield {
          kind: "M",
          head: {
            format: 1,
            created,
            kind,
            versions,
            sources: summaries.map((s) => ({ name: s.name, info: s.info, counts: s.counts })),
            ...(extra.reason ? { reason: extra.reason } : {}),
            ...(checkWord ? { checkWord } : {}),
          },
        };
        const items: Record<string, number> = {};
        for (let i = 0; i < sources.length; i++) {
          const summary = summaries[i]!;
          run.step = { key: "step.source", values: { source: summary.name } };
          let n = 0;
          for await (const item of dumps[i]!.items) {
            if (!(typeof item.path === "string" && item.path && !item.path.includes("..")))
              throw new BackupError(422, "error.invalidItemPath", { source: summary.name });
            n++;
            const data = Buffer.isBuffer(item.data) ? [item.data] : item.data;
            yield {
              kind: "D",
              head: {
                source: summary.name,
                path: item.path,
                ...item.facts,
                ...(item.size !== undefined ? { size: item.size } : {}),
              },
              data: (async function* () {
                for await (const c of data) {
                  const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
                  summary.bytes += b.length;
                  yield b;
                }
              })(),
            };
          }
          items[summary.name] = n;
          Object.assign(summary.counts, dumps[i]!.counts);
          summary.counts.items = n;
        }
        yield { kind: "E", head: { items } };
      }
      const written = await writeArchive(
        part,
        deriveKey(k.key, this.format),
        k.fingerprint,
        entries(),
        (n) => {
          run.bytes = n;
        },
        this.format,
      );
      run.step = { key: "step.finishing" };
      const end = this.now();
      const metadata: Metadata = {
        format: 1,
        file: `${name}${this.format.extension}`,
        versions,
        kind,
        startedBy: actor ? "person" : "schedule",
        start: created,
        end: iso(end),
        durationSeconds: Math.round((end - start) / 1000),
        sources: summaries,
        sizes: {
          sourcesBytes: summaries.reduce((a, s) => a + s.bytes, 0),
          archiveBytes: written.bytes,
        },
        encryption: { method: "AES-256-GCM", fingerprint: k.fingerprint },
        sha256: written.sha256,
        crc32: written.crc32,
        ...(extra.reason ? { reason: extra.reason } : {}),
        ...(extra.caughtUp ? { caughtUp: true } : {}),
      };
      await writeFile(
        join(this.folder, `.${name}.json.part`),
        writeMetadata(metadata, this.format),
        {
          mode: 0o600,
        },
      );
      await rename(part, join(this.folder, `${name}${this.format.extension}`));
      await rename(join(this.folder, `.${name}.json.part`), join(this.folder, `${name}.json`));
      // Off-site copy (later): the local backup is complete whatever happens there.
      if (this.options.offsite)
        await this.options.offsite
          .backupCreated(name, metadata)
          .catch((e: Error) =>
            this.record("backup.offsite_failed", null, { name, error: e.message }),
          );
      if (kind === "automatic") await this.cleanUp();
      done = metadata;
      this.record("backup.finished", actor, {
        name,
        kind,
        bytes: written.bytes,
        seconds: metadata.durationSeconds,
      });
    } catch (e) {
      for (const p of partial) await rm(p, { force: true }).catch(() => {});
      run.error = messageOf(e);
      await this.rememberFailure(kind, run.error, causeOf(e)).catch(() => {});
    } finally {
      for (const d of dumps) await d.release?.().catch(() => {});
    }
    run.ended = iso(this.now());
    run.step = { key: done ? "step.finished" : "step.aborted" };
    if (done) run.result = done;
    run.status = done ? "done" : "failed";
    return done;
  }

  async versions(): Promise<Record<string, string>> {
    const own = (await this.options.versions?.().catch(() => ({}))) ?? {};
    return { node: process.versions.node, platform: process.platform, arch: process.arch, ...own };
  }

  /**
   * Retention: remove older automatic backups – or all but the newest ("keep only the newest locally", only while
   * the off-site copy works). Backups made by hand stay until someone deletes them. One that cannot be deleted stays
   * too and is in the log; the next run tries again.
   */
  async cleanUp(): Promise<string[]> {
    const plan = await this.plan();
    const list = await this.list();
    const auto = list
      .filter((x) => x.metadata?.kind === "automatic")
      .map((x) => ({ name: x.name, start: x.metadata!.start }));
    const onlyNewest = plan.keepOnlyNewest && (await this.keepOnlyNewestPossible());
    const stays = onlyNewest
      ? new Set(
          [...auto]
            .sort((x, y) => y.start.localeCompare(x.start))
            .slice(0, 1)
            .map((x) => x.name),
        )
      : keep(auto, plan.retention, this.options.timeZone);
    const now = this.now();
    const gone: string[] = [];
    const locked: string[] = [];
    for (const x of auto) {
      if (stays.has(x.name)) continue;
      // A backup whose off-site copy is still on its way stays (at most 2 days).
      const travelling =
        now - Date.parse(x.start) < TOO_OLD_DAYS * DAY_MS &&
        (await this.options.offsite?.inTransit?.(x.name).catch(() => false));
      if (travelling) continue;
      try {
        await rm(join(this.folder, `${x.name}${this.format.extension}`), { force: true });
        await rm(join(this.folder, `${x.name}.json`), { force: true });
        gone.push(x.name);
      } catch {
        // Write-once storage or a missing right: the new backup is complete all the same, the old one stays.
        locked.push(x.name);
      }
    }
    if (locked.length) this.record("backup.retention_failed", null, { names: locked });
    await this.forget(gone);
    await this.tellRemoved(list, gone, "retention");
    if (gone.length) this.record("backup.retention_removed", null, { names: gone });
    return gone;
  }

  /* ---------- State and notices ---------- */

  async status() {
    const list = await this.list();
    const last = list.find((x) => x.metadata)?.metadata ?? null;
    const failure = await this.settings.get<FailureState>(KEYS.lastError);
    const now = this.now();
    const plan = await this.plan();
    const limit = TOO_OLD_DAYS * DAY_MS;
    const k = await this.key();
    const possible = await this.keepOnlyNewestPossible();
    return {
      last: last ? { name: this.nameOf(last.file), end: last.end, kind: last.kind } : null,
      failure: failure && (!last || failure.at > last.end) ? failure : null,
      /** Last successful one older than 2 days – or none yet although the schedule has been on for 2 days. */
      tooOld: last
        ? now - Date.parse(last.end) > limit
        : !!(plan.active && plan.activeSince && now - Date.parse(plan.activeSince) > limit),
      planActive: plan.active,
      emergencySheet: await this.options.emergencySheetDownloaded().catch(() => false),
      key: !!k,
      /** Backups with another fingerprint need an earlier emergency sheet. */
      fingerprint: k?.fingerprint ?? null,
      location: await this.location(),
      test: await this.testLight(list.length > 0),
      keepOnlyNewest: {
        set: plan.keepOnlyNewest,
        possible,
        effective: plan.keepOnlyNewest && possible,
      },
    };
  }

  /** Traffic light of the test restore: green ≤ 8 days successful, yellow older or never, red failed. */
  async testLight(haveBackups: boolean): Promise<{
    light: "green" | "yellow" | "red" | null;
    last: (TestResult & { name: string }) | null;
    plan: TestPlan;
  }> {
    const last = await this.settings.get<TestResult & { name: string }>(KEYS.testLast);
    const plan = await this.testPlan();
    if (!haveBackups && !last) return { light: null, last: null, plan };
    const light = !last
      ? "yellow"
      : !last.ok
        ? "red"
        : this.now() - Date.parse(last.at) > TEST_DAYS * DAY_MS
          ? "yellow"
          : "green";
    return { light, last, plan };
  }

  /** Once per incident a notice to all admins: failed backup, or the last one too old (schedule on). */
  async notify(): Promise<string | null> {
    const s = await this.status();
    if (s.failure) {
      const r = s.failure.reason;
      return this.notifyOnce(KEYS.notified, `failure:${s.failure.at}`, {
        kind: "backup-failed",
        subject: localized("notice.failedSubject"),
        body: {
          en: text("en", "notice.failedBody", {
            at: s.failure.at,
            reason: text("en", r.key, r.values),
          }),
          de: text("de", "notice.failedBody", {
            at: s.failure.at,
            reason: text("de", r.key, r.values),
          }),
        },
      });
    }
    if (s.planActive && s.tooOld)
      return this.notifyOnce(KEYS.notified, `old:${s.last?.end ?? "never"}`, {
        kind: "backup-too-old",
        subject: localized("notice.tooOldSubject"),
        body: s.last
          ? localized("notice.tooOldBody", { at: s.last.end, days: TOO_OLD_DAYS })
          : localized("notice.neverBody"),
      });
    return null;
  }

  async notifyOnce(key: string, incident: string, notice: AdminNotice): Promise<string | null> {
    if ((await this.settings.get<string>(key)) === incident) return null;
    await this.settings.set(key, incident);
    this.record("backup.admins_notified", null, { kind: notice.kind });
    try {
      await this.options.notifyAdmins?.(notice);
    } catch {
      /* e-mail not sent: the notice stays in the Workbench */
    }
    return incident;
  }

  /* ---------- Schedule ---------- */

  /** Was there a backup (of any kind) that began at most 60 minutes ago? */
  async recentlyBackedUp(): Promise<boolean> {
    const limit = this.now() - CATCH_UP_BLOCK_MS;
    return (await this.list()).some((x) => Date.parse(x.metadata?.start ?? "") >= limit);
  }

  /** Every minute: start a due automatic backup, report problems, start a due test restore. */
  async tick(): Promise<"started" | "nothing"> {
    let started: "started" | "nothing" = "nothing";
    const plan = await this.plan();
    if (
      plan.active &&
      !this.options.maintenanceActive?.() &&
      !this.running() &&
      !this.restorer.busy()
    ) {
      const rhythm = {
        time: plan.time,
        on: (day: string) => plan.frequency === "daily" || weekdayOf(day) === plan.weekday,
      };
      const due = await this.takeDue(KEYS.lastAuto, rhythm);
      if (due) started = await this.runAutomatic(due.day, plan.time, due.lock);
    }
    if (started === "nothing") {
      await this.notify().catch(() => null);
      await this.restorer.tick().catch(() => "nothing");
    }
    return started;
  }

  /** The automatic backup of a due day; catching up is skipped when a backup began in the last 60 minutes. */
  private async runAutomatic(
    day: string,
    time: string,
    lock: HeldLock,
  ): Promise<"started" | "nothing"> {
    const caughtUp = isCaughtUp(day, localTime(this.now(), this.options.timeZone), time);
    if (caughtUp && (await this.recentlyBackedUp())) {
      await lock.release();
      return "nothing";
    }
    try {
      const { finished } = await this.create("automatic", null, { caughtUp }, lock);
      void finished.then(() => this.notify()).catch(() => {});
      return "started";
    } catch {
      /* remembered as failure where it matters (space); reported by `tick` */
      return "nothing";
    }
  }

  /** After a restart: remove half-written backups and staging folders of aborted runs. */
  async removeLeftovers() {
    // Another process at work: what lies there may be its own.
    const lock = await this.lock().catch(() => null);
    if (!lock) return;
    try {
      await this.removeLeftoversNow();
    } finally {
      await lock.release().catch(() => {});
    }
  }

  private async removeLeftoversNow() {
    const names = await readdir(this.folder).catch(() => [] as string[]);
    const half = `${this.format.extension}.part`;
    for (const n of names)
      if (n.startsWith(".") && n.endsWith(half)) {
        const name = n.slice(1, -half.length);
        this.record("backup.aborted", null, { name, kind: kindFromName(name, this.format) });
      }
    for (const n of names)
      if (
        n.startsWith(".") &&
        (n.endsWith(".part") || n.endsWith(".upload") || n.startsWith(".restore-") || n === ".tmp")
      )
        await rm(join(this.folder, n), { recursive: true, force: true });
    await this.restorer.removeLeftovers();
    for (const n of names)
      if (!n.startsWith(".") && n.endsWith(".json"))
        await this.nameNobody(n.slice(0, -5)).catch(() => {});
  }

  /** Metadata written by an earlier version: "person" instead of who started the backup. */
  private async nameNobody(name: string) {
    if (!NAME.test(name)) return;
    const file = join(this.folder, `${name}.json`);
    const content = await readFile(file, "utf8");
    const archive = `${name}${this.format.extension}`;
    if (!readMetadata(content, archive, this.format)?.startedBy?.includes("@")) return;
    const change = (m: Metadata): Metadata => ({ ...m, startedBy: "person" });
    const next = changeMetadata(content, archive, change, this.format)!;
    const part = join(this.folder, `.${name}.json.part`);
    await writeFile(part, next, { mode: 0o600 });
    await rename(part, file);
  }

  /** Start the scheduler: look every `ms` (default one minute). */
  start(ms = 60_000) {
    this.stop();
    void this.removeLeftovers();
    const tick = () => void this.tick().catch(() => {});
    this.timer = setInterval(tick, ms);
    this.timer.unref?.();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
