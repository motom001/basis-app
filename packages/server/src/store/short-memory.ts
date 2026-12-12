import type { Clock } from "../clock.js";
import type { ShortEntry, ShortState } from "./types.js";

interface Row {
  kind: string;
  key: string;
  count: number;
  value: unknown;
  until: number | null;
}

const valid = (until: number | null, now: number) => until === null || until > now;

/** Short-lived state in memory: one process, the same rules. */
export function memoryShortState(clock: Clock): ShortState {
  const rows = new Map<string, Row>();
  const id = (kind: string, key: string) => `${kind}\u0000${key}`;
  const find = (kind: string, key: string) => {
    const row = rows.get(id(kind, key));
    if (!row) return null;
    if (!valid(row.until, clock())) {
      rows.delete(id(kind, key));
      return null;
    }
    return row;
  };
  const out = (r: Row): ShortEntry => ({
    key: r.key,
    count: r.count,
    value: structuredClone(r.value),
    until: r.until,
  });

  return {
    async count(kind, key, windowMs, options = {}) {
      const now = clock();
      const by = options.by ?? 1;
      const end = windowMs === null ? null : now + windowMs;
      const row = find(kind, key);
      if (!row) {
        rows.set(id(kind, key), { kind, key, count: by, value: null, until: end });
        return { count: by, until: end };
      }
      row.count += by;
      if (options.sliding) row.until = end;
      return { count: row.count, until: row.until };
    },
    async add(kind, key, by = 1) {
      const row = find(kind, key);
      if (!row) return null;
      row.count = Math.max(row.count + by, 0);
      return row.count;
    },
    async get(kind, key) {
      const row = find(kind, key);
      return row ? out(row) : null;
    },
    async list(kind, prefix = "", max = 10_000) {
      const now = clock();
      return [...rows.values()]
        .filter((r) => r.kind === kind && r.key.startsWith(prefix) && valid(r.until, now))
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        .slice(0, max)
        .map(out);
    },
    async set(kind, key, value, until, count = 0) {
      rows.set(id(kind, key), { kind, key, count, value: structuredClone(value ?? null), until });
    },
    async claim(kind, key, ttlMs, value = null) {
      if (find(kind, key)) return false;
      rows.set(id(kind, key), {
        kind,
        key,
        count: 0,
        value: structuredClone(value),
        until: ttlMs === null ? null : clock() + ttlMs,
      });
      return true;
    },
    async take(kind, key) {
      const row = find(kind, key);
      if (!row) return null;
      rows.delete(id(kind, key));
      return out(row);
    },
    async delete(kind, key, options = {}) {
      let n = 0;
      for (const [k, r] of rows) {
        if (r.kind !== kind) continue;
        if (key === undefined || (options.prefix ? r.key.startsWith(key) : r.key === key)) {
          rows.delete(k);
          n++;
        }
      }
      return n;
    },
    async cleanUp() {
      const now = clock();
      let n = 0;
      for (const [k, r] of rows)
        if (!valid(r.until, now)) {
          rows.delete(k);
          n++;
        }
      return n;
    },
  };
}
