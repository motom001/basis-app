// From Ablago (motom001/dms), server/src/sicherung/sicherungsformat.ts.
/**
 * File format of a backup archive, version 1 (dependency-free: node:crypto and node:zlib).
 *
 *   "BASIS-BACKUP v1\n"            first line, readable when the file is opened (the app's own: file-format.ts)
 *   u32 length + header (JSON)      method, fingerprint of the key, nonce – not encrypted, but authenticated as
 *                                   additional data (AAD)
 *   ciphertext                      AES-256-GCM over gzip over the entries
 *   16 bytes GCM tag                checked only at the end: a reader takes nothing over before
 *
 * Entries (after decrypting and unpacking), one after the other:
 *   u8 kind + u32 length + head (JSON) + chunks (u32 length + bytes)… + u32 0
 *   kind M = manifest, D = item of a source (file, database copy …), E = end
 * So items of any size stream through without knowing their size in advance.
 *
 * Limit: AES-GCM with one nonce per file encrypts at most about 64 GB (2^32 blocks of 16 bytes) – no issue for a
 * household or small office; a larger backup would need a new format.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { crc32, createGunzip, createGzip } from "node:zlib";
import { BASIS_FORMAT, type BackupFormat, type RawEntry } from "./file-format.js";
import { BackupError } from "./ports.js";

const KB = 1024;
/** Size of the chunks in the archive. */
const CHUNK = 1024 * KB;
/** Largest header we read. */
const HEADER_MAX = 64 * KB;

export interface FileHeader {
  format: number;
  method: string;
  derivation: string;
  compression: string;
  fingerprint: string;
  nonce: string;
}
export type EntryKind = "M" | "D" | "E";
export interface Entry {
  kind: EntryKind;
  head: Record<string, unknown>;
  data?: AsyncIterable<Buffer | Uint8Array> | Buffer;
}

/** The archive key derived from the app's key. */
export const deriveKey = (key: Buffer, format: BackupFormat = BASIS_FORMAT) =>
  Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), format.purpose, 32));

/** Fingerprint of a key as on the emergency sheet: 16 hex digits in groups of four. */
export const fingerprint = (key: Buffer) =>
  createHash("sha256")
    .update(key)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase()
    .match(/.{4}/g)!
    .join("-");

/** A key from its text form (base64url, 32 bytes; spaces do not count); null = not a key. */
export function keyFromText(value: string): Buffer | null {
  const raw = value.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
  const key = Buffer.from(raw, "base64url");
  return key.length === 32 ? key : null;
}

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** Entries as bytes (not yet packed or encrypted). */
async function* entryBytes(
  entries: AsyncIterable<Entry>,
  format: BackupFormat,
): AsyncGenerator<Buffer> {
  for await (const e of entries) {
    const raw: RawEntry = format.entry?.write({ kind: e.kind, head: e.head }) ?? e;
    if (!/^[A-Z]$/.test(raw.kind)) throw new Error(`Entry kind "${raw.kind}" is not one letter.`);
    const head = Buffer.from(JSON.stringify(raw.head), "utf8");
    yield Buffer.concat([Buffer.from(raw.kind, "latin1"), u32(head.length), head]);
    if (e.data) {
      const source = Buffer.isBuffer(e.data) ? [e.data] : e.data;
      for await (const raw of source) {
        const c = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        for (let i = 0; i < c.length; i += CHUNK) {
          const part = c.subarray(i, i + CHUNK);
          yield Buffer.concat([u32(part.length), part]);
        }
      }
    }
    yield u32(0);
  }
}

export interface Written {
  bytes: number;
  sha256: string;
  /** CRC-32 of the file: the ZIP envelope of a download needs it at its start. */
  crc32: number;
}

/**
 * Writes an archive to `target` (the file must not exist yet). `key` is the archive key (`deriveKey`).
 * `progress` gets the number of unencrypted bytes processed so far.
 */
export async function writeArchive(
  target: string,
  key: Buffer,
  keyFingerprint: string,
  entries: AsyncIterable<Entry>,
  progress: (bytes: number) => void = () => {},
  format: BackupFormat = BASIS_FORMAT,
): Promise<Written> {
  const nonce = randomBytes(12);
  const header: FileHeader = {
    format: format.version,
    method: "AES-256-GCM",
    derivation: format.derivation,
    compression: "gzip",
    fingerprint: keyFingerprint,
    nonce: nonce.toString("base64url"),
  };
  const headerBytes = Buffer.from(JSON.stringify(format.header?.write(header) ?? header), "utf8");
  const preamble = Buffer.concat([
    Buffer.from(format.firstLine, "latin1"),
    u32(headerBytes.length),
    headerBytes,
  ]);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(preamble);
  const hash = createHash("sha256");
  const file = await open(target, "wx", 0o600);
  let bytes = 0;
  let crc = 0;
  try {
    const write = async (b: Buffer) => {
      if (!b.length) return;
      hash.update(b);
      crc = crc32(b, crc);
      bytes += b.length;
      await file.write(b);
    };
    await write(preamble);
    let plain = 0;
    const source = Readable.from(
      (async function* () {
        for await (const b of entryBytes(entries, format)) {
          plain += b.length;
          progress(plain);
          yield b;
        }
      })(),
    );
    const gzip = createGzip({ level: 3 });
    source.pipe(gzip);
    source.on("error", (e) => gzip.destroy(e));
    try {
      for await (const z of gzip) await write(cipher.update(z as Buffer));
    } catch (e) {
      // Close the source: ends the generators and with them open snapshots of the sources.
      source.destroy();
      gzip.destroy();
      await new Promise((r) => setImmediate(r));
      throw e;
    }
    await write(cipher.final());
    await write(cipher.getAuthTag());
    await file.sync();
  } finally {
    await file.close();
  }
  return { bytes, sha256: hash.digest("hex"), crc32: crc };
}

/**
 * Where a backup lies: a file of its own, or a part of another file – the unchanged backup inside its ZIP
 * (`envelope.ts`), stored without compression and therefore in one piece. Then only that part is read.
 */
export type Location = string | { path: string; start: number; size: number };
export const partOf = async (at: Location): Promise<Exclude<Location, string>> =>
  typeof at === "string" ? { path: at, start: 0, size: (await stat(at)).size } : at;

/** SHA-256 of a backup (checksum check of the list). */
export async function sha256Of(
  at: Location,
  progress: (bytes: number) => void = () => {},
): Promise<string> {
  const h = createHash("sha256");
  const part = await partOf(at);
  if (!part.size) return h.digest("hex");
  let n = 0;
  const end = part.start + part.size - 1;
  for await (const c of createReadStream(part.path, { start: part.start, end })) {
    h.update(c as Buffer);
    n += (c as Buffer).length;
    progress(n);
  }
  return h.digest("hex");
}

/** Reads only the unencrypted header (fingerprint), without a key. */
export async function readHeader(
  at: Location,
  format: BackupFormat = BASIS_FORMAT,
): Promise<{ header: FileHeader; preamble: Buffer }> {
  const part = await partOf(at);
  const first = Buffer.from(format.firstLine, "latin1");
  const f = await open(part.path, "r");
  try {
    const start = Buffer.alloc(first.length + 4);
    const { bytesRead } = await f.read(start, 0, Math.min(start.length, part.size), part.start);
    if (bytesRead < start.length || !start.subarray(0, first.length).equals(first))
      throw new BackupError(422, "format.notBackup");
    const length = start.readUInt32BE(first.length);
    if (length > HEADER_MAX || start.length + length > part.size)
      throw new BackupError(422, "format.headerDamaged");
    const headerBytes = Buffer.alloc(length);
    await f.read(headerBytes, 0, length, part.start + start.length);
    let header: FileHeader | null;
    try {
      const raw = JSON.parse(headerBytes.toString("utf8")) as Record<string, unknown>;
      header = format.header ? format.header.read(raw) : (raw as unknown as FileHeader);
    } catch {
      header = null;
    }
    if (!header) throw new BackupError(422, "format.headerDamaged");
    if (header.format !== format.version)
      throw new BackupError(422, "format.unknownFormat", {
        format: header.format,
        known: format.version,
      });
    return { header, preamble: Buffer.concat([start, headerBytes]) };
  } finally {
    await f.close();
  }
}

/** Reads exactly as many bytes from a stream as asked for. */
class ByteReader {
  private buffers: Buffer[] = [];
  private stock = 0;
  constructor(private source: AsyncIterator<Buffer>) {}
  async read(n: number): Promise<Buffer> {
    while (this.stock < n) {
      const { value, done } = await this.source.next();
      if (done) throw new BackupError(422, "format.truncated");
      const b = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
      this.buffers.push(b);
      this.stock += b.length;
    }
    const all = this.buffers.length === 1 ? this.buffers[0]! : Buffer.concat(this.buffers);
    this.buffers = all.length > n ? [all.subarray(n)] : [];
    this.stock = all.length - n;
    return all.subarray(0, n);
  }
  async end(): Promise<boolean> {
    if (this.stock) return false;
    const { value, done } = await this.source.next();
    if (done) return true;
    const b = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
    if (b.length) {
      this.buffers.push(b);
      this.stock += b.length;
    }
    return !b.length ? this.end() : false;
  }
}

export interface ReadEntry {
  kind: EntryKind;
  head: Record<string, unknown>;
  data: AsyncGenerator<Buffer>;
}

/**
 * Reads an archive entry by entry. Each entry must be read completely (or is skipped) before the next one comes.
 * Whether the file is genuine is only certain once everything is read (GCM tag) – until then nothing may be taken
 * over for good. With a wrong key or a changed file, reading throws at the latest at the end.
 */
export async function* readArchive(
  at: Location,
  key: Buffer,
  progress: (bytes: number) => void = () => {},
  format: BackupFormat = BASIS_FORMAT,
): AsyncGenerator<ReadEntry> {
  const { preamble, header } = await readHeader(at, format);
  // Size and tag from one handle, so the file cannot change between them (CodeQL js/file-system-race).
  const tag = Buffer.alloc(16);
  const path = typeof at === "string" ? at : at.path;
  const start = typeof at === "string" ? 0 : at.start;
  const f = await open(path, "r");
  let end: number;
  try {
    end = start + (typeof at === "string" ? (await f.stat()).size : at.size);
    if (end - start < preamble.length + 16) throw new BackupError(422, "format.truncated");
    await f.read(tag, 0, 16, end - 16);
  } finally {
    await f.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(header.nonce, "base64url"));
  decipher.setAAD(preamble);
  decipher.setAuthTag(tag);
  let read = preamble.length;
  const secret = createReadStream(path, { start: start + preamble.length, end: end - 17 });
  secret.on("data", (c) => {
    read += (c as Buffer).length;
    progress(read);
  });
  const gunzip = createGunzip();
  secret.pipe(decipher).pipe(gunzip);
  secret.on("error", (e: Error) => gunzip.destroy(e));
  decipher.on("error", (e: Error) =>
    gunzip.destroy(/auth/i.test(e.message) ? new BackupError(422, "format.wrongKey") : e),
  );
  const reader = new ByteReader(gunzip[Symbol.asyncIterator]());
  try {
    for (;;) {
      const letter = (await reader.read(1)).toString("latin1");
      if (!/^[A-Z]$/.test(letter)) throw new BackupError(422, "format.damagedEntry");
      const raw: RawEntry = {
        kind: letter,
        head: JSON.parse(
          (await reader.read((await reader.read(4)).readUInt32BE())).toString("utf8"),
        ) as Record<string, unknown>,
      };
      const known = format.entry ? format.entry.read(raw) : raw;
      if (!known || !["M", "D", "E"].includes(known.kind))
        throw new BackupError(422, "format.damagedEntry");
      const kind = known.kind as EntryKind;
      const head = known.head;
      let finished = false;
      const data = (async function* () {
        for (;;) {
          const n = (await reader.read(4)).readUInt32BE();
          if (!n) {
            finished = true;
            return;
          }
          yield await reader.read(n);
        }
      })();
      yield { kind, head, data };
      if (!finished)
        for await (const _ of data) {
          /* skip the rest */
        }
      if (kind === "E") break;
    }
    if (!(await reader.end())) throw new BackupError(422, "format.trailingData");
  } catch (e) {
    secret.destroy();
    const z = e as NodeJS.ErrnoException;
    if (typeof z.code === "string" && z.code.startsWith("Z_"))
      throw new BackupError(422, "format.wrongKey");
    if (e instanceof SyntaxError) throw new BackupError(422, "format.damagedEntry");
    throw e;
  } finally {
    // Also when only the start is read (manifest): close the file.
    if (!secret.destroyed) secret.destroy();
    if (!gunzip.destroyed) gunzip.destroy();
  }
}

/** All bytes of an entry (for small entries such as the manifest). */
export async function collect(data: AsyncIterable<Buffer>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const c of data) parts.push(c);
  return Buffer.concat(parts);
}
