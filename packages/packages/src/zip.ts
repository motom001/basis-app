/**
 * Reads ZIP archives (stored or deflate) with limits against ZIP bombs: number of files, unpacked size, a budget
 * shared by several archives, no absolute paths or `..`, no duplicates, no encryption, CRC checked.
 * From Ablago (motom001/dms), path server/src/pakete/verwaltung/zip-lesen.ts.
 */
import zlib from "node:zlib";

import { MB } from "./fetch.js";

export { MB };

/** Files of an archive that count toward a limit of their own instead of `unpacked`, e.g. everything under `code/`. */
export interface ZipPart {
  /** Which paths belong to it; tested on the path in the archive. */
  path: RegExp;
  /** Unpacked size of its files together. */
  max: number;
  /** Key of the `ZipError` when there is more; its value `max` is in MB. */
  key: string;
}

/** Limits when unpacking; `budget` is shared by several archives (bundle) and counts every file. */
export interface ZipLimits {
  files: number;
  unpacked: number;
  /** A file counts toward the first part its path fits, else toward `unpacked`. */
  parts?: readonly ZipPart[];
  budget?: { rest: number };
}

/**
 * Limits of a package. Code counts on its own: the manifest check allows `CODE_MAX` (64 MB) and names what is too
 * large; twice that is only the guard while unpacking.
 */
export const PACKAGE_ZIP_LIMITS: ZipLimits = {
  files: 500,
  unpacked: 20 * MB,
  parts: [{ path: /^code\//, max: 128 * MB, key: "zip.codeTooLarge" }],
};

/** Why an archive is refused; the caller translates `key`. */
export class ZipError extends Error {
  constructor(
    readonly key: string,
    readonly values: Record<string, string> = {},
  ) {
    super(`${key} ${JSON.stringify(values)}`);
  }
}

const crc32 = (b: Uint8Array): number =>
  (zlib as unknown as { crc32(d: Uint8Array): number }).crc32(b) >>> 0;

interface Entry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  csize: number;
  usize: number;
  local: number;
}

function entries(buf: Buffer, max: number): Entry[] {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) throw new ZipError("zip.broken");
  const count = buf.readUInt16LE(e + 10);
  if (count > max) throw new ZipError("zip.tooManyFiles", { max: String(max) });
  let p = buf.readUInt32LE(e + 16);
  const list: Entry[] = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError("zip.broken");
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    list.push({
      name: buf.toString("utf8", p + 46, p + 46 + nlen).replace(/\\/g, "/"),
      flags: buf.readUInt16LE(p + 8),
      method: buf.readUInt16LE(p + 10),
      crc: buf.readUInt32LE(p + 16),
      csize: buf.readUInt32LE(p + 20),
      usize: buf.readUInt32LE(p + 24),
      local: buf.readUInt32LE(p + 42),
    });
    p += 46 + nlen + elen + clen;
  }
  return list;
}

/** File names of an archive without unpacking (e.g. to tell a bundle from a single package). */
export const zipNames = (data: Uint8Array, max = PACKAGE_ZIP_LIMITS.files): string[] =>
  entries(Buffer.from(data.buffer, data.byteOffset, data.byteLength), max).map((x) => x.name);

/** Reads an archive with limits. */
export function readZip(
  data: Uint8Array,
  limits: ZipLimits = PACKAGE_ZIP_LIMITS,
): Map<string, Uint8Array> {
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const files = new Map<string, Uint8Array>();
  const parts = (limits.parts ?? []).map((part) => ({ ...part, size: 0 }));
  let total = 0;
  for (const { name, flags, method, crc, csize, usize, local } of entries(buf, limits.files)) {
    if (name.endsWith("/")) continue;
    if (flags & 1) throw new ZipError("zip.encrypted");
    if (name.startsWith("/") || /^[A-Za-z]:/.test(name) || name.split("/").includes(".."))
      throw new ZipError("zip.badName", { name });
    if (files.has(name)) throw new ZipError("zip.twice", { name });
    // Not `test`: with the flag `g` or `y` it remembers its position and skips files.
    const part = parts.find((p) => name.search(p.path) >= 0);
    if (part) {
      part.size += usize;
      if (part.size > part.max)
        throw new ZipError(part.key, { max: String(Math.round(part.max / MB)) });
    } else {
      total += usize;
      if (total > limits.unpacked)
        throw new ZipError("zip.tooLarge", { max: String(Math.round(limits.unpacked / MB)) });
    }
    if (limits.budget && (limits.budget.rest -= usize) < 0) throw new ZipError("zip.budget");
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50)
      throw new ZipError("zip.broken");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    let out: Uint8Array;
    if (method === 0) out = new Uint8Array(raw);
    else if (method === 8)
      try {
        out = new Uint8Array(zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, usize) }));
      } catch {
        throw new ZipError("zip.broken");
      }
    else throw new ZipError("zip.method", { method: String(method) });
    if (out.length !== usize || crc32(out) !== crc) throw new ZipError("zip.broken");
    files.set(name, out);
  }
  return files;
}

/** Writes a ZIP (deflate). For tests and the registry tools; the app only reads. */
export function writeZip(files: ReadonlyArray<[string, Uint8Array]>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name, "utf8");
    const raw = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(raw.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(raw.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    parts.push(local, n, raw);
    central.push(c, n);
    offset += 30 + n.length + raw.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}
