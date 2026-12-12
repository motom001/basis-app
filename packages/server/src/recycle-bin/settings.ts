import type { SettingsPort } from "./types.js";

/** Settings in memory, for tests. */
export function memorySettings(initial: Record<string, unknown> = {}): SettingsPort {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
  return {
    async get<T>(key: string) {
      return values.has(key) ? (structuredClone(values.get(key)) as T) : null;
    },
    async set(key, value) {
      values.set(key, structuredClone(value));
    },
  };
}
