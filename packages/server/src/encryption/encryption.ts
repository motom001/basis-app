// From Ablago (motom001/dms), server/src/geheimnisse/tresor.ts.
import { randomBytes } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { seal as sealWith, unseal as unsealWith } from "../seal.js";
import { hashToken, sameSecret } from "../secrets.js";
import { verifyPassword } from "../signin/password-hash.js";
import {
  deriveKey,
  fingerprint,
  keyToText,
  ownVolume,
  readKeyFile,
  writeKeyFile,
} from "./key-file.js";
import {
  type KindCount,
  type ResealedSecret,
  type SecretIssue,
  type SecretKind,
  SecretKinds,
  isSealed,
} from "./kinds.js";
import { type Clock, ENCRYPTION_KEYS, type EventLog, type Label, type Settings } from "./ports.js";
import { normalizeEmergencyCode, newEmergencyCode, sheetPdf } from "./sheet.js";
import { type Locale, type TextKey, text } from "./texts.js";

/**
 * - `ready`: the key file is there and fits the stored values,
 * - `missing`: there has never been a key,
 * - `lost`: there was a key, but the file is gone,
 * - `wrong`: the file holds another key than the one the values are sealed with (or no key at all).
 */
export type KeyState = "ready" | "missing" | "lost" | "wrong";

/** A refusal with a status and a text key of `texts.ts`. */
export class EncryptionError extends Error {
  constructor(
    readonly status: number,
    readonly key: TextKey,
    readonly values: Record<string, string | number> = {},
  ) {
    super(text("en", key, values));
    this.name = "EncryptionError";
  }
}

export interface EncryptionOptions {
  /** The secrets folder: a volume of its own, never inside the data folder. */
  folder: string;
  /** The key file; default `<folder>/server.key`. */
  file?: string;
  /** The data folder, to warn when the secrets folder is on the same volume. */
  dataFolder?: string;
  settings: Settings;
  clock?: Clock;
  log?: EventLog;
  /** Create a key on the very first start (no key was ever stored); default true. Otherwise from the Workbench. */
  createOnFirstStart?: boolean;
  /** Name of the app on the emergency sheet and in texts; default "basis-app". */
  app?: string;
  /** Version on the emergency sheet. */
  version?: string;
  /** The public address of the app for the emergency sheet (for example `mail.publicUrl`); empty = not set. */
  publicUrl?: () => string | Promise<string>;
  /** The path of the emergency page; default `/emergency`. */
  emergencyPath?: string;
  /** Time zone of dates on the sheet; default the process's. */
  timeZone?: string;
  /** The check word; default "basis-app". */
  checkWord?: string;
  /** Check words of earlier versions that still count (for example "Ablago"). */
  earlierCheckWords?: readonly string[];
}

interface StoredKey {
  fingerprint: string;
  createdAt: number;
}

interface PendingChange {
  fingerprint: string;
  startedAt: number;
}

/** The record of the last emergency sheet. Only the hash of the code is stored. */
export interface SheetRecord {
  fingerprint: string;
  at: number;
  by: string;
  byId: string | null;
  codeHash: string;
  codeUsedAt: number | null;
}

/** The result of a key change. */
export interface KeyChange {
  before: string;
  after: string;
  /** Values sealed anew with the new key. */
  resealed: number;
  /** Values that were stored without encryption and are encrypted now. */
  encrypted: number;
  /** Values that could not be read before and stay as they are. */
  unreadable: number;
}

/** What the Workbench page "Encryption" shows. */
export interface EncryptionStatus {
  state: KeyState;
  stateText: string;
  fingerprint: string | null;
  /** Fingerprint of the key the values are sealed with. */
  expected: string | null;
  createdAt: number | null;
  file: string;
  /** false = same volume as the data (warning), null = cannot tell. */
  ownVolume: boolean | null;
  volumeWarning: string | null;
  /** true = the check word fits the key, false = it does not (wrong key after a restore), null = no key. */
  checkWord: boolean | null;
  /** A key change was interrupted and can be finished by starting it again. */
  changeInterrupted: boolean;
  kinds: KindCount[];
  issues: SecretIssue[];
  sheet: {
    downloadedAt: number | null;
    by: string | null;
    /** The last sheet holds the current key. */
    current: boolean;
    codeUsedAt: number | null;
  };
  /** A notice for the overview until a fitting sheet was downloaded; null = nothing to do. */
  notice: string | null;
}

const KEY_FILE = "server.key";
const CHECK_PURPOSE = "encryption.check-word";

/**
 * The server key and everything that is encrypted with it (#71, taken over from Ablago's `Tresor`):
 *
 * - one key file (32 bytes, base64url, mode 0600) in a separate secrets folder, never in the database; the
 *   settings hold only its fingerprint, so a missing or foreign key is noticed;
 * - one API for every secret: `seal`/`open` (AES-256-GCM through `seal.ts`, the purpose bound as additional data);
 * - kinds of encrypted values registered by the app and packages: the overview counts them and finds values that
 *   cannot be read or are not encrypted; a key change re-encrypts all of them;
 * - the emergency sheet with key, fingerprint, address and a new emergency code each time (only its hash is
 *   stored, so older codes stop working).
 *
 * `key` is one `Buffer` that keeps its identity: parts that were handed the key directly (`SecondFactor`) see a
 * new key after a change, because its bytes are replaced in place.
 */
export class Encryption {
  /** The current key, live (same Buffer for the whole run). All zeros while there is none: check `ready`. */
  readonly key: Buffer = Buffer.alloc(32);
  readonly kinds = new SecretKinds();
  readonly file: string;
  private current: Buffer | null = null;
  /** The new key while a change runs: `seal` uses it, `open` tries it too. */
  private next: Buffer | null = null;
  private stored: StoredKey | null = null;
  private badFile = false;
  private changing = false;
  private readonly clock: Clock;
  private readonly checkWord: string;

  constructor(private readonly options: EncryptionOptions) {
    this.file = options.file ?? join(options.folder, KEY_FILE);
    this.clock = options.clock ?? Date.now;
    this.checkWord = options.checkWord ?? "basis-app";
  }

  private get newFile(): string {
    return `${this.file}.new`;
  }

  private get app(): string {
    return this.options.app ?? "basis-app";
  }

  /**
   * Reads the key file and the fingerprint; finishes an interrupted key change. Call once at start, after the
   * kinds are registered.
   */
  async load(): Promise<KeyState> {
    const { settings } = this.options;
    this.stored = await settings.get<StoredKey>(ENCRYPTION_KEYS.key);
    this.badFile = false;
    let fileKey: Buffer | null = null;
    try {
      fileKey = await readKeyFile(this.file);
    } catch {
      this.badFile = true;
    }
    this.use(fileKey);

    const pending = await settings.get<PendingChange>(ENCRYPTION_KEYS.change);
    let newKey: Buffer | null = null;
    try {
      newKey = await readKeyFile(this.newFile);
    } catch {
      newKey = null;
    }
    if (pending && newKey && fingerprint(newKey) === pending.fingerprint && this.current) {
      // Stopped in the middle of a change: values are sealed with either key; finish it.
      this.next = newKey;
      await this.finishChange(null).catch(() => undefined);
    } else if (pending && this.current && fingerprint(this.current) === pending.fingerprint) {
      // The new file was in place, the settings not yet.
      await this.adopt(this.current);
      await settings.set(ENCRYPTION_KEYS.change, null);
    } else if (newKey) {
      await rm(this.newFile, { force: true });
    }

    if (!this.current && !this.stored && !this.badFile && this.options.createOnFirstStart !== false)
      await this.create(null);
    else if (this.current && !this.stored) await this.adopt(this.current);
    if (this.state === "ready" && (await settings.get(ENCRYPTION_KEYS.checkWord)) === null)
      await settings.set(ENCRYPTION_KEYS.checkWord, this.seal(CHECK_PURPOSE, this.checkWord));
    return this.state;
  }

  /** Reads the key and fingerprint again after another process changed them (created, changed, restored). */
  async reload(): Promise<KeyState> {
    if (this.changing) return this.state;
    this.stored = await this.options.settings.get<StoredKey>(ENCRYPTION_KEYS.key);
    try {
      this.badFile = false;
      this.use(await readKeyFile(this.file));
    } catch {
      this.badFile = true;
      this.use(null);
    }
    return this.state;
  }

  get state(): KeyState {
    if (this.current)
      return !this.stored || this.stored.fingerprint === fingerprint(this.current)
        ? "ready"
        : "wrong";
    if (this.badFile) return "wrong";
    return this.stored ? "lost" : "missing";
  }

  /** Can secrets be sealed and read right now? */
  get ready(): boolean {
    return this.state === "ready";
  }

  /** Fingerprint of the key file, as on the emergency sheet; null without one. */
  get fingerprint(): string | null {
    return this.current ? fingerprint(this.current) : null;
  }

  /** Is the secrets folder on a volume of its own? (`stat().dev` against the data folder.) */
  ownVolume(): boolean | null {
    return ownVolume(this.options.folder, this.options.dataFolder);
  }

  /* ---------- One API for every secret ---------- */

  /** Seals a secret for a purpose (`seal.ts`, format `v1`). Throws when there is no fitting key. */
  seal(purpose: string, plain: string | Buffer): string {
    const key = this.next ?? (this.ready ? this.current : null);
    if (!key)
      throw new EncryptionError(409, this.state === "wrong" ? "keyMismatch" : "noKey", {
        app: this.app,
      });
    return sealWith(key, purpose, Buffer.isBuffer(plain) ? plain : Buffer.from(plain, "utf8"));
  }

  /** Opens a sealed secret; throws when it cannot be read with the key in place. */
  open(purpose: string, sealed: string): Buffer {
    const found = this.tryOpen(purpose, sealed);
    if (!found) throw new Error("The sealed value cannot be read with the key in place");
    return found;
  }

  /** Opens a sealed secret as text. */
  openText(purpose: string, sealed: string): string {
    return this.open(purpose, sealed).toString("utf8");
  }

  /** Can this value be read with the key in place? */
  readable(purpose: string, value: string): boolean {
    return this.tryOpen(purpose, value) !== null;
  }

  /** `{ seal, unseal }` for one purpose, as the mail part (`Secrets`) and other packages take it. */
  secrets(purpose: string): { seal(plain: string): string; unseal(sealed: string): string } {
    return {
      seal: (plain) => this.seal(purpose, plain),
      unseal: (sealed) => this.openText(purpose, sealed),
    };
  }

  /** A key for one purpose derived from the server key (HKDF-SHA256). Throws without a fitting key. */
  derive(purpose: string): Buffer {
    if (!this.ready || !this.current) throw new EncryptionError(409, "noKey", { app: this.app });
    return deriveKey(this.current, purpose);
  }

  /**
   * For `Backups` (`backupKey`): the server key itself; the backup derives its archive key from it (HKDF
   * "basis-backup") and records this key's fingerprint, the one on the emergency sheet. null without a fitting key.
   */
  async backupKey(): Promise<Buffer | null> {
    return this.ready && this.current ? Buffer.from(this.current) : null;
  }

  /**
   * The check word: a known word sealed in the settings. true = the key in place reads it (right key after a
   * restore), false = it does not, null = no key or no word yet.
   */
  async checkWordFits(): Promise<boolean | null> {
    if (!this.current) return null;
    const sealed = await this.options.settings.get<string>(ENCRYPTION_KEYS.checkWord);
    if (typeof sealed !== "string") return null;
    const word = this.tryOpen(CHECK_PURPOSE, sealed)?.toString("utf8");
    return word === this.checkWord || (this.options.earlierCheckWords ?? []).includes(word ?? "");
  }

  /** Registers a kind of encrypted values (the app, a package). */
  register(kind: SecretKind): void {
    this.kinds.register(kind);
  }

  /* ---------- Key ---------- */

  /**
   * Creates a key (from the Workbench, no restart). Never overwrites a key file. When an earlier key is lost, the
   * values sealed with it stay unreadable and must be entered again (the overview lists them).
   */
  async create(actor: string | null): Promise<KeyState> {
    if (this.state === "ready") throw new EncryptionError(409, "keyExists");
    if (this.current || this.badFile)
      throw new EncryptionError(409, "keyWrong", { file: this.file });
    const key = randomBytes(32);
    try {
      await writeKeyFile(this.file, key, true);
    } catch (error) {
      const e = error as NodeJS.ErrnoException;
      if (e.code === "EEXIST")
        throw new EncryptionError(409, "keyFileExists", { file: this.file, app: this.app });
      throw new EncryptionError(500, "keyWriteFailed", { file: this.file, message: e.message });
    }
    const replaced = this.stored?.fingerprint ?? null;
    this.use(key);
    await this.adopt(key);
    await this.options.settings.set(
      ENCRYPTION_KEYS.checkWord,
      this.seal(CHECK_PURPOSE, this.checkWord),
    );
    await this.record("encryption.key.created", actor, {
      fingerprint: fingerprint(key),
      ...(replaced ? { replaced } : {}),
    });
    return this.state;
  }

  /**
   * Changes the key: a new key file beside the old one, every registered value sealed anew (plain values get
   * encrypted on the way), a new check word, then the new file replaces the old. While it runs, `seal` uses the
   * new key and `open` reads both, so nothing is lost when it stops halfway: starting it again (or the next
   * `load`) finishes it. The old key is not kept – older backups need the old emergency sheet.
   */
  async changeKey(actor: string | null): Promise<KeyChange> {
    if (this.changing) throw new EncryptionError(409, "changeRunning");
    if (!this.ready || !this.current) throw new EncryptionError(409, "changeNeedsKey");
    this.changing = true;
    try {
      const { settings } = this.options;
      const pending = await settings.get<PendingChange>(ENCRYPTION_KEYS.change);
      let key: Buffer | null = null;
      if (pending) key = await readKeyFile(this.newFile).catch(() => null);
      if (!key || fingerprint(key) !== pending?.fingerprint) {
        key = randomBytes(32);
        try {
          await writeKeyFile(this.newFile, key, false);
        } catch (error) {
          throw new EncryptionError(500, "keyWriteFailed", {
            file: this.newFile,
            message: (error as Error).message,
          });
        }
        await settings.set(ENCRYPTION_KEYS.change, {
          fingerprint: fingerprint(key),
          startedAt: this.clock(),
        } satisfies PendingChange);
      }
      this.next = key;
      try {
        return await this.finishChange(actor);
      } catch (error) {
        if (error instanceof EncryptionError) throw error;
        await this.record("encryption.key.change", actor, { result: "interrupted" });
        throw new EncryptionError(500, "changeFailed", { message: (error as Error).message });
      }
    } finally {
      this.changing = false;
    }
  }

  private async finishChange(actor: string | null): Promise<KeyChange> {
    const old = this.current!;
    const key = this.next!;
    const result: KeyChange = {
      before: fingerprint(old),
      after: fingerprint(key),
      resealed: 0,
      encrypted: 0,
      unreadable: 0,
    };
    for (const kind of this.kinds.list()) {
      const updates: ResealedSecret[] = [];
      for (const v of await kind.list()) {
        if (v.value === null || v.value === "") continue;
        const purpose = v.purpose ?? kind.purpose;
        if (!isSealed(v.value)) {
          updates.push({
            ref: v.ref,
            before: v.value,
            value: sealWith(key, purpose, Buffer.from(v.value, "utf8")),
          });
          result.encrypted++;
          continue;
        }
        if (attempt(key, purpose, v.value)) continue;
        const plain = attempt(old, purpose, v.value);
        if (!plain) {
          result.unreadable++;
          continue;
        }
        updates.push({ ref: v.ref, before: v.value, value: sealWith(key, purpose, plain) });
        result.resealed++;
      }
      if (updates.length) await kind.replace(updates);
    }
    const { settings } = this.options;
    await settings.set(
      ENCRYPTION_KEYS.checkWord,
      sealWith(key, CHECK_PURPOSE, Buffer.from(this.checkWord, "utf8")),
    );
    await rename(this.newFile, this.file);
    this.next = null;
    this.use(key);
    await this.adopt(key);
    await settings.set(ENCRYPTION_KEYS.change, null);
    for (const kind of this.kinds.list()) await kind.afterChange?.().catch(() => undefined);
    await this.record("encryption.key.change", actor, { result: "ok", ...result });
    return result;
  }

  private use(key: Buffer | null): void {
    this.current = key ? Buffer.from(key) : null;
    if (key) this.key.set(key);
    else this.key.fill(0);
  }

  private async adopt(key: Buffer): Promise<void> {
    this.stored = { fingerprint: fingerprint(key), createdAt: this.clock() };
    await this.options.settings.set(ENCRYPTION_KEYS.key, this.stored);
  }

  private tryOpen(purpose: string, sealed: string): Buffer | null {
    if (!isSealed(sealed)) return null;
    for (const key of [this.current, this.next]) {
      if (!key) continue;
      const plain = attempt(key, purpose, sealed);
      if (plain) return plain;
    }
    return null;
  }

  /* ---------- Overview ---------- */

  async status(locale: Locale): Promise<EncryptionStatus> {
    const state = this.state;
    const own = this.ownVolume();
    const { kinds, issues } = await this.kinds.overview(locale, (p, v) => this.readable(p, v));
    const sheet = await this.sheetRecord();
    return {
      state,
      stateText: text(locale, STATE_TEXT[state]),
      fingerprint: this.fingerprint,
      expected: this.stored?.fingerprint ?? null,
      createdAt: this.stored?.createdAt ?? null,
      file: this.file,
      ownVolume: own,
      volumeWarning:
        own === false ? text(locale, "volumeWarning", { folder: this.options.folder }) : null,
      checkWord: await this.checkWordFits(),
      changeInterrupted:
        !this.changing && (await this.options.settings.get(ENCRYPTION_KEYS.change)) !== null,
      kinds,
      issues,
      sheet: {
        downloadedAt: sheet?.at ?? null,
        by: sheet?.by ?? null,
        current: !!sheet && sheet.fingerprint === this.fingerprint,
        codeUsedAt: sheet?.codeUsedAt ?? null,
      },
      notice: await this.notice(locale),
    };
  }

  /* ---------- Emergency sheet ---------- */

  private async sheetRecord(): Promise<SheetRecord | null> {
    return this.options.settings.get<SheetRecord>(ENCRYPTION_KEYS.sheet);
  }

  /**
   * Makes the emergency sheet (PDF) in the language of the person downloading it. Every sheet carries a new
   * emergency code; only its hash is stored, so the code of an earlier sheet stops working at once.
   */
  async sheet(
    by: { id: string | null; name: string },
    locale: Locale,
    extra: { trusted?: readonly { name: string; email: string; note: string }[] } = {},
  ): Promise<Buffer> {
    if (!this.ready || !this.current)
      throw new EncryptionError(409, this.state === "wrong" ? "keyMismatch" : "noKey", {
        app: this.app,
      });
    const code = newEmergencyCode();
    const at = this.clock();
    const fp = fingerprint(this.current);
    await this.options.settings.set(ENCRYPTION_KEYS.sheet, {
      fingerprint: fp,
      at,
      by: by.name,
      byId: by.id,
      codeHash: hashToken(code),
      codeUsedAt: null,
    } satisfies SheetRecord);
    await this.record("encryption.sheet", by.id, { fingerprint: fp });
    return sheetPdf({
      locale,
      app: this.app,
      version: this.options.version ?? "",
      by: by.name,
      at,
      ...(this.options.timeZone ? { timeZone: this.options.timeZone } : {}),
      keyText: keyToText(this.current),
      fingerprint: fp,
      address: String((await this.options.publicUrl?.()) ?? ""),
      emergencyPath: this.options.emergencyPath ?? "/emergency",
      code,
      ...(extra.trusted?.length ? { trusted: extra.trusted } : {}),
    });
  }

  /** For `Backups` (#33): was the emergency sheet with the current key downloaded? */
  async emergencySheetDownloaded(): Promise<boolean> {
    const sheet = await this.sheetRecord();
    return !!sheet && this.ready && sheet.fingerprint === this.fingerprint;
  }

  /** The notice for the overview: no sheet for the current key yet, or its emergency code was used. */
  async notice(locale: Locale): Promise<string | null> {
    if (!this.ready) return null;
    const sheet = await this.sheetRecord();
    if (!sheet || sheet.fingerprint !== this.fingerprint) return text(locale, "noticeNoSheet");
    if (sheet.codeUsedAt !== null) return text(locale, "noticeCodeUsed");
    return null;
  }

  /**
   * Does this input match the emergency code of the last sheet (not used yet)? Constant time. The sheet of an
   * app's earlier version keeps working after an import (#346): its code may be stored as an scrypt hash
   * (`scrypt$N$r$p$salt$hash`, Ablago), which is checked as such, a full scrypt run even for a wrong input.
   */
  async emergencyCodeFits(input: unknown): Promise<boolean> {
    const code = normalizeEmergencyCode(input);
    const sheet = await this.sheetRecord();
    if (sheet?.codeHash?.startsWith("scrypt$")) {
      const { ok } = await verifyPassword(code ?? "-", sheet.codeHash);
      return ok && code !== null && sheet.codeUsedAt === null;
    }
    const hash = hashToken(code ?? "-");
    const fits = !!sheet?.codeHash && sameSecret(hash, sheet.codeHash);
    return fits && code !== null && sheet!.codeUsedAt === null;
  }

  /** Marks the emergency code as used: it stops working, and the overview asks for a new sheet. */
  async emergencyCodeUsed(): Promise<void> {
    const sheet = await this.sheetRecord();
    if (!sheet || sheet.codeUsedAt !== null) return;
    await this.options.settings.set(ENCRYPTION_KEYS.sheet, { ...sheet, codeUsedAt: this.clock() });
  }

  private async record(action: string, actor: string | null, details: Record<string, unknown>) {
    try {
      await this.options.log?.record({ action, actor, details });
    } catch {
      // the log must not stop the key
    }
  }

  /* ---------- Restore with the key from the emergency sheet (#202) ---------- */

  /** For `Backups` (`keys`): the check word as stored, written into the manifest of every backup. */
  async sealedCheckWord(): Promise<string | null> {
    const sealed = await this.options.settings.get<string>(ENCRYPTION_KEYS.checkWord);
    return typeof sealed === "string" && isSealed(sealed) ? sealed : null;
  }

  /** Does a sealed check word open with `key` (not necessarily the one in place) and name a known word? */
  checkWordFitsWith(key: Buffer, sealed: string): boolean {
    if (!isSealed(sealed)) return false;
    const word = attempt(key, CHECK_PURPOSE, sealed)?.toString("utf8");
    if (word === undefined) return false;
    return word === this.checkWord || (this.options.earlierCheckWords ?? []).includes(word);
  }

  /**
   * After a backup made with `key` was put in place (#202):
   *
   * - `keep`: the backup had the key in place; only the stored fingerprint is read again;
   * - `adopt`: `key` becomes the server key; a key file in place is moved aside to
   *   `server.key.before-restore-<time>`, never deleted;
   * - `reencrypt`: the key in place stays; every registered value is sealed anew from `key` to it through the
   *   key change (`server.key` holds `key` for the moment and `server.key.new` the key in place), so an
   *   interruption is finished by the next `load` like any key change.
   *
   * Then the check word is set for the key in place, and the result names every kind that is not readable.
   */
  async afterRestore(
    key: Buffer,
    choice: "keep" | "adopt" | "reencrypt",
    actor: string | null,
  ): Promise<RestoredKey> {
    if (this.changing) throw new EncryptionError(409, "changeRunning");
    const { settings } = this.options;
    const restored = fingerprint(key);
    const before = this.fingerprint;
    let previousKeyFile: string | null = null;
    let resealed = 0;
    let done: RestoredKey["choice"];
    if (choice === "keep" || before === restored) {
      done = "kept";
      await this.reload();
      if (this.current && this.state === "wrong") await this.adopt(this.current);
    } else if (choice === "adopt" || !this.current) {
      done = "adopted";
      this.changing = true;
      try {
        const stamp = new Date(this.clock()).toISOString().replace(/\D/gu, "").slice(0, 14);
        const aside = `${this.file}.before-restore-${stamp}`;
        try {
          await rename(this.file, aside);
          previousKeyFile = aside;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        await rm(this.newFile, { force: true });
        await writeKeyFile(this.file, key, true);
        this.badFile = false;
        this.next = null;
        this.use(key);
        await this.adopt(key);
        await settings.set(ENCRYPTION_KEYS.change, null);
        for (const kind of this.kinds.list()) await kind.afterChange?.().catch(() => undefined);
      } catch (error) {
        if (error instanceof EncryptionError) throw error;
        throw new EncryptionError(500, "keyWriteFailed", {
          file: this.file,
          message: (error as Error).message,
        });
      } finally {
        this.changing = false;
      }
    } else {
      done = "reencrypted";
      const target = Buffer.from(this.current);
      this.changing = true;
      try {
        await writeKeyFile(this.newFile, target, false);
        await settings.set(ENCRYPTION_KEYS.change, {
          fingerprint: fingerprint(target),
          startedAt: this.clock(),
        } satisfies PendingChange);
        const temporary = `${this.file}.restore`;
        await writeKeyFile(temporary, key, false);
        await rename(temporary, this.file);
        this.use(key);
        this.next = target;
        resealed = (await this.finishChange(actor)).resealed;
      } catch (error) {
        if (error instanceof EncryptionError) throw error;
        await this.record("encryption.key.change", actor, { result: "interrupted" });
        throw new EncryptionError(500, "changeFailed", { message: (error as Error).message });
      } finally {
        this.changing = false;
      }
    }
    if (this.ready && (await this.checkWordFits()) !== true)
      await settings.set(ENCRYPTION_KEYS.checkWord, this.seal(CHECK_PURPOSE, this.checkWord));
    const readable = (p: string, v: string) => this.readable(p, v);
    const en = await this.kinds.overview("en", readable);
    const de = await this.kinds.overview("de", readable);
    const kinds = en.kinds.map((k, i) => ({
      id: k.id,
      label: { en: k.label, de: de.kinds[i]?.label ?? k.label },
      count: k.count,
      unreadable: k.unreadable,
      unencrypted: k.unencrypted,
      failed: k.failed,
    }));
    const result: RestoredKey = {
      choice: done,
      fingerprint: this.fingerprint,
      checkWord: await this.checkWordFits(),
      resealed,
      previousKeyFile,
      readable: this.ready && kinds.every((k) => k.unreadable === 0 && !k.failed),
      kinds,
    };
    await this.record("encryption.key.restored", actor, {
      choice: done,
      backup: restored,
      ...(before ? { before } : {}),
      after: result.fingerprint,
      readable: result.readable,
    });
    return result;
  }
}

/** What `afterRestore` did (#202); the same shape as the backup's `RestoreKeyOutcome`. */
export interface RestoredKey {
  choice: "kept" | "adopted" | "reencrypted";
  fingerprint: string | null;
  checkWord: boolean | null;
  resealed: number;
  previousKeyFile: string | null;
  readable: boolean;
  kinds: Array<{
    id: string;
    label: Label;
    count: number;
    unreadable: number;
    unencrypted: number;
    failed: boolean;
  }>;
}

const STATE_TEXT: Record<KeyState, TextKey> = {
  ready: "stateReady",
  missing: "stateMissing",
  lost: "stateLost",
  wrong: "stateWrong",
};

function attempt(key: Buffer, purpose: string, sealed: string): Buffer | null {
  try {
    return unsealWith(key, purpose, sealed);
  } catch {
    return null;
  }
}
