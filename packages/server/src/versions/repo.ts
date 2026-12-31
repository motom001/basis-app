// From Ablago (motom001/dms), server/src/repo/ (the part for versions).
import type { StoredVersion } from "./types.js";

/** Where the versions are kept. In memory for tests, SQLite through `sqliteVersionsRepo`. */
export interface VersionsRepo {
  /** Newest first. */
  list(kind: string, item: string, limit?: number): Promise<StoredVersion[]>;
  get(kind: string, item: string, number: number): Promise<StoredVersion | null>;
  /** Writes a version, over the one with the same number. */
  put(version: StoredVersion): Promise<void>;
  remove(kind: string, item: string, number: number): Promise<void>;
  /** Removes every version older than `number`; all without it. */
  removeBefore(kind: string, item: string, number?: number): Promise<void>;
  /** The newest version of each item of this kind. */
  latest(kind: string): Promise<StoredVersion[]>;
}

export function memoryVersionsRepo(): VersionsRepo {
  const kept = new Map<string, StoredVersion>();
  const key = (kind: string, item: string, number: number) => JSON.stringify([kind, item, number]);
  const list = (kind: string, item?: string) =>
    [...kept.values()]
      .filter((v) => v.kind === kind && (item === undefined || v.item === item))
      .sort((a, b) => b.number - a.number);
  return {
    async list(kind, item, limit) {
      return structuredClone(list(kind, item).slice(0, limit));
    },
    async get(kind, item, number) {
      return structuredClone(kept.get(key(kind, item, number)) ?? null);
    },
    async put(version) {
      kept.set(key(version.kind, version.item, version.number), structuredClone(version));
    },
    async remove(kind, item, number) {
      kept.delete(key(kind, item, number));
    },
    async removeBefore(kind, item, number = Infinity) {
      for (const v of list(kind, item))
        if (v.number < number) kept.delete(key(kind, item, v.number));
    },
    async latest(kind) {
      const seen = new Set<string>();
      return structuredClone(
        list(kind).filter((v) => !seen.has(v.item) && Boolean(seen.add(v.item))),
      );
    },
  };
}
