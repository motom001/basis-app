/**
 * The `Store` port of the Workbench on `localStorage` (#166): settings, designs, the region, own
 * tours and tips stay in this browser. Every key starts with a prefix, so "Start again" removes
 * exactly the showcase's data.
 */
import type { Store } from "@basis-app/workbench/server";

export const PREFIX = "basis-app-showcase:";

export function browserStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage,
): Store {
  return {
    async get<T>(key: string) {
      const value = storage.getItem(PREFIX + key);
      return value === null ? null : (JSON.parse(value) as T);
    },
    async set(key, value) {
      if (value === null || value === undefined) storage.removeItem(PREFIX + key);
      else storage.setItem(PREFIX + key, JSON.stringify(value));
    },
  };
}

/** Removes everything the showcase kept in this browser, column widths included. */
export function forget(storage: Storage = localStorage): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null && (key.startsWith(PREFIX) || key.startsWith("ba-"))) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}
