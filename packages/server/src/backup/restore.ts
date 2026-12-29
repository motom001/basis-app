// From Ablago (motom001/dms), server/src/sicherung/wiederherstellung.ts, wiederherstellung-basis.ts, wiederherstellung-ausfuehren.ts, wiederherstellung-einspielen.ts, wiederherstellung-hilfen.ts, betriebsangaben.ts.
/**
 * Restoring a backup and the test restore.
 *
 * Switch safely: every source is first restored into a staging folder. Only when everything is read and checked
 * (checksum, GCM tag at the end of the archive, item counts, each source's own check) are the sources put in place,
 * one after the other; if one fails, the ones before are undone. If anything aborts earlier, the current state stays
 * unchanged. The test restore reads and checks the same way, never puts anything in place and cleans up.
 */
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat, statfs } from "node:fs/promises";
import { once } from "node:events";
import { dirname, join } from "node:path";
import type { Writable } from "node:stream";
import type { Backups } from "./backups.js";
import {
  deriveKey,
  fingerprint,
  keyFromText,
  readArchive,
  partOf,
  readHeader,
  sha256Of,
  type Location,
} from "./format.js";
import type { BackupFormat } from "./file-format.js";
import {
  BackupError,
  localized,
  messageOf,
  type Actor,
  type HeldLock,
  type Message,
  type RestoreKeyChoice,
  type RestoreKeyOutcome,
} from "./ports.js";
import {
  KEYS,
  OPERATING_KEYS,
  type Kind,
  type ListEntry,
  type Metadata,
  type SourceSummary,
  type TestResult,
} from "./plan.js";
import {
  isSafePath,
  type BackupSource,
  type ReceivedItem,
  type RestoreHandle,
  type StagedSource,
} from "./sources.js";
import { text } from "./texts.js";
import { dueUntil, localTime, weekdayOf } from "./time.js";

/** Extra space a restore needs beyond the data itself. */
const SPACE_RESERVE = 50 * 1024 * 1024;

export type StepName =
  | "before"
  | "checksum"
  | "decrypt"
  | "verify"
  | "switch"
  | "cleanUp"
  /** Key handling after the switch (#202). */
  | "key";
export type StepStatus = "open" | "running" | "ok" | "failed" | "note" | "skipped";
export interface Step {
  name: StepName;
  status: StepStatus;
  info?: Message;
}

export interface RestoreRun {
  kind: "restore" | "test";
  backup: string;
  by: string;
  status: "running" | "done" | "failed";
  steps: Step[];
  bytes: number;
  total: number;
  started: string;
  ended?: string;
  error?: Message;
  /** The backup of the current state before failed: the UI asks "restore anyway without a backup?". */
  beforeFailed?: boolean;
  /** Without a backup of the current state (chosen). */
  withoutBefore?: boolean;
  /** A test restore that went well, only its result could not be saved (reason in `error`). */
  resultNotSaved?: boolean;
  result?: RestoreSummary;
}

export interface RestoreSummary {
  backup: string;
  at: string;
  by: string;
  /** Fingerprint of the key the backup was made with: if it differs from the app's, the app takes that key over. */
  keyFingerprint: string;
  /** Where a source kept its previous state (no backup of the current state was made). */
  kept: Record<string, string>;
  notes: Message[];
  /** The key step (#202): which key is in place now and whether every encrypted value is readable. */
  encryption?: RestoreKeyOutcome;
  /** The key step failed after the data was put in place (#202). */
  encryptionError?: Message;
}

export interface Comparison {
  name: string;
  metadata: Metadata | null;
  /** Versions then and now. */
  versions: Array<{ what: string; then: string; now: string; same: boolean }>;
  problems: Message[];
  notes: Message[];
  /** Not readable without the key from the emergency sheet. */
  needsKey: boolean;
}

const iso = (ms: number) => new Date(ms).toISOString();

/** The manifest at the start of an archive: decrypts only the first entry. */
async function readManifest(
  at: Location,
  key: Buffer,
  format: BackupFormat,
): Promise<Record<string, unknown>> {
  const it = readArchive(at, deriveKey(key, format), undefined, format)[Symbol.asyncIterator]();
  try {
    const first = await it.next();
    if (first.done || first.value.kind !== "M") throw new BackupError(422, "format.noManifest");
    return first.value.head;
  } finally {
    await it.return?.(undefined);
  }
}

/** Metadata built from the manifest, when only the archive is there (no `.json` next to it). */
function metadataFromManifest(
  entry: ListEntry,
  head: Record<string, unknown>,
  fp: string,
  extension: string,
): Metadata {
  const sources = Array.isArray(head.sources)
    ? (head.sources as Array<Partial<SourceSummary>>).map((s) => ({
        name: String(s.name ?? ""),
        info: (s.info ?? {}) as Record<string, unknown>,
        counts: (s.counts ?? {}) as Record<string, number>,
        bytes: 0,
      }))
    : [];
  const created = typeof head.created === "string" ? head.created : "";
  return {
    format: 1,
    file: `${entry.name}${extension}`,
    versions: (head.versions ?? {}) as Record<string, string>,
    kind: (["manual", "automatic", "before-restore"].includes(String(head.kind))
      ? head.kind
      : "manual") as Kind,
    startedBy: "–",
    start: created,
    end: created,
    durationSeconds: 0,
    sources,
    sizes: { sourcesBytes: 0, archiveBytes: entry.bytes },
    encryption: { method: "AES-256-GCM", fingerprint: fp },
    sha256: "",
    ...(typeof head.reason === "string" && head.reason ? { reason: head.reason.slice(0, 80) } : {}),
  };
}

export class Restorer {
  private run: RestoreRun | null = null;
  /** Occupied from the first check of a start on – prevents two runs at the same time. */
  private occupied = false;

  constructor(private readonly b: Backups) {}

  currentRun(): RestoreRun | null {
    return this.run ? structuredClone(this.run) : null;
  }
  busy() {
    return this.occupied || this.run?.status === "running";
  }

  /** Occupy synchronously, before any await – otherwise two starts could slip through. */
  private occupy() {
    if (this.busy() || this.b.running()) throw new BackupError(409, "restore.busy");
    this.occupied = true;
  }

  /** Free again, for this process and for the others. */
  private async free(lock: HeldLock | null) {
    await lock?.release().catch(() => {});
    this.occupied = false;
  }

  /* ---------- Key and comparison ---------- */

  /** The key for a backup: typed in from the emergency sheet, or the app's own when the fingerprint matches. */
  private async keyFor(fp: string, keyText?: string): Promise<Buffer> {
    if (keyText?.trim()) {
      const k = keyFromText(keyText);
      if (!k) throw new BackupError(422, "restore.keyInvalid");
      if (fingerprint(k) !== fp)
        throw new BackupError(422, "restore.keyMismatch", { given: fingerprint(k), needed: fp });
      return k;
    }
    const own = await this.b.key();
    if (own && own.fingerprint === fp) return own.key;
    throw new BackupError(422, "restore.keyNeeded", { fingerprint: fp }, { needsKey: true });
  }

  private async entry(name: string): Promise<ListEntry> {
    this.b.path(name);
    const e = (await this.b.restorable()).find((x) => x.name === name);
    if (!e) throw new BackupError(404, "error.notFound");
    return e;
  }

  /** Where a backup lies: its own file or its place in a ZIP. */
  private at(e: ListEntry): Location {
    if (e.zip?.problem) throw new BackupError(422, e.zip.problem.key, e.zip.problem.values);
    return e.zip?.location ?? this.b.path(e.name);
  }

  /** Metadata of a backup: from its `.json`, otherwise from the manifest inside (needs the key). */
  private async metadata(e: ListEntry, keyText?: string): Promise<Metadata> {
    if (e.metadata) return e.metadata;
    const { header } = await readHeader(this.at(e), this.b.format);
    const k = await this.keyFor(header.fingerprint, keyText);
    return metadataFromManifest(
      e,
      await readManifest(this.at(e), k, this.b.format),
      header.fingerprint,
      this.b.format.extension,
    );
  }

  /** What the backup was made with and what runs today; problems that prevent a restore. */
  async compare(name: string, keyText?: string): Promise<Comparison> {
    const e = await this.entry(name);
    const problems: Message[] = [];
    const notes: Message[] = [];
    let m: Metadata | null = null;
    let needsKey = false;
    try {
      const { header } = await readHeader(this.at(e), this.b.format);
      if (e.metadata && header.fingerprint !== e.metadata.encryption.fingerprint)
        problems.push({ key: "restore.fileAndMetadataDiffer" });
      m = await this.metadata(e, keyText);
      await this.keyFor(m.encryption.fingerprint, keyText);
    } catch (x) {
      if (x instanceof BackupError && x.key === "restore.keyNeeded") {
        needsKey = true;
        notes.push(x.toMessage());
      } else problems.push(messageOf(x));
    }
    if (!e.metadata) notes.push({ key: "restore.onlyArchive" });
    const now = await this.b.versions();
    const then = m?.versions ?? {};
    const versions = [...new Set([...Object.keys(then), ...Object.keys(now)])].map((what) => ({
      what,
      // oxlint-disable-next-line unicorn/no-thenable -- a plain field "then" (version then and now), not a promise
      then: then[what] ?? "–",
      now: now[what] ?? "–",
      same: then[what] === now[what],
    }));
    if (m) {
      const known = new Set(this.b.sources.map((s) => s.name));
      for (const s of m.sources)
        if (!known.has(s.name))
          problems.push({ key: "restore.unknownSource", values: { source: s.name } });
      const inBackup = new Set(m.sources.map((s) => s.name));
      for (const s of this.b.sources)
        if (!inBackup.has(s.name))
          notes.push({ key: "restore.sourceNotInBackup", values: { source: s.name } });
    }
    return { name, metadata: m, versions, problems, notes, needsKey };
  }

  /* ---------- Start ---------- */

  /**
   * Restore a backup. On the running system (`fresh` false, the default) only with `confirmed: true`; maintenance
   * mode is switched on through the port, and the current state is backed up first unless `backupFirst` is false.
   * On a new machine (`fresh: true`, e.g. from the app's setup after its own setup code) neither happens.
   */
  async restore(
    input: {
      name?: unknown;
      key?: unknown;
      confirmed?: unknown;
      backupFirst?: unknown;
      /** With another key (#202): `adopt` its key or `reencrypt` to the current one; default see `keyChoiceFor`. */
      keyChoice?: unknown;
    },
    actor: Actor | null,
    options: { fresh?: boolean } = {},
  ): Promise<{ run: RestoreRun; finished: Promise<boolean> }> {
    this.occupy();
    let lock: HeldLock | null = null;
    try {
      lock = await this.b.lock();
      const name = String(input.name ?? "");
      const keyText = typeof input.key === "string" ? input.key : undefined;
      const fresh = options.fresh === true;
      const c = await this.compare(name, keyText);
      if (c.problems.length)
        throw new BackupError(
          422,
          "restore.problems",
          { count: c.problems.length },
          { problems: c.problems },
        );
      if (!c.metadata)
        throw new BackupError(422, "restore.keyNeeded", { fingerprint: "?" }, { needsKey: true });
      if (!fresh && input.confirmed !== true) throw new BackupError(422, "restore.confirm");
      const m = c.metadata;
      const k = await this.keyFor(m.encryption.fingerprint, keyText);
      // A key from the emergency sheet: also its check word, before anything is touched (#202).
      if (keyText?.trim()) await this.checkWordOf(this.at(await this.entry(name)), k);
      const keyChoice = await this.keyChoiceFor(m.encryption.fingerprint, input.keyChoice);
      await this.checkSpace(m);
      const by = actor?.email ?? "setup";
      let before: { finished: Promise<Metadata | null> } | "without" | null = null;
      let switchedOn = false;
      if (!fresh && this.b.options.setMaintenance && !this.b.options.maintenanceActive?.()) {
        await this.b.options.setMaintenance(true);
        switchedOn = true;
      }
      try {
        if (!fresh)
          before = input.backupFirst === false ? "without" : await this.startBefore(actor);
      } catch (x) {
        if (switchedOn) await this.b.options.setMaintenance?.(false).catch(() => {});
        throw x;
      }
      const run = this.newRun("restore", name, by, [
        ...(fresh ? [] : (["before"] as StepName[])),
        "checksum",
        "decrypt",
        "verify",
        "switch",
        ...(this.b.options.keys ? (["key"] as StepName[]) : []),
      ]);
      if (before === "without") run.withoutBefore = true;
      this.b.record("backup.restore_started", actor, {
        name,
        fresh,
        ...(fresh ? {} : { backupFirst: before !== "without" }),
      });
      const finished = this.execute(
        run,
        m,
        this.at(await this.entry(name)),
        k,
        "restore",
        before,
        actor,
        switchedOn,
        keyChoice,
      ).finally(() => this.free(lock));
      return { run: this.currentRun()!, finished };
    } catch (x) {
      await this.free(lock);
      throw x;
    }
  }

  /** Backup of the current state before; if even its start fails, the UI asks "restore anyway without?". */
  private async startBefore(
    actor: Actor | null,
  ): Promise<{ finished: Promise<Metadata | null> } | null> {
    if (!(await this.b.key())) return null;
    try {
      const { finished } = await this.b.create(
        "before-restore",
        actor,
        {},
        { release: async () => {} },
      );
      return { finished };
    } catch (x) {
      throw new BackupError(
        x instanceof BackupError ? x.status : 409,
        "restore.beforeFailed",
        { reason: text("en", messageOf(x).key, messageOf(x).values) },
        { beforeFailed: true, reason: messageOf(x) },
      );
    }
  }

  /** Where the items of a source go until they are put in place: next to its data. */
  private stagingPlace(source: BackupSource) {
    return source.path ? dirname(source.path) : this.b.folder;
  }

  /** Is there room where the data goes? Sources on the same disk count together. */
  private async checkSpace(m: Metadata) {
    const disks = new Map<number, { place: string; bytes: number }>();
    for (const { name, bytes } of m.sources) {
      const source = this.b.sources.find((s) => s.name === name);
      // Taken in as it is read and no path: it lies elsewhere, e.g. in a database server.
      if (!source || (source.receive && !source.path)) continue;
      const place = this.stagingPlace(source);
      const disk = (await stat(place).catch(() => null))?.dev;
      if (disk === undefined) continue;
      disks.set(disk, { place, bytes: (disks.get(disk)?.bytes ?? 0) + bytes });
    }
    for (const { place, bytes } of disks.values()) {
      const f = await statfs(place).catch(() => null);
      if (!f) continue;
      const free = f.bavail * f.bsize;
      const need = bytes * 1.05 + SPACE_RESERVE;
      if (free < need)
        throw new BackupError(507, "restore.tooLittleSpace", {
          free: (free / 1024 ** 3).toFixed(1),
          need: (need / 1024 ** 3).toFixed(1),
        });
    }
  }

  /**
   * Test restore: like a restore, but never put in place; cleans up afterwards. `held`: the lock of the caller,
   * released at the end.
   */
  async startTest(
    name: string | null,
    actor: Actor | null,
    held: HeldLock | null = null,
  ): Promise<{ run: RestoreRun; finished: Promise<boolean> }> {
    this.occupy();
    let lock = held;
    try {
      lock ??= await this.b.lock();
      const list = name ? await this.b.restorable() : await this.b.list();
      const target = name ? list.find((x) => x.name === name) : list[0];
      if (!target) throw new BackupError(404, name ? "error.notFound" : "restore.noBackupYet");
      const by = actor?.email ?? "schedule";
      const run = this.newRun("test", target.name, by, [
        "checksum",
        "decrypt",
        "verify",
        "cleanUp",
      ]);
      this.b.record("backup.test_started", actor, { name: target.name });
      const finished = (async () => {
        let m: Metadata;
        let k: Buffer;
        let at: Location;
        try {
          at = this.at(target);
          m = await this.metadata(target);
          k = await this.keyFor(m.encryption.fingerprint);
        } catch (x) {
          const reason = messageOf(x);
          await this.rememberTest(target.name, false, reason).catch(() => {});
          this.fail(run, "checksum", reason);
          return false;
        }
        return this.execute(run, m, at, k, "test", null, actor, false);
      })().finally(() => this.free(lock));
      return { run: this.currentRun()!, finished };
    } catch (x) {
      await this.free(lock);
      throw x;
    }
  }

  /** Every minute (from `Backups.tick`): start a due test restore (default Sunday 04:00). */
  async tick(): Promise<"started" | "nothing"> {
    const plan = await this.b.testPlan();
    if (!plan.active || this.b.options.maintenanceActive?.() || this.busy() || this.b.running())
      return "nothing";
    const rhythm = { time: plan.time, on: (day: string) => weekdayOf(day) === plan.weekday };
    const due = await this.b.takeDue(KEYS.lastTestRun, rhythm);
    if (!due) return "nothing";
    if (!(await this.b.list()).length || !(await this.b.enoughSpace())) {
      await due.lock.release();
      return "nothing";
    }
    try {
      await this.startTest(null, null, due.lock);
      return "started";
    } catch {
      return "nothing";
    }
  }

  /** After a restart: staging folders of aborted runs. */
  async removeLeftovers() {
    for (const s of this.b.sources) await s.removeLeftovers?.().catch(() => {});
    const places = new Set([this.b.folder, ...this.b.sources.map((s) => this.stagingPlace(s))]);
    for (const dir of places)
      for (const n of await readdir(dir).catch(() => [] as string[]))
        if (n.startsWith(".restore-")) await rm(join(dir, n), { recursive: true, force: true });
  }

  /* ---------- Run and steps ---------- */

  private newRun(
    kind: RestoreRun["kind"],
    backup: string,
    by: string,
    steps: StepName[],
  ): RestoreRun {
    this.run = {
      kind,
      backup,
      by,
      status: "running",
      steps: steps.map((name) => ({ name, status: "open" })),
      bytes: 0,
      total: 0,
      started: iso(this.b.now()),
    };
    return this.run;
  }

  private step(run: RestoreRun, name: StepName, status: StepStatus, info?: Message) {
    const s = run.steps.find((x) => x.name === name);
    if (s) {
      s.status = status;
      if (info) s.info = info;
    }
  }

  private fail(run: RestoreRun, current: StepName | null, reason: Message) {
    if (current) this.step(run, current, "failed", reason);
    for (const s of run.steps)
      if (s.status === "open" || s.status === "running")
        s.status = s.status === "running" ? "failed" : "skipped";
    // Status last: whoever sees "failed" also sees reason and end.
    run.error = reason;
    run.ended = iso(this.b.now());
    run.status = "failed";
  }

  private async rememberTest(name: string, ok: boolean, info: Message) {
    if (this.b.options.saveTestResult) {
      await this.b.options.saveTestResult({ name, ok, info });
      this.b.record(ok ? "backup.test_succeeded" : "backup.test_failed", null, { name });
      return;
    }
    const s = this.b.settings;
    const all = (await s.get<Record<string, TestResult>>(KEYS.tests)) ?? {};
    const result: TestResult = {
      at: iso(this.b.now()),
      ok,
      info: text("en", info.key, info.values).slice(0, 1000),
    };
    await s.set(KEYS.tests, { ...all, [name]: result });
    await s.set(KEYS.testLast, { name, ...result });
    this.b.record(ok ? "backup.test_succeeded" : "backup.test_failed", null, { name });
    if (!ok)
      await this.b.notifyOnce(KEYS.testNotified, `test:${result.at}`, {
        kind: "test-restore-failed",
        subject: localized("notice.testFailedSubject"),
        body: {
          en: text("en", "notice.testFailedBody", {
            name,
            reason: text("en", info.key, info.values),
          }),
          de: text("de", "notice.testFailedBody", {
            name,
            reason: text("de", info.key, info.values),
          }),
        },
      });
  }

  /** The run itself. Test: never put in place, always clean up. */
  private async execute(
    run: RestoreRun,
    m: Metadata,
    at: Location,
    key: Buffer,
    mode: "restore" | "test",
    before: { finished: Promise<Metadata | null> } | "without" | null,
    actor: Actor | null,
    switchedOn: boolean,
    keyChoice: RestoreKeyChoice | "keep" = "keep",
  ): Promise<boolean> {
    const stamp = `${iso(this.b.now()).replace(/\D/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;
    const test = mode === "test";
    const staging = new Map<string, string>();
    const stagingOf = (source: string) => {
      let dir = staging.get(source);
      if (!dir) {
        const s = this.b.sources.find((x) => x.name === source);
        dir =
          !test && s?.path
            ? join(this.stagingPlace(s), `.restore-${stamp}-${source}`)
            : join(this.b.folder, `.restore-${stamp}`, source);
        staging.set(source, dir);
      }
      return dir;
    };
    let current: StepName | null = null;
    const begin = (name: StepName) => {
      current = name;
      this.step(run, name, "running");
    };
    const ok = (info?: Message) => {
      if (current) this.step(run, current, "ok", info);
    };
    let open: Writable | null = null;
    let beforeDone = false;
    let staged: StagedSource[] = [];
    const receivers = new Map<string, (item: ReceivedItem) => Promise<void>>();
    const discard = async () => {
      for (const st of staged)
        await this.b.sources
          .find((s) => s.name === st.name)
          ?.discard?.(st)
          .catch(() => {});
    };
    try {
      // 1. Backup of the current state (running system).
      if (mode === "restore" && run.steps.some((s) => s.name === "before")) {
        if (before === "without")
          this.step(run, "before", "skipped", { key: "restore.beforeSkipped" });
        else if (!before) this.step(run, "before", "note", { key: "restore.beforeNoKey" });
        else {
          begin("before");
          const made = await before.finished;
          if (!made) {
            run.beforeFailed = true;
            throw new BackupError(409, "restore.beforeFailed", {
              reason: text(
                "en",
                this.b.currentRun()?.error?.key ?? "error.unknown",
                this.b.currentRun()?.error?.values,
              ),
            });
          }
          beforeDone = true;
          ok({ key: "restore.beforeMade", values: { name: made.file } });
        }
      }
      // 2. Checksum against the metadata.
      begin("checksum");
      if (!m.sha256) ok({ key: "restore.noChecksum" });
      else {
        run.total = (await partOf(at)).size;
        const sha = await sha256Of(at, (n) => (run.bytes = n));
        if (sha !== m.sha256) throw new BackupError(422, "restore.checksumMismatch");
        ok({ key: "restore.unchanged" });
      }
      // 3. Decrypt and stage; the GCM tag is checked only at the end.
      begin("decrypt");
      run.bytes = 0;
      const received: Record<string, number> = {};
      let endItems: Record<string, number> | null = null;
      const sources = new Map(this.b.sources.map((s) => [s.name, s]));
      const { format } = this.b;
      const archive = readArchive(at, deriveKey(key, format), (n) => (run.bytes = n), format);
      for await (const e of archive) {
        if (e.kind === "M") {
          const inside = Array.isArray(e.head.sources)
            ? (e.head.sources as Array<Partial<SourceSummary>>)
            : [];
          staged = m.sources
            .filter((s) => sources.has(s.name))
            .map((s) => ({
              name: s.name,
              dir: stagingOf(s.name),
              // What stands encrypted in the backup counts, not the readable file next to it.
              info: { ...s.info, ...inside.find((x) => x.name === s.name)?.info },
              counts: s.counts,
              facts: {},
              test,
            }));
          for (const st of staged) {
            const receive = await sources.get(st.name)!.receive?.(st);
            if (receive) receivers.set(st.name, receive);
          }
        } else if (e.kind === "D") {
          const { source: from, path, size, ...more } = e.head;
          const source = String(from ?? "");
          const rel = String(path ?? "");
          const s = sources.get(source);
          if (!s) throw new BackupError(422, "restore.unknownSource", { source });
          if (!isSafePath(rel)) throw new BackupError(422, "restore.unsafePath", { source });
          received[source] = (received[source] ?? 0) + 1;
          const st = staged.find((x) => x.name === source);
          if (st && Object.keys(more).length) st.facts[rel] = more;
          const receive = receivers.get(source);
          if (receive) {
            await receive({
              path: rel,
              ...(typeof size === "number" ? { size } : {}),
              facts: more,
              data: e.data,
            });
          } else if (!test || s.verify) {
            const target = join(stagingOf(source), ...rel.split("/"));
            await mkdir(dirname(target), { recursive: true });
            const out = createWriteStream(target, { flags: "wx", flush: true });
            open = out;
            for await (const c of e.data) if (!out.write(c)) await once(out, "drain");
            out.end();
            await once(out, "close");
            open = null;
          }
        } else if (e.kind === "E") endItems = (e.head.items ?? {}) as Record<string, number>;
      }
      // Only here is the GCM tag checked: the file is genuine and complete.
      if (!endItems) throw new BackupError(422, "format.truncated");
      if (!staged.length) throw new BackupError(422, "format.noManifest");
      for (const [source, n] of Object.entries(endItems))
        if ((received[source] ?? 0) !== Number(n))
          throw new BackupError(422, "restore.countMismatch", {
            source,
            details: `items ${received[source] ?? 0}/${n}`,
          });
      ok({
        key: "restore.itemsRead",
        values: { count: Object.values(received).reduce((a, b) => a + b, 0) },
      });
      // 4. Each source checks its staged copy.
      begin("verify");
      const notes: string[] = [];
      for (const st of staged) {
        await mkdir(st.dir, { recursive: true });
        const note = await sources.get(st.name)!.verify?.(st);
        if (note) notes.push(`${st.name}: ${note}`);
      }
      ok(
        notes.length
          ? { key: "restore.verified", values: { details: notes.join("; ") } }
          : undefined,
      );
      if (test) {
        begin("cleanUp");
        await discard();
        await this.removeStaging(staging, stamp);
        ok();
        try {
          await this.rememberTest(run.backup, true, { key: "restore.testOk" });
        } catch (x) {
          // The backup is fine, so no step failed and nothing is noted against it.
          run.resultNotSaved = true;
          this.fail(run, null, messageOf(x));
          return false;
        }
        run.ended = iso(this.b.now());
        run.status = "done";
        return true;
      }
      // 5. Put in place, source by source, the last one first (see `BackupSource.restore`); undo on a failure.
      begin("switch");
      const operating = new Map<string, unknown>();
      if (!this.b.options.carriesNotes)
        for (const k of OPERATING_KEYS) operating.set(k, await this.b.settings.get(k));
      const handles: Array<{ name: string; h: RestoreHandle }> = [];
      try {
        for (const st of [...staged].reverse())
          handles.push({ name: st.name, h: await sources.get(st.name)!.restore(st) });
      } catch (x) {
        for (const { h } of handles.reverse()) await h.undo().catch(() => {});
        throw x;
      }
      const kept: Record<string, string> = {};
      for (const { name, h } of handles) {
        const where = await h.commit(!beforeDone).catch(() => null);
        if (where) kept[name] = where;
      }
      if (!this.b.options.carriesNotes) await this.carryOver(operating);
      ok();
      const keyStep = await this.keyStep(run, key, keyChoice, actor);
      const summary: RestoreSummary = {
        backup: run.backup,
        at: iso(this.b.now()),
        by: run.by,
        keyFingerprint: m.encryption.fingerprint,
        kept,
        notes: [
          ...Object.entries(kept).map(([source, where]) => ({
            key: "restore.previousKept" as const,
            values: { source, where },
          })),
          ...keyStep.notes,
        ],
        ...(keyStep.outcome ? { encryption: keyStep.outcome } : {}),
        ...(keyStep.error ? { encryptionError: keyStep.error } : {}),
      };
      await this.b.settings.set(KEYS.restoreDone, summary).catch(() => {});
      await this.removeStaging(staging, stamp);
      this.b.record("backup.restored", actor, { name: run.backup, backupFirst: beforeDone });
      run.result = summary;
      run.ended = iso(this.b.now());
      run.status = "done";
      if (switchedOn) await this.b.options.setMaintenance?.(false).catch(() => {});
      await Promise.resolve(this.b.options.afterRestore?.(summary)).catch(() => {});
      return true;
    } catch (x) {
      const reason = messageOf(x);
      (open as Writable | null)?.destroy();
      await discard();
      await this.removeStaging(staging, stamp);
      if (test) await this.rememberTest(run.backup, false, reason).catch(() => {});
      else this.b.record("backup.restore_failed", actor, { name: run.backup, reason: reason.key });
      if (switchedOn) await this.b.options.setMaintenance?.(false).catch(() => {});
      this.fail(run, current, reason);
      return false;
    }
  }

  private async removeStaging(staging: Map<string, string>, stamp: string) {
    for (const dir of staging.values())
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    await rm(join(this.b.folder, `.restore-${stamp}`), { recursive: true, force: true }).catch(
      () => {},
    );
  }

  /* ---------- Key from the emergency sheet (#202) ---------- */

  /**
   * Checks a key from the emergency sheet against a backup before anything is touched: its form, the fingerprint
   * and – when the backup holds one – the check word in its manifest. Returns what was found; throws a clear
   * refusal when the key does not fit.
   */
  async checkKey(
    name: string,
    keyText: unknown,
  ): Promise<{ fingerprint: string; checkWord: boolean | null; note: Message }> {
    const e = await this.entry(name);
    if (typeof keyText !== "string" || !keyText.trim())
      throw new BackupError(422, "restore.keyInvalid");
    const { header } = await readHeader(this.at(e), this.b.format);
    const k = await this.keyFor(header.fingerprint, keyText);
    const checkWord = await this.checkWordOf(this.at(e), k);
    return {
      fingerprint: header.fingerprint,
      checkWord,
      note:
        checkWord === null
          ? { key: "restore.noCheckWord" }
          : { key: "restore.keyFits", values: { fingerprint: header.fingerprint } },
    };
  }

  /**
   * The check word of the backup's manifest, read with `key`: true = fits, null = the backup holds none (or no
   * encryption part is connected). Throws `restore.checkWordWrong` when it cannot be read.
   */
  private async checkWordOf(at: Location, key: Buffer): Promise<boolean | null> {
    const keys = this.b.options.keys;
    if (!keys) return null;
    let head: Record<string, unknown>;
    try {
      head = await readManifest(at, key, this.b.format);
    } catch {
      throw new BackupError(422, "restore.checkWordWrong");
    }
    if (typeof head.checkWord !== "string" || !head.checkWord) return null;
    if (!keys.checkWordFitsWith(key, head.checkWord))
      throw new BackupError(422, "restore.checkWordWrong");
    return true;
  }

  /**
   * What happens to the key after a restore with another key. Default: when a key is in place and its emergency
   * sheet was downloaded, every value is re-encrypted to it – the key file and the sheet in the drawer stay valid,
   * and newer backups made with it stay readable. Otherwise (fresh machine, or a key nobody wrote down) the key
   * from the emergency sheet is put in place.
   */
  private async keyChoiceFor(
    backupFingerprint: string,
    asked: unknown,
  ): Promise<RestoreKeyChoice | "keep"> {
    if (asked !== undefined && asked !== null && asked !== "adopt" && asked !== "reencrypt")
      throw new BackupError(422, "restore.keyChoiceInvalid");
    const own = await this.b.key();
    if (own?.fingerprint === backupFingerprint) return "keep";
    if (asked === "reencrypt" && !own) throw new BackupError(422, "restore.noKeyToReencrypt");
    if (asked === "adopt" || asked === "reencrypt") return asked;
    if (!own) return "adopt";
    const sheet = await this.b.options.emergencySheetDownloaded().catch(() => false);
    return sheet ? "reencrypt" : "adopt";
  }

  /** After the switch: the encryption part keeps, adopts or re-encrypts and reports what is readable. */
  private async keyStep(
    run: RestoreRun,
    key: Buffer,
    choice: RestoreKeyChoice | "keep",
    actor: Actor | null,
  ): Promise<{ outcome?: RestoreKeyOutcome; error?: Message; notes: Message[] }> {
    const keys = this.b.options.keys;
    if (!keys) return { notes: [] };
    this.step(run, "key", "running");
    try {
      const outcome = await keys.afterRestore(key, choice, actor?.id ?? null);
      const notes: Message[] = [];
      const fp = outcome.fingerprint ?? "–";
      if (outcome.choice === "kept") notes.push({ key: "restore.keyKept" });
      else if (outcome.choice === "adopted")
        notes.push({ key: "restore.keyAdopted", values: { fingerprint: fp } });
      else
        notes.push({
          key: "restore.keyReencrypted",
          values: { count: outcome.resealed, fingerprint: fp },
        });
      if (outcome.previousKeyFile)
        notes.push({ key: "restore.previousKeyKept", values: { where: outcome.previousKeyFile } });
      const unreadable = outcome.kinds.reduce((n, k) => n + k.unreadable, 0);
      const readability: Message = outcome.readable
        ? { key: "restore.allReadable" }
        : { key: "restore.someUnreadable", values: { count: unreadable } };
      notes.push(readability);
      this.step(run, "key", outcome.readable ? "ok" : "note", readability);
      this.b.record("backup.restore_key", actor, {
        choice: outcome.choice,
        fingerprint: outcome.fingerprint,
        readable: outcome.readable,
      });
      return { outcome, notes };
    } catch (x) {
      const m = messageOf(x);
      const error: Message = {
        key: "restore.keyStepFailed",
        values: { reason: text("en", m.key, m.values) },
      };
      this.step(run, "key", "failed", error);
      this.b.record("backup.restore_key_failed", actor, { choice });
      return { error, notes: [error] };
    }
  }

  /**
   * Details of the backup files and runs stay as they are now, not as in the backup; the schedule markers stand at
   * least on the day that is due now, so nothing is caught up right after the restore.
   */
  private async carryOver(operating: Map<string, unknown>) {
    const s = this.b.settings;
    const now = localTime(this.b.now(), this.b.options.timeZone);
    const later = (a: unknown, b: string) => (typeof a === "string" && a > b ? a : b);
    operating.set(
      KEYS.lastAuto,
      later(operating.get(KEYS.lastAuto), dueUntil(now, (await this.b.plan()).time)),
    );
    operating.set(
      KEYS.lastTestRun,
      later(operating.get(KEYS.lastTestRun), dueUntil(now, (await this.b.testPlan()).time)),
    );
    for (const [k, v] of operating) await s.set(k, v ?? null);
  }
}
