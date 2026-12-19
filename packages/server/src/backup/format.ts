// From Ablago (motom001/dms), server/src/sicherung/sicherungsformat.ts.
/**
 * File format of a backup archive, version 1 (dependency-free: node:crypto and node:zlib).
 *
 *   "BASIS-BACKUP v1\n"            16 bytes, readable when the file is opened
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
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { createGunzip, createGzip } from "node:zlib";
import { BackupError } from "./ports.js";

export const MAGIC = Buffer.from("BASIS-BACKUP v1\n", "latin1");
export const FORMAT = 1;
/** HKDF "info" of the archive key: the archive key is derived from the app's key, never the key itself. */
export const PURPOSE = "basis-backup";
/** Description of the key derivation in the header; fixed in code because the header is authenticated. */
export const DERIVATION = `HKDF-SHA256 "${PURPOSE}" from the app key`;
/** File extension of an archive. */
export const EXTENSION = ".backup";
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
export const deriveKey = (key: Buffer) =>
  Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), PURPOSE, 32));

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
async function* entryBytes(entries: AsyncIterable<Entry>): AsyncGenerator<Buffer> {
  for await (const e of entries) {
    const head = Buffer.from(JSON.stringify(e.head), "utf8");
    yield Buffer.concat([Buffer.from(e.kind, "latin1"), u32(head.length), head]);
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
): Promise<Written> {
  const nonce = randomBytes(12);
  const header: FileHeader = {
    format: FORMAT,
    method: "AES-256-GCM",
    derivation: DERIVATION,
    compression: "gzip",
    fingerprint: keyFingerprint,
    nonce: nonce.toString("base64url"),
  };
  const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
  const preamble = Buffer.concat([MAGIC, u32(headerBytes.length), headerBytes]);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(preamble);
  const hash = createHash("sha256");
  const file = await open(target, "wx", 0o600);
  let bytes = 0;
  try {
    const write = async (b: Buffer) => {
      if (!b.length) return;
      hash.update(b);
      bytes += b.length;
      await file.write(b);
    };
    await write(preamble);
    let plain = 0;
    const source = Readable.from(
      (async function* () {
        for await (const b of entryBytes(entries)) {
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
  return { bytes, sha256: hash.digest("hex") };
}

/** SHA-256 of a file (checksum check of the list). */
export async function sha256Of(
  path: string,
  progress: (bytes: number) => void = () => {},
): Promise<string> {
  const h = createHash("sha256");
  let n = 0;
  for await (const c of createReadStream(path)) {
    h.update(c as Buffer);
    n += (c as Buffer).length;
    progress(n);
  }
  return h.digest("hex");
}

/** Reads only the unencrypted header (fingerprint), without a key. */
export async function readHeader(path: string): Promise<{ header: FileHeader; preamble: Buffer }> {
  const f = await open(path, "r");
  try {
    const start = Buffer.alloc(MAGIC.length + 4);
    const { bytesRead } = await f.read(start, 0, start.length, 0);
    if (bytesRead < start.length || !start.subarray(0, MAGIC.length).equals(MAGIC))
      throw new BackupError(422, "format.notBackup");
    const length = start.readUInt32BE(MAGIC.length);
    if (length > HEADER_MAX) throw new BackupError(422, "format.headerDamaged");
    const headerBytes = Buffer.alloc(length);
    await f.read(headerBytes, 0, length, start.length);
    let header: FileHeader;
    try {
      header = JSON.parse(headerBytes.toString("utf8")) as FileHeader;
    } catch {
      throw new BackupError(422, "format.headerDamaged");
    }
    if (header.format !== FORMAT)
      throw new BackupError(422, "format.unknownFormat", { format: header.format, known: FORMAT });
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
  path: string,
  key: Buffer,
  progress: (bytes: number) => void = () => {},
): AsyncGenerator<ReadEntry> {
  const { preamble, header } = await readHeader(path);
  // Size and tag from one handle, so the file cannot change between them (CodeQL js/file-system-race).
  const tag = Buffer.alloc(16);
  const f = await open(path, "r");
  let size: number;
  try {
    size = (await f.stat()).size;
    if (size < preamble.length + 16) throw new BackupError(422, "format.truncated");
    await f.read(tag, 0, 16, size - 16);
  } finally {
    await f.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(header.nonce, "base64url"));
  decipher.setAAD(preamble);
  decipher.setAuthTag(tag);
  let read = preamble.length;
  const secret = createReadStream(path, { start: preamble.length, end: size - 17 });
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
      const kind = (await reader.read(1)).toString("latin1") as EntryKind;
      if (!["M", "D", "E"].includes(kind)) throw new BackupError(422, "format.damagedEntry");
      const head = JSON.parse(
        (await reader.read((await reader.read(4)).readUInt32BE())).toString("utf8"),
      ) as Record<string, unknown>;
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
