import type { Store } from "./types.js";

/** What a call to the store throws while its database is closed for a restore. */
export class StoreClosed extends Error {
  constructor() {
    super("The database is closed while a backup is being restored.");
    this.name = "StoreClosed";
  }
}

export interface ReopenableStore {
  /** The store for every part of the app; it stays the same object when the file is exchanged. */
  readonly store: Store;
  /** Closes the database; until `reopen`, calls fail with `StoreClosed`. Does nothing when it is closed. */
  close(): Promise<void>;
  /** Opens the database again. Does nothing when it is open. */
  reopen(): void;
}

/**
 * A store whose database file can be exchanged while the app runs, for a restore: accounts, sessions, settings and
 * everything else built on it keep the same objects, and each call goes to the database that is open at that moment.
 * `close` and `reopen` are made for `sqliteSource`.
 */
export function reopenableStore(open: () => Store): ReopenableStore {
  let current: Store | null = open();
  const now = (): Store => {
    if (!current) throw new StoreClosed();
    return current;
  };
  const close = async () => {
    const closing = current;
    current = null;
    await closing?.close();
  };

  /** One part of the store (`accounts`, `settings` …), looked up again at every call. */
  const live = (name: string): object => {
    const part = () => Reflect.get(now(), name) as Record<PropertyKey, unknown>;
    const methods = new Map<PropertyKey, unknown>();
    return new Proxy(
      {},
      {
        get(_, key) {
          // Nobody waits for a part itself, so it must not look like a promise.
          if (key === "then" || typeof key !== "string") return undefined;
          if (methods.has(key)) return methods.get(key);
          // Parts hold methods only, so a closed store hands one out too; calling it says that it is closed.
          if (current) {
            const value = part()[key];
            if (typeof value !== "function") return value;
          }
          // Async like every method of the store, so that a closed one rejects instead of throwing.
          const method = async (...args: unknown[]) =>
            (part()[key] as (...a: unknown[]) => unknown)(...args);
          methods.set(key, method);
          return method;
        },
        has: (_, key) => key in part(),
      },
    );
  };

  const parts = new Map<PropertyKey, object>();
  const store = new Proxy({} as Store, {
    get(_, name) {
      if (name === "close") return close;
      if (typeof name !== "string") return undefined;
      const known = parts.get(name);
      if (known) return known;
      const value: unknown = Reflect.get(now(), name);
      // A part this store does not have, such as `requests` in memory, stays missing.
      if (typeof value !== "object" || value === null) return value;
      const part = live(name);
      parts.set(name, part);
      return part;
    },
    has: (_, name) => name in now(),
  });

  return {
    store,
    close,
    reopen() {
      current ??= open();
    },
  };
}
