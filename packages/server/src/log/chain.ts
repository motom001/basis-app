import { createHash } from "node:crypto";
import type { LogEntry, LogInput } from "../store/types.js";

/** The hash before the first entry of a log. */
export const GENESIS = "0".repeat(64);

/**
 * Hash of one entry: SHA-256 over the hash of the entry before and the fields in a fixed order. Changing,
 * removing or inserting an entry in the store breaks the chain from there on (`verifyChain`).
 */
export function entryHash(prevHash: string, seq: number, e: LogInput): string {
  const fields = [
    seq,
    e.at,
    e.actor,
    e.via,
    e.viaId,
    e.action,
    e.target,
    e.result,
    canonical(e.details),
  ];
  return createHash("sha256").update(prevHash).update(JSON.stringify(fields)).digest("hex");
}

/** JSON with keys sorted at every level, so that the same details always give the same hash. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  );
}

/**
 * Checks a run of consecutive entries. The first entry's `prevHash` is trusted (older entries may have been
 * trimmed on purpose; trimming is logged). Returns the `seq` of the first entry that does not fit, or null.
 */
export function verifyChain(entries: readonly LogEntry[]): number | null {
  let prev: LogEntry | undefined;
  for (const e of entries) {
    if (prev && (e.prevHash !== prev.hash || e.seq !== prev.seq + 1)) return e.seq;
    if (entryHash(e.prevHash, e.seq, e) !== e.hash) return e.seq;
    prev = e;
  }
  return null;
}
