// From Ablago (motom001/dms), server/src/formate/zip-huelle.ts and zip.ts.
/**
 * ZIP around one large file: a few small entries and last the large file, all stored without compression. The large
 * one is streamed from its place, never held in memory. The same input gives the same bytes, so any range can be
 * delivered on its own (continue after an interruption) without storing the ZIP. ZIP64 from 4 GiB on.
 *
 * The CRC-32 of the large file stands in its local header when it is known. Otherwise (older backups) it follows the
 * data and is worked out while reading; whoever asks only for a part behind it waits until the file was read once.
 *
 * `readZipDirectory` reads the table of contents of a ZIP on disk (also ZIP64) without loading it.
 */
import { open, type FileHandle } from "node:fs/promises";
import { Readable } from "node:stream";
import { crc32 } from "node:zlib";

export interface Range {
  start: number;
  /** Included. */
  end: number;
}
export interface SmallEntry {
  name: string;
  data: Buffer;
}
export interface LargeEntry {
  name: string;
  size: number;
  /** CRC-32 of the file, when known beforehand. */
  crc32: number | null;
  read(range: Range): AsyncIterable<Buffer>;
}
export interface Zip {
  size: number;
  zip64: boolean;
  open(range: Range): Readable;
}

const FULL = 0xffffffff;
const UTF8 = 0x0800;
const CRC_FOLLOWS = 0x0008;
type Part = { length: number } & (
  | { kind: "bytes"; bytes: Buffer }
  | { kind: "file" }
  | { kind: "withCrc"; build: (crc: number) => Buffer }
);
interface Fields {
  crc: number;
  size: number;
  flags: number;
  version: number;
  extra: Buffer;
}
const NOTHING = Buffer.alloc(0);

/** DOS time and date (local). */
const dosTime = (d: Date) => ({
  time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
  date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
});
type DosTime = ReturnType<typeof dosTime>;

function localHeader(name: Buffer, f: Fields, t: DosTime): Buffer {
  const b = Buffer.alloc(30);
  b.writeUInt32LE(0x04034b50, 0);
  b.writeUInt16LE(f.version, 4);
  b.writeUInt16LE(f.flags, 6);
  b.writeUInt16LE(t.time, 10);
  b.writeUInt16LE(t.date, 12);
  b.writeUInt32LE(f.crc, 14);
  b.writeUInt32LE(f.size, 18);
  b.writeUInt32LE(f.size, 22);
  b.writeUInt16LE(name.length, 26);
  b.writeUInt16LE(f.extra.length, 28);
  return Buffer.concat([b, name, f.extra]);
}

function directoryEntry(name: Buffer, f: Fields, offset: number, t: DosTime): Buffer {
  const b = Buffer.alloc(46);
  b.writeUInt32LE(0x02014b50, 0);
  b.writeUInt16LE(0x0300 | Math.max(30, f.version), 4);
  b.writeUInt16LE(f.version, 6);
  b.writeUInt16LE(f.flags, 8);
  b.writeUInt16LE(t.time, 12);
  b.writeUInt16LE(t.date, 14);
  b.writeUInt32LE(f.crc, 16);
  b.writeUInt32LE(f.size, 20);
  b.writeUInt32LE(f.size, 24);
  b.writeUInt16LE(name.length, 28);
  b.writeUInt16LE(f.extra.length, 30);
  b.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  b.writeUInt32LE(offset, 42);
  return Buffer.concat([b, name, f.extra]);
}

/** Extra field for ZIP64 (id 1): size, packed size. */
function zip64Extra(size: number): Buffer {
  const b = Buffer.alloc(20);
  b.writeUInt16LE(0x0001, 0);
  b.writeUInt16LE(16, 2);
  b.writeBigUInt64LE(BigInt(size), 4);
  b.writeBigUInt64LE(BigInt(size), 12);
  return b;
}

/** End of the directory, with the ZIP64 record and its locator before it when needed. */
function directoryEnd(count: number, size: number, start: number, zip64: boolean): Buffer {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(zip64 ? FULL : size, 12);
  end.writeUInt32LE(zip64 ? FULL : start, 16);
  if (!zip64) return end;
  const record = Buffer.alloc(56);
  record.writeUInt32LE(0x06064b50, 0);
  record.writeBigUInt64LE(44n, 4);
  record.writeUInt16LE(45, 12);
  record.writeUInt16LE(45, 14);
  record.writeBigUInt64LE(BigInt(count), 24);
  record.writeBigUInt64LE(BigInt(count), 32);
  record.writeBigUInt64LE(BigInt(size), 40);
  record.writeBigUInt64LE(BigInt(start), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(start + size), 8);
  locator.writeUInt32LE(1, 16);
  return Buffer.concat([record, locator, end]);
}

/** What stands behind the large file when its CRC-32 was not known at its start. */
function descriptor(crc: number, size: number, zip64: boolean): Buffer {
  const b = Buffer.alloc(zip64 ? 24 : 16);
  b.writeUInt32LE(0x08074b50, 0);
  b.writeUInt32LE(crc, 4);
  if (zip64) {
    b.writeBigUInt64LE(BigInt(size), 8);
    b.writeBigUInt64LE(BigInt(size), 16);
  } else {
    b.writeUInt32LE(size, 8);
    b.writeUInt32LE(size, 12);
  }
  return b;
}

/**
 * Builds the ZIP: first the small entries, then the large file. `time` stands in every entry (the same bytes on every
 * request: never "now"). `zip64` forces ZIP64 (tests); otherwise it applies from 4 GiB on.
 */
export function zipAround(
  small: SmallEntry[],
  large: LargeEntry,
  time: Date,
  zip64?: boolean,
): Zip {
  const t = dosTime(time);
  const parts: Part[] = [];
  const directory: Array<(crc: number) => Buffer> = [];
  let offset = 0;
  const add = (p: Part) => {
    parts.push(p);
    offset += p.length;
  };
  const addBytes = (bytes: Buffer) => add({ kind: "bytes", bytes, length: bytes.length });
  let names = 0;
  for (const e of small) {
    const name = Buffer.from(e.name, "utf8");
    names += name.length;
    const size = e.data.length;
    const f: Fields = { crc: crc32(e.data), size, flags: UTF8, version: 20, extra: NOTHING };
    const at = offset;
    addBytes(localHeader(name, f, t));
    addBytes(e.data);
    directory.push(() => directoryEntry(name, f, at, t));
  }
  const name = Buffer.from(large.name, "utf8");
  // A generous estimate of everything but the end: header, extra fields, descriptor and directory.
  const estimate = offset + large.size + 200 + 2 * name.length + 46 * small.length + names;
  const big = zip64 ?? estimate >= FULL;
  const follows = large.crc32 === null;
  const fields = (crc: number, withSize: boolean): Fields => ({
    crc,
    size: big ? FULL : withSize ? large.size : 0,
    flags: UTF8 | (follows ? CRC_FOLLOWS : 0),
    version: big ? 45 : 20,
    extra: big ? zip64Extra(withSize ? large.size : 0) : NOTHING,
  });
  const at = offset;
  addBytes(localHeader(name, fields(large.crc32 ?? 0, !follows), t));
  add({ kind: "file", length: large.size });
  if (follows)
    add({
      kind: "withCrc",
      length: descriptor(0, 0, big).length,
      build: (crc) => descriptor(crc, large.size, big),
    });
  directory.push((crc) => directoryEntry(name, fields(crc, true), at, t));
  const start = offset;
  const end = (crc: number) => {
    const d = Buffer.concat(directory.map((f) => f(crc)));
    return Buffer.concat([d, directoryEnd(directory.length, d.length, start, big)]);
  };
  if (follows) add({ kind: "withCrc", length: end(0).length, build: end });
  else addBytes(end(large.crc32!));
  return { size: offset, zip64: big, open: (r) => Readable.from(readParts(parts, large, r)) };
}

/** CRC-32 of the whole file, when a part behind it needs it and nobody has read it yet. */
async function crcOf(f: LargeEntry): Promise<number> {
  let crc = 0;
  if (f.size) for await (const b of f.read({ start: 0, end: f.size - 1 })) crc = crc32(b, crc);
  return crc;
}

async function* readParts(parts: Part[], large: LargeEntry, r: Range): AsyncGenerator<Buffer> {
  let crc = large.crc32;
  let offset = 0;
  for (const p of parts) {
    const from = Math.max(r.start, offset) - offset;
    const to = Math.min(r.end, offset + p.length - 1) - offset;
    offset += p.length;
    if (to < from) continue;
    if (p.kind === "bytes") yield p.bytes.subarray(from, to + 1);
    else if (p.kind === "withCrc") {
      crc ??= await crcOf(large);
      yield p.build(crc).subarray(from, to + 1);
    } else {
      // Read from the start: work out the CRC on the way, then nobody has to read the file twice.
      let running = from === 0 && crc === null ? 0 : null;
      for await (const chunk of large.read({ start: from, end: to })) {
        if (running !== null) running = crc32(chunk, running);
        yield chunk;
      }
      if (running !== null && to === p.length - 1) crc = running;
    }
  }
}

/* ---------- Reading ---------- */

export interface DirectoryEntry {
  name: string;
  /** 0 = stored without compression. */
  method: number;
  flags: number;
  size: number;
  packed: number;
  /** Where the data begins in the file (behind the local header). */
  start: number;
}

/** Why a ZIP can't be read: not a ZIP, incomplete (e.g. an aborted download) or too many entries. */
export class ZipError extends Error {
  constructor(readonly reason: "not-a-zip" | "incomplete" | "too-many") {
    super(`ZIP: ${reason}`);
    this.name = "ZipError";
  }
}

async function readAt(f: FileHandle, start: number, length: number): Promise<Buffer> {
  const b = Buffer.alloc(length);
  const { bytesRead } = await f.read(b, 0, length, start);
  if (bytesRead < length) throw new ZipError("incomplete");
  return b;
}

/** Where the directory stands: count, size and start, from the end (or the ZIP64 record before it). */
async function findDirectory(f: FileHandle, size: number) {
  const n = Math.min(size, 22 + 0xffff);
  const tail = await readAt(f, size - n, n);
  const at = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]), n - 22);
  if (at < 0) throw new ZipError("incomplete");
  const found = {
    count: tail.readUInt16LE(at + 10),
    size: tail.readUInt32LE(at + 12),
    start: tail.readUInt32LE(at + 16),
  };
  const full = found.count === 0xffff || found.size === FULL || found.start === FULL;
  if (!full || at < 20 || tail.readUInt32LE(at - 20) !== 0x07064b50) return found;
  const record = await readAt(f, Number(tail.readBigUInt64LE(at - 12)), 56);
  if (record.readUInt32LE(0) !== 0x06064b50) throw new ZipError("incomplete");
  return {
    count: Number(record.readBigUInt64LE(32)),
    size: Number(record.readBigUInt64LE(40)),
    start: Number(record.readBigUInt64LE(48)),
  };
}

/** Values from the ZIP64 field (id 1): only those that are full (0xFFFFFFFF) in the fixed part, in this order. */
function withZip64(extra: Buffer, values: [size: number, packed: number, local: number]) {
  for (let p = 0; p + 4 <= extra.length; p += 4 + extra.readUInt16LE(p + 2)) {
    if (extra.readUInt16LE(p) !== 0x0001) continue;
    const end = p + 4 + extra.readUInt16LE(p + 2);
    let q = p + 4;
    for (let i = 0; i < values.length; i++)
      if (values[i] === FULL && q + 8 <= Math.min(end, extra.length)) {
        values[i] = Number(extra.readBigUInt64LE(q));
        q += 8;
      }
  }
  return values;
}

/**
 * Table of contents of a ZIP on disk (also ZIP64) without reading it whole; at most `max` entries. When its end is
 * missing or an entry reaches beyond the file, it is incomplete (`ZipError`).
 */
export async function readZipDirectory(path: string, max = 100): Promise<DirectoryEntry[]> {
  const f = await open(path, "r");
  try {
    const { size } = await f.stat();
    if (size < 22 || (await readAt(f, 0, 4)).readUInt32LE(0) !== 0x04034b50)
      throw new ZipError("not-a-zip");
    const directory = await findDirectory(f, size);
    if (directory.count > max || directory.size > max * (46 + 0xffff * 3))
      throw new ZipError("too-many");
    if (directory.start + directory.size > size) throw new ZipError("incomplete");
    const d = await readAt(f, directory.start, directory.size);
    const entries: DirectoryEntry[] = [];
    for (let p = 0, i = 0; i < directory.count; i++) {
      if (p + 46 > d.length || d.readUInt32LE(p) !== 0x02014b50) throw new ZipError("incomplete");
      const nameEnd = p + 46 + d.readUInt16LE(p + 28);
      const extraEnd = nameEnd + d.readUInt16LE(p + 30);
      const [full, packed, local] = withZip64(d.subarray(nameEnd, extraEnd), [
        d.readUInt32LE(p + 24),
        d.readUInt32LE(p + 20),
        d.readUInt32LE(p + 42),
      ]);
      const head = await readAt(f, local, 30);
      if (head.readUInt32LE(0) !== 0x04034b50) throw new ZipError("incomplete");
      const start = local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      if (start + packed > size) throw new ZipError("incomplete");
      entries.push({
        name: d.toString("utf8", p + 46, nameEnd),
        method: d.readUInt16LE(p + 10),
        flags: d.readUInt16LE(p + 8),
        size: full,
        packed,
        start,
      });
      p = extraEnd + d.readUInt16LE(p + 32);
    }
    return entries;
  } finally {
    await f.close();
  }
}
