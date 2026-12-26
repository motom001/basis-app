// From Ablago (motom001/dms), server/src/sicherung/sicherung-huelle.ts and shared/src/sicherungshuelle.ts.
/**
 * A backup as a ZIP that explains itself. For a download the backup is wrapped piece by piece, without storing the ZIP:
 *
 *   README.txt      for people: date, reason, version, fingerprint, space, checksum, next steps
 *   facts.json      the metadata without who started the backup, and the space a restore needs
 *   <name>.backup   unchanged, encrypted
 *
 * The ZIP itself is not encrypted: whoever finds the USB stick can read the first two. So no e-mail address in them.
 * To restore, the ZIP goes into the backup folder as it is: `findZips` finds it, and the backup is read at its place in
 * the ZIP. Nothing is unpacked.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { readMetadata, writeMetadata, type BackupFormat } from "./file-format.js";
import type { Location } from "./format.js";
import type { ListEntry, Metadata } from "./plan.js";
import { text, type Locale, type TextKey, type TextValues } from "./texts.js";
import { readZipDirectory, zipAround, ZipError, type DirectoryEntry, type Range } from "./zip.js";

const MB = 1024 ** 2;
const GB = 1024 ** 3;
/** Largest facts file we read; the real one has a few KB. */
const FACTS_MAX = MB;
/** Kept free beyond what the unpacked data needs. */
const SPACE_RESERVE = 50 * MB;

export interface EnvelopeOptions {
  /** Name of the app in the instructions. */
  app: string;
  /** Language and region of the instructions, e.g. "de-DE". Default "en". */
  region?(): string;
  /** Time zone of the date in the instructions, default the zone of the process. */
  timeZone?: string;
  /** Where the app is explained: lines under "More help" (e.g. title and address of the manual). */
  help?(locale: Locale): string[];
  /** The app's own instructions instead of the package's. */
  readme?(m: Metadata, space: SpaceNeeded): { name: string; text: string };
  /** The app's own content of the facts file (as JSON). Leave out who started the backup. */
  facts?(m: Metadata, space: SpaceNeeded): Record<string, unknown>;
  /** Name of the facts file, default "facts.json". */
  factsName?: string;
  /** Name of the app's version in `Metadata.versions` for the file name, default "app". */
  version?: string;
}

export interface SpaceNeeded {
  /** The backup itself. */
  archiveBytes: number;
  /** What a restore needs in addition: the unpacked data, a tenth more and a reserve. */
  neededBytes: number;
}
export const spaceNeeded = (m: Metadata): SpaceNeeded => ({
  archiveBytes: m.sizes.archiveBytes,
  neededBytes: Math.ceil(m.sizes.sourcesBytes * 1.1) + SPACE_RESERVE,
});

/** A file that can be delivered in parts. */
export interface Download {
  filename: string;
  size: number;
  /** Strong ETag without quotes; null = none. */
  etag: string | null;
  type: string;
  open(range: Range): Readable;
}

/** "What for?" for a file name: letters, digits and "-", umlauts written out, at most 40 characters. */
function forFileName(reason: string): string {
  const written: Record<string, string> = {
    ä: "ae",
    ö: "oe",
    ü: "ue",
    Ä: "Ae",
    Ö: "Oe",
    Ü: "Ue",
    ß: "ss",
  };
  return reason
    .replace(/[äöüÄÖÜß]/g, (c) => written[c]!)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Za-z0-9]/)
    .filter(Boolean)
    .join("-")
    .slice(0, 40)
    .replace(/-$/, "");
}

/** Name of the ZIP: the backup's name, "What for?" and the version, so the right one is found in a list of files. */
export function zipName(name: string, m: Metadata | null, version = "app"): string {
  const v = /^\d+\.\d+\.\d+/.exec(m?.versions[version] ?? "")?.[0];
  return `${[name, m?.reason ? forFileName(m.reason) : "", v ?? ""].filter(Boolean).join("-")}.zip`;
}

/** Language of the package's instructions. */
const localeOf = (o: EnvelopeOptions): Locale =>
  o.region?.().toLowerCase().startsWith("de") ? "de" : "en";

/** The instructions of the package, as plain text for any editor (BOM and CRLF, for older ones on Windows). */
function readme(m: Metadata, o: EnvelopeOptions, space: SpaceNeeded, factsName: string): string {
  const region = o.region?.() ?? "en";
  const locale = localeOf(o);
  const t = (key: TextKey, values?: TextValues) => text(locale, key, values);
  const zone = o.timeZone ? { timeZone: o.timeZone } : {};
  const date = new Intl.DateTimeFormat(region, { dateStyle: "long", timeStyle: "short", ...zone });
  const size = (bytes: number) => {
    const [n, unit, digits] =
      bytes >= GB ? [bytes / GB, "GB", 1] : [Math.max(1, bytes / MB), "MB", 0];
    const options = { minimumFractionDigits: digits, maximumFractionDigits: digits };
    return `${new Intl.NumberFormat(region, options).format(n)} ${unit}`;
  };
  const title = t("zip.title", { app: o.app, date: date.format(new Date(m.start)) });
  const version = m.versions[o.version ?? "app"];
  const help = o.help?.(locale) ?? [];
  const lines = [
    title,
    "=".repeat(title.length),
    "",
    t("zip.intro", { app: o.app, file: m.file, facts: factsName }),
    "",
    `${t("zip.kind")}: ${t(`kind.${m.kind}`)}${m.caughtUp ? ` (${t("kind.caughtUp")})` : ""}`,
    ...(m.reason ? [`${t("zip.reason")}: ${m.reason}`] : []),
    ...(version ? [`${t("zip.version")}: ${version}`] : []),
    `${t("zip.fingerprint")}: ${m.encryption.fingerprint}`,
    `  ${t("zip.fingerprintHint")}`,
    "",
    t("zip.space"),
    `- ${t("zip.spaceArchive", { size: size(space.archiveBytes) })}`,
    `- ${t("zip.spaceRestore", { size: size(space.neededBytes) })}`,
    "",
    t("zip.checksum", { file: m.file }),
    m.sha256,
    "",
    t("zip.next"),
    `1. ${t("zip.nextInstall", { app: o.app })}`,
    `2. ${t("zip.nextFolder")}`,
    `3. ${t("zip.nextRestore", { app: o.app })}`,
    `4. ${t("zip.nextKey", { app: o.app })}`,
    ...(help.length ? ["", t("zip.help"), ...help.map((h) => `- ${h}`)] : []),
    "",
  ];
  return `\ufeff${lines.join("\r\n")}`;
}

/**
 * The ZIP for a download. The same facts give the same bytes, so a download can be continued. The ETag covers the
 * checksum of the backup and both texts: when "What for?" or the language changes, it is another ZIP.
 */
export function envelope(
  path: string,
  size: number,
  m: Metadata,
  o: EnvelopeOptions,
  format: BackupFormat,
): Download {
  const space = spaceNeeded(m);
  const factsName = o.factsName ?? "facts.json";
  const own = o.readme?.(m, space);
  const instructions = {
    name: own?.name ?? text(localeOf(o), "zip.readmeName"),
    data: Buffer.from(own?.text ?? readme(m, o, space, factsName), "utf8"),
  };
  const facts = Buffer.from(o.facts ? pretty(o.facts(m, space)) : defaultFacts(m, space, format));
  const zip = zipAround(
    [instructions, { name: factsName, data: facts }],
    {
      name: m.file,
      size,
      crc32: typeof m.crc32 === "number" ? m.crc32 : null,
      read: (r) => createReadStream(path, r) as AsyncIterable<Buffer>,
    },
    new Date(m.start),
  );
  const hash = createHash("sha256").update(`${m.sha256}\n${zip.size}\n${instructions.name}\n`);
  return {
    filename: zipName(m.file.slice(0, -format.extension.length), m, o.version),
    size: zip.size,
    etag: hash.update(instructions.data).update(facts).digest("hex"),
    type: "application/zip",
    open: (r) => zip.open(r),
  };
}

const pretty = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;
function defaultFacts(m: Metadata, space: SpaceNeeded, format: BackupFormat): string {
  const names = JSON.parse(writeMetadata({ ...m, startedBy: "–" }, format)) as object;
  return pretty({ ...names, space });
}

/* ---------- ZIPs in the backup folder ---------- */

const readPart = async (path: string, e: DirectoryEntry): Promise<string> => {
  const parts: Buffer[] = [];
  if (e.size)
    for await (const b of createReadStream(path, { start: e.start, end: e.start + e.size - 1 }))
      parts.push(b as Buffer);
  return Buffer.concat(parts).toString("utf8");
};

/** Metadata from the facts file (small, not compressed); null = treat it like a bare backup file. */
async function factsOf(
  path: string,
  entries: DirectoryEntry[],
  file: string,
  format: BackupFormat,
): Promise<Metadata | null> {
  for (const e of entries)
    if (e.name.endsWith(".json") && e.method === 0 && e.size <= FACTS_MAX) {
      const m = readMetadata(await readPart(path, e), file, format);
      if (m) return m;
    }
  return null;
}

export interface FoundZip {
  /** Name of the ZIP in the folder. */
  file: string;
  /** Name of the backup in it; missing when there is no readable one. */
  name?: string;
  location?: Exclude<Location, string>;
  metadata?: Metadata | null;
  /** Why it can't be restored. */
  problem?: NonNullable<NonNullable<ListEntry["zip"]>["problem"]>;
}

/** Look into one ZIP: is there exactly one backup, stored without compression? null = none of ours. */
export async function lookIntoZip(
  path: string,
  file: string,
  format: BackupFormat,
): Promise<FoundZip | null> {
  let entries: DirectoryEntry[];
  try {
    entries = await readZipDirectory(path);
  } catch (e) {
    if (e instanceof ZipError && e.reason === "incomplete")
      return { file, problem: { key: "zip.incomplete" } };
    return null;
  }
  const own = entries.filter((e) => e.name.endsWith(format.extension) && !e.name.includes("/"));
  if (own.length > 1) return { file, problem: { key: "zip.several" } };
  const [e] = own;
  if (!e) return null;
  const name = e.name.slice(0, -format.extension.length);
  if (!/^[\w.-]+$/.test(name) || name.startsWith(".")) return null;
  // Packed anew (compressed or with a password): then it can't be read in place.
  if (e.method !== 0 || e.flags & 0x0001 || e.packed !== e.size)
    return { file, name, problem: { key: "zip.packed", values: { file: e.name } } };
  return {
    file,
    name,
    location: { path, start: e.start, size: e.size },
    metadata: await factsOf(path, entries, e.name, format),
  };
}

/** The ZIPs in the backup folder with a backup in them; a bare file of the same name goes first (`known`). */
export async function findZips(
  folder: string,
  known: ReadonlySet<string>,
  format: BackupFormat,
): Promise<FoundZip[]> {
  const names = await readdir(folder).catch(() => [] as string[]);
  const found: FoundZip[] = [];
  const seen = new Set(known);
  for (const file of names.filter((n) => /\.zip$/i.test(n) && !n.startsWith(".")).sort()) {
    const z = await lookIntoZip(join(folder, file), file, format);
    if (!z || (z.name && seen.has(z.name))) continue;
    if (z.name) seen.add(z.name);
    found.push(z);
  }
  return found;
}
