/**
 * The names in a backup file and next to it. An app that already wrote its own backups before it moved to this
 * package keeps them: it passes its own `BackupFormat`, and old and new files stay readable for both.
 *
 * What an app can choose is only how things are called. The layout (`format.ts`: AES-256-GCM over gzip over entries)
 * is the same for all.
 */
import type { FileHeader } from "./format.js";
import type { Kind, Metadata } from "./plan.js";

/** Kind and head of an entry, as it stands in the file: the kind is one capital letter. */
export interface RawEntry {
  kind: string;
  head: Record<string, unknown>;
}

export interface BackupFormat {
  /** First line of the file, readable when it is opened; ends with a line break. */
  firstLine: string;
  /** Version of the format in the header. */
  version: number;
  /** HKDF "info" of the archive key: the archive key is derived from the app's key, never the key itself. */
  purpose: string;
  /** Description of the key derivation in the header; fixed, because the header is authenticated. */
  derivation: string;
  /** File extension with the dot. */
  extension: string;
  /** The kinds in the file names (`2026-10-29_0200-<kind>`). */
  kinds: Record<Kind, string>;
  /** Names in the header. Without: as in `FileHeader`. */
  header?: {
    write(header: FileHeader): Record<string, unknown>;
    /** null = not a header of this format. */
    read(raw: Record<string, unknown>): FileHeader | null;
  };
  /**
   * Kinds and names of the entries. The package knows `M` (table of contents), `D` (item of a source) and `E` (end).
   * Without: as they are.
   */
  entry?: {
    write(entry: RawEntry): RawEntry;
    /** null = unknown entry. */
    read(raw: RawEntry): RawEntry | null;
  };
  /** Names in the `<name>.json` next to the backup. Without: as in `Metadata`. */
  metadata?: {
    write(metadata: Metadata): Record<string, unknown>;
    /** null = not (complete) metadata of this format. */
    read(raw: Record<string, unknown>): Metadata | null;
  };
}

/** The format of an app without a choice of its own. */
export const BASIS_FORMAT: BackupFormat = {
  firstLine: "BASIS-BACKUP v1\n",
  version: 1,
  purpose: "basis-backup",
  derivation: 'HKDF-SHA256 "basis-backup" from the app key',
  extension: ".backup",
  kinds: { manual: "manual", automatic: "automatic", "before-restore": "before-restore" },
};

/** Kind from the name of a backup (`YYYY-MM-DD_HHMM-<kind>`, maybe with `-2` …); null if the name differs. */
export function kindFromName(name: string, format: BackupFormat = BASIS_FORMAT): Kind | null {
  const base = name.replace(/-\d+$/, "");
  for (const [kind, word] of Object.entries(format.kinds) as Array<[Kind, string]>)
    if (name.endsWith(`-${word}`) || base.endsWith(`-${word}`)) return kind;
  return null;
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

/** Metadata from the content of `<name>.json`; null when it is unreadable or belongs to another file. */
export function readMetadata(
  content: string,
  file: string,
  format: BackupFormat = BASIS_FORMAT,
): Metadata | null {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  const m = format.metadata ? format.metadata.read(raw) : (raw as unknown as Metadata);
  return m && m.file === file ? m : null;
}

const pretty = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

/** Content of `<name>.json`. */
export const writeMetadata = (m: Metadata, format: BackupFormat = BASIS_FORMAT) =>
  pretty(format.metadata ? format.metadata.write(m) : m);

/** Changes metadata without losing what the file holds beyond it (written by an earlier version of the app). */
export function changeMetadata(
  content: string,
  file: string,
  change: (m: Metadata) => Metadata,
  format: BackupFormat = BASIS_FORMAT,
): string | null {
  const m = readMetadata(content, file, format);
  if (!m) return null;
  const names = (x: Metadata) =>
    format.metadata ? format.metadata.write(x) : (x as unknown as Record<string, unknown>);
  const before = names(m);
  const after = names(change(structuredClone(m)));
  const raw = JSON.parse(content) as Record<string, unknown>;
  for (const k of Object.keys(before)) if (!(k in after)) delete raw[k];
  for (const [k, v] of Object.entries(after))
    if (JSON.stringify(v) !== JSON.stringify(before[k])) raw[k] = v;
  return pretty(raw);
}
