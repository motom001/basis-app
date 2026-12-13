// From Ablago (motom001/dms), server/src/sicherung/sicherung-hilfen.ts (ExternStand, ohneZugangsdaten) and sicherung-entfernt.ts (slim metadata).
/**
 * Ports and types of the off-site copy. A target is anything that can list, store, return and delete files in one
 * folder; WebDAV is built in (`webdav.ts`), others (S3 …) can come as further `OffsiteTarget`s.
 */
import type { TextKey, TextValues } from "./texts.js";

/** One file at the target. */
export interface RemoteFile {
  /** File name inside the target folder, e.g. `2026-10-29_0200-automatic.backup`. */
  name: string;
  /** Size in bytes; null when the target does not say. */
  size: number | null;
  /** Last change as ISO time, when the target says. */
  modified?: string;
}

/** Where the backups go off site. Every method throws an `OffsiteError` (or any error) when it fails. */
export interface OffsiteTarget {
  /** The target in words, without credentials, e.g. `WebDAV https://cloud.example.org/…/backups`. */
  describe(): string;
  /** Can we sign in and write there? Creates the folder when it is missing. */
  test(): Promise<void>;
  /** The files in the folder (not recursive). */
  list(): Promise<RemoteFile[]>;
  /** Store a file (replacing one of the same name). */
  upload(name: string, body: ReadableStream<Uint8Array> | Uint8Array, size: number): Promise<void>;
  /** Read a file back. */
  download(name: string): Promise<{ body: ReadableStream<Uint8Array>; size: number | null }>;
  /** Delete a file; a missing file is no error. */
  remove(name: string): Promise<void>;
}

/** Seals the password of the target (`encryption.secrets("backup.offsite")` from #71 fits). */
export interface Secrets {
  seal(plain: string): string;
  unseal(sealed: string): string;
}

/** A text by key and values, translated where it is shown. */
export interface OffsiteMessage {
  key: TextKey;
  values?: TextValues;
}

/**
 * A failure of the off-site copy a person can act on. `final`: a retry will not help (sign-in refused, checksum at
 * the target wrong) – then the copy fails at once and the admins are told.
 */
export class OffsiteError extends Error {
  constructor(
    readonly status: number,
    readonly key: TextKey,
    readonly values: TextValues = {},
    readonly final = false,
  ) {
    super(key);
    this.name = "OffsiteError";
  }
  toMessage(): OffsiteMessage {
    return { key: this.key, ...(Object.keys(this.values).length ? { values: this.values } : {}) };
  }
}

/** Remove credentials from an address in a text (`https://user:password@host` → `https://host`). */
export const withoutCredentials = (t: string) => t.replace(/(\w+:\/\/)[^/@\s]*@/g, "$1");

/** A message from any error: an `OffsiteError` keeps its key, others become "error.other" (without credentials). */
export function offsiteMessageOf(e: unknown): OffsiteMessage {
  if (e instanceof OffsiteError) return e.toMessage();
  const raw = (e as Error)?.message ?? String(e);
  return {
    key: "error.other",
    values: { message: withoutCredentials(raw.replace(/\s+/g, " ").trim()).slice(0, 300) },
  };
}

/** State of the copy of one backup. */
export type CopyStatus = "in-transit" | "copied" | "failed";

export interface CopyState {
  status: CopyStatus;
  /** Start of the backup (from its metadata), to order the states. */
  start: string;
  /** Since when the copy is wanted (backup finished). */
  since: string;
  /** Last change of the state. */
  at: string;
  /** Attempts so far. */
  attempts: number;
  /** In transit: when the next attempt is due. */
  nextTry?: string;
  /** In transit after a failed attempt, or failed: why. */
  reason?: OffsiteMessage;
  /** Copied: how it was checked – the size at the target, or the whole file read back with its SHA-256. */
  verified?: "size" | "checksum";
  /** Bytes sent of the current attempt, and the size. */
  bytes?: number;
  total?: number;
}

/** Slim metadata next to the copy at the target: enough to fetch it back and check it, no names or counts. */
export interface SlimMetadata {
  format: number;
  slim: true;
  file: string;
  size: number;
  sha256: string;
  start: string;
  kind: string;
  encryption: { method: string; fingerprint: string };
}

/** Strictly checked slim metadata from the target: does it match the name (and size), and is all there? */
export function cleanSlim(x: unknown, file: string, size?: number | null): SlimMetadata | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const m = x as Record<string, unknown>;
  const e = (m.encryption ?? {}) as Record<string, unknown>;
  const short = (w: unknown): w is string => typeof w === "string" && w.length <= 200;
  const ok =
    m.slim === true &&
    typeof m.format === "number" &&
    m.file === file &&
    typeof m.size === "number" &&
    Number.isSafeInteger(m.size) &&
    m.size >= 0 &&
    (size === undefined || size === null || m.size === size) &&
    typeof m.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(m.sha256) &&
    typeof m.start === "string" &&
    !Number.isNaN(Date.parse(m.start)) &&
    short(m.kind) &&
    short(e.method) &&
    short(e.fingerprint);
  if (!ok) return null;
  return {
    format: m.format as number,
    slim: true,
    file,
    size: m.size as number,
    sha256: m.sha256 as string,
    start: m.start as string,
    kind: m.kind as string,
    encryption: { method: e.method as string, fingerprint: e.fingerprint as string },
  };
}

/** A notice to all admins, once per incident. */
export interface OffsiteNotice {
  kind: "offsite-failed" | "offsite-too-old";
  subject: Record<"en" | "de", string>;
  body: Record<"en" | "de", string>;
}
