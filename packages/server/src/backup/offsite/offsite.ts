// From Ablago (motom001/dms), server/src/sicherung/sicherung-extern.ts and sicherung-entfernt.ts.
/**
 * Off-site copy of the backups (3-2-1 rule): after every backup the encrypted archive and slim metadata go to a
 * target (WebDAV built in), with retries, a state per backup and a notice to the admins when a copy fails for good
 * or no copy arrived for more than 2 days. Retention there is off by default (deletion protection); backups found at
 * the target can be fetched back into the backup folder, where the normal check and restore apply.
 *
 * Plugs into the backup part as its `offsite` hook (`OffsiteHook`): `new Backups({ …, offsite })`.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { BASIS_FORMAT, kindFromName, readMetadata, type BackupFormat } from "../file-format.js";
import { readHeader, sha256Of } from "../format.js";
import { keep, TOO_OLD_DAYS, type Metadata } from "../plan.js";
import type { Actor, Clock, EventLog, OffsiteHook, Settings } from "../ports.js";
import { DAY_MS } from "../time.js";
import {
  cleanSlim,
  OffsiteError,
  offsiteMessageOf,
  type CopyState,
  type OffsiteMessage,
  type OffsiteNotice,
  type OffsiteTarget,
  type Secrets,
  type SlimMetadata,
} from "./ports.js";
import { text, type TextKey, type TextValues } from "./texts.js";
import { WebdavTarget, webdavFolderUrl, type WebdavConfig } from "./webdav.js";
import { withoutAround } from "../../trim.js";

/** Settings keys of the off-site copy. */
export const OFFSITE_KEYS = {
  target: "backup.offsite.target",
  copies: "backup.offsite.copies",
  notified: "backup.offsite.notified",
  lastTest: "backup.offsite.lastTest",
} as const;

/** Waiting times before the next attempt after a failed one, in minutes (then the copy has failed). */
export const RETRY_MINUTES = [1, 5, 30, 120, 360] as const;
/** At most this many copy states are kept (the newest; those in transit always). */
export const STATES_MAX = 100;
/** At most this many backups are taken from the list of the target. */
export const REMOTE_MAX = 150;
/** Retention off site: at most this many per level. */
export const RETENTION_MAX = 1000;

/** What is stored: the password only sealed. */
export interface OffsiteConfig {
  kind: "webdav";
  url: string;
  folder: string;
  user: string;
  /** Sealed with the `secrets` port. */
  password: string;
  /** Copy after every backup. */
  enabled: boolean;
  /** Delete old backups at the target by the retention below. Off by default: then a stolen login can't wipe them. */
  deleteOld: boolean;
  retention: { daily: number; weekly: number; monthly: number };
  /** "size": the target confirms the size; "checksum": read the copy back and compare its SHA-256. */
  verify: "size" | "checksum";
}

/** The settings as shown: without the password. */
export type OffsiteConfigView = Omit<OffsiteConfig, "password"> & { passwordSet: boolean };

export const OFFSITE_DEFAULT: Omit<OffsiteConfig, "url" | "user" | "password"> = {
  kind: "webdav",
  folder: "",
  enabled: true,
  deleteOld: false,
  retention: { daily: 7, weekly: 4, monthly: 3 },
  verify: "size",
};

export interface OffsiteOptions {
  /** The backup folder (the same as the backup part's). */
  folder: string;
  settings: Settings;
  /** Names in the backup files, the same as the backup part's. */
  format?: BackupFormat;
  /** Seals the password; `encryption.secrets("backup.offsite")` from #71. */
  secrets: Secrets;
  /** Tell all admins (e-mail), once per incident. Names only the target, never credentials. */
  notifyAdmins?(notice: OffsiteNotice): Promise<void>;
  log?: EventLog;
  clock?: Clock;
  /** Time zone of the retention (local days), default the zone of the process. */
  timeZone?: string;
  /** Builds the target from the settings (other kinds, tests); default the built-in WebDAV target. */
  target?(config: WebdavConfig): OffsiteTarget;
  /** `fetch` for the built-in WebDAV target (tests). */
  fetch?: typeof fetch;
}

/** A backup found at the target. */
export interface RemoteBackup {
  name: string;
  size: number | null;
  /** Slim metadata from the target; null when missing or not matching (then it can't be fetched back safely). */
  metadata: SlimMetadata | null;
  /** Also in the local backup folder. */
  local: boolean;
}

/** Fetching a backup back from the target. */
export interface FetchRun {
  name: string;
  status: "running" | "done" | "failed";
  bytes: number;
  total: number;
  started: string;
  ended?: string;
  error?: OffsiteMessage;
}

const NAME = /^[\w.-]+$/;
const iso = (ms: number) => new Date(ms).toISOString();
const both = (key: TextKey, values?: TextValues) => ({
  en: text("en", key, values),
  de: text("de", key, values),
});

function whole(v: unknown, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > RETENTION_MAX)
    throw new OffsiteError(422, "error.retention", { max: RETENTION_MAX });
  return v;
}

export class Offsite implements OffsiteHook {
  readonly now: Clock;
  private readonly format: BackupFormat;
  private chain: Promise<unknown> = Promise.resolve();
  private working: Promise<void> | null = null;
  private progress = new Map<string, { bytes: number; total: number }>();
  private fetchRun: FetchRun | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(readonly options: OffsiteOptions) {
    this.now = options.clock ?? Date.now;
    this.format = options.format ?? BASIS_FORMAT;
  }

  private record(
    action: string,
    actor: Actor | null | undefined,
    details?: Record<string, unknown>,
  ) {
    try {
      void Promise.resolve(
        this.options.log?.record({
          action,
          actor: actor?.id ?? null,
          ...(details ? { details } : {}),
        }),
      ).catch(() => {});
    } catch {
      /* the log never fails a copy */
    }
  }

  /* ---------- Settings of the target ---------- */

  async config(): Promise<OffsiteConfig | null> {
    const c = await this.options.settings.get<OffsiteConfig>(OFFSITE_KEYS.target);
    return c && typeof c === "object" && typeof c.url === "string" ? c : null;
  }

  async view(): Promise<OffsiteConfigView | null> {
    const c = await this.config();
    if (!c) return null;
    const { password, ...rest } = c;
    return { ...rest, passwordSet: !!password };
  }

  /** Check and store the target. An empty or missing password keeps the stored one. */
  async saveConfig(input: unknown, actor: Actor | null): Promise<OffsiteConfigView> {
    const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const previous = await this.config();
    const base = previous ?? { ...OFFSITE_DEFAULT, url: "", user: "", password: "" };
    const url = typeof i.url === "string" ? i.url.trim() : base.url;
    const folder = typeof i.folder === "string" ? withoutAround(i.folder.trim(), "/") : base.folder;
    webdavFolderUrl(url, folder);
    const user = typeof i.user === "string" ? i.user.trim() : base.user;
    if (!user || user.length > 200 || user.includes(":")) throw new OffsiteError(422, "error.user");
    let password = base.password;
    if (typeof i.password === "string" && i.password) {
      if (i.password.length > 500) throw new OffsiteError(422, "error.password");
      password = this.options.secrets.seal(i.password);
    } else if (!password) throw new OffsiteError(422, "error.passwordMissing");
    const r = (i.retention ?? {}) as Record<string, unknown>;
    if (i.verify !== undefined && i.verify !== "size" && i.verify !== "checksum")
      throw new OffsiteError(422, "error.verify");
    const next: OffsiteConfig = {
      kind: "webdav",
      url,
      folder,
      user,
      password,
      enabled: typeof i.enabled === "boolean" ? i.enabled : base.enabled,
      deleteOld: typeof i.deleteOld === "boolean" ? i.deleteOld : base.deleteOld,
      retention: {
        daily: whole(r.daily, base.retention.daily),
        weekly: whole(r.weekly, base.retention.weekly),
        monthly: whole(r.monthly, base.retention.monthly),
      },
      verify: (i.verify as OffsiteConfig["verify"] | undefined) ?? base.verify,
    };
    await this.options.settings.set(OFFSITE_KEYS.target, next);
    // Address and switches only – never user or password.
    this.record("backup.offsite.target_changed", actor, {
      host: new URL(url).host,
      enabled: next.enabled,
      deleteOld: next.deleteOld,
      verify: next.verify,
      passwordChanged: password !== previous?.password,
    });
    return (await this.view())!;
  }

  /** Remove the target; copies there stay. Copies still waiting are dropped (nothing to report). */
  async removeConfig(actor: Actor | null): Promise<void> {
    await this.options.settings.set(OFFSITE_KEYS.target, null);
    await this.change((all) => {
      const waiting = Object.keys(all).filter((n) => all[n]!.status === "in-transit");
      for (const n of waiting) delete all[n];
      return waiting.length > 0;
    });
    this.record("backup.offsite.target_removed", actor);
  }

  /** The target from the stored settings; null without one. */
  async target(): Promise<OffsiteTarget | null> {
    const c = await this.config();
    if (!c) return null;
    const webdav: WebdavConfig = {
      url: c.url,
      folder: c.folder,
      user: c.user,
      password: this.options.secrets.unseal(c.password),
    };
    return this.options.target
      ? this.options.target(webdav)
      : new WebdavTarget(webdav, this.options.fetch ? { fetch: this.options.fetch } : {});
  }

  private async requireTarget(): Promise<OffsiteTarget> {
    const t = await this.target();
    if (!t) throw new OffsiteError(409, "error.notConfigured");
    return t;
  }

  /** Test the connection – always with the stored settings, never with an address from the request. */
  async test(actor: Actor | null): Promise<{ ok: boolean; at: string; message: OffsiteMessage }> {
    const t = await this.requireTarget();
    let result: { ok: boolean; at: string; message: OffsiteMessage };
    try {
      await t.test();
      result = { ok: true, at: iso(this.now()), message: { key: "test.ok" } };
    } catch (e) {
      result = { ok: false, at: iso(this.now()), message: offsiteMessageOf(e) };
    }
    await this.options.settings.set(OFFSITE_KEYS.lastTest, result);
    this.record("backup.offsite.tested", actor, { ok: result.ok, reason: result.message.key });
    return result;
  }

  /* ---------- States ---------- */

  private async states(): Promise<Record<string, CopyState>> {
    const v = await this.options.settings.get<Record<string, CopyState>>(OFFSITE_KEYS.copies);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  }

  /** Change the states one after the other (copies, hook and routes may run at the same time). */
  private change(f: (all: Record<string, CopyState>) => boolean): Promise<void> {
    const next = this.chain.then(async () => {
      const all = await this.states();
      if (!f(all)) return;
      const names = Object.keys(all).sort((a, b) => all[b]!.start.localeCompare(all[a]!.start));
      let kept = 0;
      for (const n of names) {
        if (all[n]!.status === "in-transit") continue;
        if (++kept > STATES_MAX) delete all[n];
      }
      await this.options.settings.set(OFFSITE_KEYS.copies, Object.keys(all).length ? all : null);
    });
    this.chain = next.catch(() => {});
    return next;
  }

  private setState(name: string, f: (s: CopyState | undefined) => CopyState | undefined) {
    return this.change((all) => {
      const s = f(all[name] ? { ...all[name] } : undefined);
      if (!s) return false;
      all[name] = s;
      return true;
    });
  }

  /** The state of every copy, with the bytes of a running one. */
  async copies(): Promise<Record<string, CopyState>> {
    const all = await this.states();
    for (const [name, p] of this.progress)
      if (all[name]) all[name] = { ...all[name], bytes: p.bytes, total: p.total };
    return all;
  }

  /* ---------- Hook of the backup part ---------- */

  async backupCreated(name: string, metadata: Metadata): Promise<void> {
    const c = await this.config();
    if (!c?.enabled) return;
    const at = iso(this.now());
    await this.setState(name, () => ({
      status: "in-transit",
      start: metadata.start,
      since: at,
      at,
      attempts: 0,
    }));
    void this.kick();
  }

  async inTransit(name: string): Promise<boolean> {
    return (await this.states())[name]?.status === "in-transit";
  }

  /**
   * May "keep only the newest locally" work? Only with a target whose last copy succeeded – no failure after it and
   * no backup waiting for more than 2 days. Otherwise just one backup would stay, with no way back.
   */
  async keepOnlyNewestPossible(): Promise<boolean> {
    const c = await this.config();
    if (!c?.enabled) return false;
    const s = await this.summary();
    return !!s.last && !s.failure && !s.tooOld;
  }

  /** Last successful copy, a failure after it, and whether newer backups wait for more than 2 days. */
  private async summary() {
    const all = await this.states();
    const names = Object.keys(all).sort((a, b) => all[b]!.start.localeCompare(all[a]!.start));
    let last: (CopyState & { name: string }) | null = null;
    let failure: (CopyState & { name: string }) | null = null;
    let oldestOpen: string | null = null;
    let lastReason: OffsiteMessage | null = null;
    for (const name of names) {
      const s = all[name]!;
      if (s.status === "copied") {
        last = { name, ...s };
        break;
      }
      if (s.status === "failed" && !failure) failure = { name, ...s };
      if (s.reason && !lastReason) lastReason = s.reason;
      oldestOpen = s.since;
    }
    const tooOld = !!oldestOpen && this.now() - Date.parse(oldestOpen) > TOO_OLD_DAYS * DAY_MS;
    return { last, failure, tooOld, lastReason };
  }

  /* ---------- Copy ---------- */

  /** Copy (again) now, e.g. after a failure. */
  async copy(name: string, actor: Actor | null): Promise<CopyState> {
    const p = this.localPath(name);
    const c = await this.config();
    if (!c) throw new OffsiteError(409, "error.notConfigured");
    if (!c.enabled) throw new OffsiteError(409, "error.disabled");
    if (!(await stat(p).catch(() => null))?.isFile())
      throw new OffsiteError(404, "error.localMissing");
    const start = (await this.localMetadata(name))?.start ?? iso((await stat(p)).mtimeMs);
    const at = iso(this.now());
    let state: CopyState | undefined;
    await this.setState(name, (s) => {
      state = {
        status: "in-transit",
        start: s?.start ?? start,
        since: s?.since ?? at,
        at,
        attempts: 0,
      };
      return state;
    });
    this.record("backup.offsite.copy_requested", actor, { name });
    void this.kick();
    return state!;
  }

  /** Work through every due copy, oldest first; one at a time. */
  kick(): Promise<void> {
    if (this.working) return this.working;
    this.working = (async () => {
      try {
        for (;;) {
          const all = await this.states();
          const now = this.now();
          const due = Object.entries(all)
            .filter(
              ([, s]) => s.status === "in-transit" && (!s.nextTry || Date.parse(s.nextTry) <= now),
            )
            .sort(([, a], [, b]) => a.start.localeCompare(b.start));
          if (!due.length) return;
          for (const [name] of due) await this.copyOne(name);
        }
      } finally {
        this.working = null;
      }
    })();
    return this.working;
  }

  private localPath(name: string) {
    if (!NAME.test(name) || name.startsWith(".")) throw new OffsiteError(422, "error.invalidName");
    return join(this.options.folder, `${name}${this.format.extension}`);
  }

  private async localMetadata(name: string): Promise<Metadata | null> {
    try {
      const content = await readFile(join(this.options.folder, `${name}.json`), "utf8");
      return readMetadata(content, `${name}${this.format.extension}`, this.format);
    } catch {
      return null;
    }
  }

  /** Slim metadata of a local backup: from its `.json`, otherwise from the file itself. */
  private async slimOf(name: string, size: number): Promise<SlimMetadata> {
    const path = this.localPath(name);
    const m = await this.localMetadata(name);
    const sha256 = m?.sha256 && /^[0-9a-f]{64}$/.test(m.sha256) ? m.sha256 : await sha256Of(path);
    const fingerprint =
      m?.encryption.fingerprint ?? (await readHeader(path, this.format)).header.fingerprint;
    return {
      format: 1,
      slim: true,
      file: `${name}${this.format.extension}`,
      size,
      sha256,
      start: m?.start ?? iso((await stat(path)).mtimeMs),
      kind: m?.kind ?? kindFromName(name, this.format) ?? "manual",
      encryption: { method: m?.encryption.method ?? "AES-256-GCM", fingerprint },
    };
  }

  private async copyOne(name: string): Promise<void> {
    const before = (await this.states())[name];
    if (before?.status !== "in-transit") return;
    const attempt = before.attempts + 1;
    try {
      const c = await this.config();
      if (!c?.enabled)
        throw new OffsiteError(409, c ? "error.disabled" : "error.notConfigured", {}, true);
      const path = this.localPath(name);
      const s = await stat(path).catch(() => null);
      if (!s?.isFile()) throw new OffsiteError(404, "error.localMissing", {}, true);
      const target = await this.requireTarget();
      const slim = await this.slimOf(name, s.size);
      this.progress.set(name, { bytes: 0, total: s.size });
      const progress = this.progress.get(name)!;
      const counted = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, ctl) {
          progress.bytes += chunk.length;
          ctl.enqueue(chunk);
        },
      });
      const body = (
        Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>
      ).pipeThrough(counted);
      await target.upload(slim.file, body, s.size);
      const json = Buffer.from(`${JSON.stringify(slim, null, 2)}\n`);
      await target.upload(`${name}.json`, json, json.length);
      // Check: the size at the target, or the whole copy read back.
      const there = (await target.list()).find((f) => f.name === slim.file);
      if (!there) throw new OffsiteError(502, "error.notAtTarget");
      if (there.size !== null && there.size !== s.size)
        throw new OffsiteError(502, "error.sizeMismatch", { actual: there.size, expected: s.size });
      let verified: CopyState["verified"] = "size";
      if (c.verify === "checksum") {
        const { body: back } = await target.download(slim.file);
        const hash = createHash("sha256");
        await pipeline(
          Readable.fromWeb(back as WebReadableStream),
          new Writable({
            write(chunk: Buffer, _enc, done) {
              hash.update(chunk);
              done();
            },
          }),
        );
        if (hash.digest("hex") !== slim.sha256)
          throw new OffsiteError(502, "error.checksumMismatch", {}, true);
        verified = "checksum";
      }
      await this.setState(name, (st) =>
        st
          ? {
              status: "copied",
              start: st.start,
              since: st.since,
              at: iso(this.now()),
              attempts: attempt,
              verified,
            }
          : undefined,
      );
      this.record("backup.offsite.copied", null, {
        name,
        bytes: s.size,
        verified,
        attempts: attempt,
      });
      if (c.deleteOld)
        await this.cleanUp(target, c, name).catch((e: unknown) =>
          this.record("backup.offsite.retention_failed", null, { reason: offsiteMessageOf(e).key }),
        );
    } catch (e) {
      const reason = offsiteMessageOf(e);
      const final = (e instanceof OffsiteError && e.final) || attempt > RETRY_MINUTES.length;
      const now = this.now();
      await this.setState(name, (st) => {
        if (!st || st.status !== "in-transit") return undefined;
        const next: CopyState = {
          status: final ? "failed" : "in-transit",
          start: st.start,
          since: st.since,
          at: iso(now),
          attempts: attempt,
          reason,
        };
        if (!final) next.nextTry = iso(now + RETRY_MINUTES[attempt - 1]! * 60_000);
        return next;
      });
      // Only the target's message key, never its text (it may hold addresses).
      this.record(final ? "backup.offsite.failed" : "backup.offsite.attempt_failed", null, {
        name,
        attempt,
        reason: reason.key,
      });
      if (final) await this.notify().catch(() => null);
    } finally {
      this.progress.delete(name);
    }
  }

  /**
   * Retention at the target (only with "delete old backups at the target" on): the same rule as locally
   * (daily/weekly/monthly) for automatic backups. Never the one just copied, never one still on its way, never one
   * whose time is unknown.
   */
  async cleanUp(target: OffsiteTarget, c: OffsiteConfig, justCopied?: string): Promise<string[]> {
    const files = await target.list();
    const states = await this.states();
    const auto: Array<{ name: string; start: string }> = [];
    for (const f of files) {
      if (!f.name.endsWith(this.format.extension)) continue;
      const name = f.name.slice(0, -this.format.extension.length);
      if (!NAME.test(name) || kindFromName(name, this.format) !== "automatic") continue;
      let start = states[name]?.start;
      if (!start && files.some((x) => x.name === `${name}.json`))
        start = (await this.remoteSlim(target, name, f.size).catch(() => null))?.start;
      if (start) auto.push({ name, start });
    }
    const stays = keep(auto, c.retention, this.options.timeZone);
    const gone: string[] = [];
    for (const x of auto) {
      if (stays.has(x.name) || x.name === justCopied || states[x.name]?.status === "in-transit")
        continue;
      await target.remove(`${x.name}${this.format.extension}`);
      await target.remove(`${x.name}.json`);
      gone.push(x.name);
    }
    if (gone.length) this.record("backup.offsite.retention_removed", null, { names: gone });
    return gone;
  }

  /* ---------- Backups at the target ---------- */

  private async remoteSlim(target: OffsiteTarget, name: string, size: number | null) {
    const { body } = await target.download(`${name}.json`);
    const raw = await new Response(body).text();
    if (raw.length > 64 * 1024) return null;
    return cleanSlim(JSON.parse(raw) as unknown, `${name}${this.format.extension}`, size);
  }

  /** Backups found at the target (newest first), with their slim metadata and whether they are local too. */
  async remote(): Promise<RemoteBackup[]> {
    const target = await this.requireTarget();
    const files = await target.list();
    const out: RemoteBackup[] = [];
    for (const f of files) {
      if (!f.name.endsWith(this.format.extension) || f.name.startsWith(".")) continue;
      const name = f.name.slice(0, -this.format.extension.length);
      if (!NAME.test(name)) continue;
      const metadata = files.some((x) => x.name === `${name}.json`)
        ? await this.remoteSlim(target, name, f.size).catch(() => null)
        : null;
      const local = !!(await stat(this.localPath(name)).catch(() => null))?.isFile();
      out.push({ name, size: f.size, metadata, local });
    }
    const start = (x: RemoteBackup) => x.metadata?.start ?? x.name;
    return out.sort((a, b) => start(b).localeCompare(start(a))).slice(0, REMOTE_MAX);
  }

  currentFetch(): FetchRun | null {
    return this.fetchRun ? structuredClone(this.fetchRun) : null;
  }

  /**
   * Fetch a backup back into the backup folder: into a part file, size and SHA-256 checked against the slim
   * metadata at the target, only then under its name. Afterwards check, download and restore work as for any
   * local backup. `finished` resolves at the end with the run.
   */
  async fetchBack(
    name: string,
    actor: Actor | null,
  ): Promise<{ run: FetchRun; finished: Promise<FetchRun> }> {
    const path = this.localPath(name);
    if (this.fetchRun?.status === "running") throw new OffsiteError(409, "error.busy");
    if (await stat(path).catch(() => null)) throw new OffsiteError(409, "error.alreadyLocal");
    const target = await this.requireTarget();
    const files = await target.list();
    const file = files.find((f) => f.name === `${name}${this.format.extension}`);
    if (!file) throw new OffsiteError(404, "error.notAtTarget");
    const slim = files.some((f) => f.name === `${name}.json`)
      ? await this.remoteSlim(target, name, file.size).catch(() => null)
      : null;
    if (!slim) throw new OffsiteError(422, "error.noChecksum");
    await mkdir(this.options.folder, { recursive: true });
    const free = await statfs(this.options.folder)
      .then((f) => f.bavail * f.bsize)
      .catch(() => null);
    if (free !== null && free < slim.size)
      throw new OffsiteError(507, "error.tooLittleSpace", {
        size: Math.ceil(slim.size / 1024 ** 2),
      });
    const run: FetchRun = {
      name,
      status: "running",
      bytes: 0,
      total: slim.size,
      started: iso(this.now()),
    };
    this.fetchRun = run;
    this.record("backup.offsite.fetch_started", actor, { name });
    const part = join(this.options.folder, `.${name}${this.format.extension}.part`);
    const finished = (async () => {
      try {
        const { body } = await target.download(slim.file);
        const hash = createHash("sha256");
        await pipeline(
          Readable.fromWeb(body as WebReadableStream),
          async function* (source: AsyncIterable<Buffer>) {
            for await (const chunk of source) {
              run.bytes += chunk.length;
              if (run.bytes > slim.size)
                throw new OffsiteError(422, "error.sizeMismatch", {
                  actual: run.bytes,
                  expected: slim.size,
                });
              hash.update(chunk);
              yield chunk;
            }
          },
          createWriteStream(part, { mode: 0o600 }),
        );
        if (run.bytes !== slim.size)
          throw new OffsiteError(422, "error.sizeMismatch", {
            actual: run.bytes,
            expected: slim.size,
          });
        if (hash.digest("hex") !== slim.sha256)
          throw new OffsiteError(422, "error.checksumMismatch");
        await rename(part, path);
        run.status = "done";
        this.record("backup.offsite.fetched", actor, { name, bytes: run.bytes });
      } catch (e) {
        await rm(part, { force: true }).catch(() => {});
        run.status = "failed";
        run.error = offsiteMessageOf(e);
        this.record("backup.offsite.fetch_failed", actor, { name, reason: run.error.key });
      }
      run.ended = iso(this.now());
      return { ...run };
    })();
    return { run: { ...run }, finished };
  }

  /* ---------- State and notices ---------- */

  async status() {
    const c = await this.config();
    const target = c ? await this.target().catch(() => null) : null;
    const s = await this.summary();
    return {
      configured: !!c,
      enabled: !!c?.enabled,
      target: target?.describe() ?? null,
      last: s.last
        ? {
            name: s.last.name,
            start: s.last.start,
            at: s.last.at,
            verified: s.last.verified ?? null,
          }
        : null,
      failure: s.failure
        ? { name: s.failure.name, at: s.failure.at, reason: s.failure.reason ?? null }
        : null,
      /** A backup waits for its copy for more than 2 days. */
      tooOld: !!c?.enabled && s.tooOld,
      keepOnlyNewestPossible: !!c?.enabled && !!s.last && !s.failure && !s.tooOld,
      lastTest: await this.options.settings.get<{
        ok: boolean;
        at: string;
        message: OffsiteMessage;
      }>(OFFSITE_KEYS.lastTest),
      fetch: this.currentFetch(),
    };
  }

  /** Once per incident a notice to all admins: a copy failed for good, or nothing arrived for more than 2 days. */
  async notify(): Promise<string | null> {
    const c = await this.config();
    if (!c?.enabled) return null;
    const s = await this.summary();
    const targetText = (await this.target().catch(() => null))?.describe() ?? c.url;
    const reasonText = (locale: "en" | "de", r?: OffsiteMessage) =>
      r ? text(locale, r.key, r.values) : "";
    if (s.failure) {
      const body = (locale: "en" | "de") =>
        text(locale, "notice.failedBody", {
          name: s.failure!.name,
          target: targetText,
          reason: reasonText(locale, s.failure!.reason),
        });
      return this.notifyOnce(`failed:${s.failure.name}`, {
        kind: "offsite-failed",
        subject: both("notice.failedSubject"),
        body: { en: body("en"), de: body("de") },
      });
    }
    if (s.tooOld) {
      const body = (locale: "en" | "de") =>
        text(locale, "notice.tooOldBody", {
          last: s.last
            ? text(locale, "notice.lastCopy", { at: s.last.start })
            : text(locale, "notice.noCopyYet"),
          target: targetText,
          days: TOO_OLD_DAYS,
          error: s.lastReason
            ? text(locale, "notice.lastError", { reason: reasonText(locale, s.lastReason) })
            : "",
        });
      return this.notifyOnce(`old:${s.last?.name ?? "never"}`, {
        kind: "offsite-too-old",
        subject: both("notice.tooOldSubject"),
        body: { en: body("en"), de: body("de") },
      });
    }
    return null;
  }

  private async notifyOnce(incident: string, notice: OffsiteNotice): Promise<string | null> {
    if ((await this.options.settings.get<string>(OFFSITE_KEYS.notified)) === incident) return null;
    await this.options.settings.set(OFFSITE_KEYS.notified, incident);
    this.record("backup.offsite.admins_notified", null, { kind: notice.kind });
    try {
      await this.options.notifyAdmins?.(notice);
    } catch {
      /* e-mail not sent: the state stays in the Workbench */
    }
    return incident;
  }

  /* ---------- Schedule ---------- */

  /** Every minute: due retries, then notices. */
  async tick(): Promise<void> {
    await this.kick().catch(() => {});
    await this.notify().catch(() => null);
  }

  start(ms = 60_000) {
    this.stop();
    const tick = () => void this.tick().catch(() => {});
    this.timer = setInterval(tick, ms);
    this.timer.unref?.();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
