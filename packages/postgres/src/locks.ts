import postgres from "postgres";

/**
 * From Ablago (motom001/dms), path server/src/datenbank/sperrverbindung.ts: one connection only for locks between
 * processes ("advisory locks"), outside the pool of the requests.
 *
 * With a connection from the pool per lock the pool can block itself: every lock holds a connection while its work
 * waits for one. PostgreSQL ties such locks to the session and allows any number of them in one, so one connection
 * is enough, and the work itself runs over the pool.
 *
 * - **One after the other:** queries on this connection run in a chain, each with a time limit.
 * - **Twice in one process:** the same session would get the same lock again. So the process remembers what it holds
 *   and turns a second try down itself.
 * - **Connection lost:** all locks of this process are free. Running work goes on, `onLost` tells the app, the next
 *   lock connects again. A standing lock (`standing`) is taken anew with its next `hold()`, a sign of life by itself.
 * - **Nothing held:** the connection closes.
 */

/** A number, or a number and a name (PostgreSQL's `hashtext(name)`). */
export interface LockKey {
  space: number;
  name?: string;
}

/** A query on the connection for locks takes at most this long, then the connection counts as lost. */
export const LOCK_QUERY_MS = 10_000;
/** Pause between two tries to set the sign of life again. */
export const LOCK_AGAIN_MS = 5_000;

export interface LockSession {
  sql: postgres.Sql | postgres.ReservedSql;
  close(): Promise<void>;
}
/** Opens the connection; `onClosed` reports that it closed without being asked to. */
export type OpenLockSession = (onClosed: () => void) => Promise<LockSession>;

/** A connection of its own, for apps. `name` is what the database lists it as (`application_name`). */
export function ownLockSession(url: string, name: string): OpenLockSession {
  return async (onClosed) => {
    let closed = false;
    const sql = postgres(url, {
      max: 1,
      onnotice: () => {},
      infer: true,
      // Never close by itself (the driver would after 30 to 60 minutes): the locks would be gone without a word.
      max_lifetime: null,
      idle_timeout: null,
      connect_timeout: 10,
      connection: { application_name: name },
      onclose: () => {
        if (!closed) onClosed();
      },
    });
    return {
      sql,
      close: async () => {
        closed = true;
        await sql.end({ timeout: 2 }).catch(() => {});
      },
    };
  };
}

/** Borrowed from the pool, for tests; given back as soon as no lock is held. */
export function pooledLockSession(sql: postgres.Sql): OpenLockSession {
  return async () => {
    const reserved = await sql.reserve();
    return {
      sql: reserved,
      close: async () => {
        reserved.release();
      },
    };
  };
}

/** A lock that is held. `valid` turns false when it is released or lost with the connection. */
export interface Lock {
  readonly valid: boolean;
  release(): Promise<void>;
}

/** A lock for as long as the app runs: `hold()` before each piece of work says whether this process has it. */
export interface StandingLock {
  hold(): Promise<boolean>;
  release(): Promise<void>;
  readonly valid: boolean;
}

export interface HeldLock {
  label: string;
  since: number;
  shared: boolean;
}

export interface LockState {
  open: boolean;
  held: HeldLock[];
  /** How often the connection was lost since the start. */
  losses: number;
}

export interface LockOptions {
  /** The connection broke; the locks with these labels are free. */
  onLost?: (reason: string, labels: string[]) => void;
  /** A standing lock could not be asked for; the next `hold()` tries again. */
  onFailed?: (label: string, error: Error) => void;
  /** A sign of life is set again after a loss. */
  onBack?: (label: string) => void;
  queryMs?: number;
  againMs?: number;
}

interface Entry extends HeldLock {
  key: LockKey;
  /** Which connection holds it; -1 while none does. */
  generation: number;
  /**
   * Standing lock or sign of life: after a loss no longer held. A lock around one piece of work stays noted until
   * that work ends, so that this process does not start the same work twice.
   */
  lasting: boolean;
}

const idOf = (key: LockKey, shared = false) =>
  `${shared ? "shared:" : ""}${key.space}${key.name === undefined ? "" : `:${key.name}`}`;

export class LockConnection {
  #session: Promise<LockSession> | null = null;
  #chain: Promise<unknown> = Promise.resolve();
  readonly #held = new Map<string, Entry>();
  /** Counts the connections: a lock holds only as long as the connection of its generation. */
  #generation = 0;
  #losses = 0;
  #againTimer: NodeJS.Timeout | null = null;
  readonly #open: OpenLockSession;
  readonly #options: LockOptions;

  constructor(open: OpenLockSession, options: LockOptions = {}) {
    this.#open = open;
    this.#options = options;
  }

  state(): LockState {
    return {
      open: this.#session !== null,
      held: [...this.#held.values()].map(({ label, since, shared }) => ({ label, since, shared })),
      losses: this.#losses,
    };
  }

  /** Labels of what this process holds, for warnings. */
  labels(): string[] {
    return [...this.#held.values()].map((entry) => entry.label);
  }

  /** Tries an exclusive lock; null when another process or this one holds it. */
  take(key: LockKey, label: string): Promise<Lock | null> {
    return this.#take(key, label, false);
  }

  /** A lock to hold for as long as the app runs. */
  standing(key: LockKey, label: string): StandingLock {
    let lock: Lock | null = null;
    let running: Promise<boolean> | null = null;
    const hold = async () => {
      if (lock?.valid) return true;
      lock = await this.#take(key, label, true).catch((error: Error) => {
        this.#options.onFailed?.(label, error);
        return null;
      });
      return lock !== null;
    };
    return {
      hold: () =>
        (running ??= hold().finally(() => {
          running = null;
        })),
      release: async () => {
        const current = lock;
        lock = null;
        await current?.release();
      },
      get valid() {
        return lock?.valid ?? false;
      },
    };
  }

  /**
   * Sign of life: a shared lock while the process runs. Who gets the exclusive one before is alone on this database.
   * The shared one is taken before the exclusive one is let go, so that nobody else can be "alone" in between.
   */
  async alive(key: LockKey, label: string): Promise<{ alone: boolean; lock: Lock }> {
    const id = idOf(key, true);
    if (this.#held.has(id)) throw new Error(`The sign of life ${label} is held already.`);
    const entry = this.#note(id, { key, label, shared: true, lasting: true });
    const name = key.name ?? "";
    try {
      const alone = await this.#inTurn(async (sql, generation) => {
        const [row] =
          await sql`SELECT pg_try_advisory_lock(${key.space}, hashtext(${name})) AS got`;
        const shared = await this.#share(sql, key);
        if (row?.got) await sql`SELECT pg_advisory_unlock(${key.space}, hashtext(${name}))`;
        if (shared) entry.generation = generation;
        return Boolean(row?.got);
      });
      if (entry.generation < 0) this.#planAgain();
      return { alone, lock: this.#handle(id, entry) };
    } catch (error) {
      this.#forget(id, entry);
      throw error;
    }
  }

  /** On shutdown: lets everything go and closes. */
  async end(): Promise<void> {
    if (this.#againTimer) clearTimeout(this.#againTimer);
    this.#againTimer = null;
    this.#held.clear();
    await this.#chain;
    await this.#close();
  }

  #note(id: string, what: Pick<Entry, "key" | "label" | "shared" | "lasting">): Entry {
    const entry: Entry = { ...what, since: Date.now(), generation: -1 };
    this.#held.set(id, entry);
    return entry;
  }

  #forget(id: string, entry: Entry): void {
    if (this.#held.get(id) === entry) this.#held.delete(id);
  }

  async #take(key: LockKey, label: string, lasting: boolean): Promise<Lock | null> {
    const id = idOf(key);
    if (this.#held.has(id)) return null;
    // Noted before asking: two calls at once in this process must not both ask.
    const entry = this.#note(id, { key, label, shared: false, lasting });
    try {
      const got = await this.#inTurn(async (sql, generation) => {
        const [row] =
          key.name === undefined
            ? await sql`SELECT pg_try_advisory_lock(${key.space}) AS got`
            : await sql`SELECT pg_try_advisory_lock(${key.space}, hashtext(${key.name})) AS got`;
        if (row?.got) entry.generation = generation;
        return Boolean(row?.got);
      });
      if (got) return this.#handle(id, entry);
      this.#forget(id, entry);
      await this.#closeWhenIdle();
      return null;
    } catch (error) {
      this.#forget(id, entry);
      throw error;
    }
  }

  /** Another process may hold the exclusive lock for a moment (at its start), so this waits a little. */
  async #share(sql: LockSession["sql"], key: LockKey): Promise<boolean> {
    for (let attempt = 0; attempt < 20; attempt++) {
      const [row] =
        await sql`SELECT pg_try_advisory_lock_shared(${key.space}, hashtext(${key.name ?? ""})) AS got`;
      if (row?.got) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  }

  #handle(id: string, entry: Entry): Lock {
    let released = false;
    const valid = () =>
      !released && this.#held.get(id) === entry && entry.generation === this.#generation;
    return {
      get valid() {
        return valid();
      },
      release: async () => {
        if (released) return;
        const held = valid();
        released = true;
        this.#forget(id, entry);
        // Lost or never taken: nothing to unlock, the new session does not hold it.
        if (held) await this.#unlock(entry);
        await this.#closeWhenIdle();
      },
    };
  }

  async #unlock({ key, shared, generation }: Entry): Promise<void> {
    await this.#inTurn(async (sql, current) => {
      if (current !== generation) return;
      const { space, name } = key;
      if (shared) await sql`SELECT pg_advisory_unlock_shared(${space}, hashtext(${name ?? ""}))`;
      else if (name === undefined) await sql`SELECT pg_advisory_unlock(${space})`;
      else await sql`SELECT pg_advisory_unlock(${space}, hashtext(${name}))`;
    }).catch(() => {});
  }

  /** Queries run one after the other, each with a time limit; an error counts as a lost connection. */
  #inTurn<T>(work: (sql: LockSession["sql"], generation: number) => Promise<T>): Promise<T> {
    const run = this.#chain.then(async () => {
      const session = await this.#connected();
      const generation = this.#generation;
      let timer: NodeJS.Timeout | undefined;
      const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("The connection for locks does not answer.")),
          this.#options.queryMs ?? LOCK_QUERY_MS,
        );
      });
      try {
        return await Promise.race([work(session.sql, generation), limit]);
      } catch (error) {
        if (generation === this.#generation) await this.#lost((error as Error).message);
        throw error;
      } finally {
        clearTimeout(timer);
      }
    });
    this.#chain = run.catch(() => {});
    return run;
  }

  #connected(): Promise<LockSession> {
    if (this.#session) return this.#session;
    const generation = ++this.#generation;
    const session = this.#open(() => {
      if (generation === this.#generation) void this.#lost("connection closed");
    });
    this.#session = session;
    session.catch(() => {
      if (this.#session === session) this.#session = null;
    });
    return session;
  }

  async #lost(reason: string): Promise<void> {
    if (!this.#session) return;
    this.#losses++;
    const gone = [...this.#held.values()].filter((entry) => entry.generation >= 0);
    const closing = this.#close();
    if (gone.length)
      this.#options.onLost?.(
        reason,
        gone.map((entry) => entry.label),
      );
    await closing;
    for (const [id, entry] of this.#held) if (entry.lasting && !entry.shared) this.#held.delete(id);
    if (gone.some((entry) => entry.lasting && entry.shared)) this.#planAgain();
  }

  /** Sets signs of life again after a loss, until it works. */
  #planAgain(): void {
    if (this.#againTimer) return;
    this.#againTimer = setTimeout(() => {
      this.#againTimer = null;
      const open = [...this.#held.values()].filter(
        (entry) => entry.shared && entry.generation !== this.#generation,
      );
      if (!open.length) return;
      void this.#inTurn(async (sql, generation) => {
        for (const entry of open)
          if (await this.#share(sql, entry.key)) {
            entry.generation = generation;
            this.#options.onBack?.(entry.label);
          }
      })
        .catch(() => {})
        .finally(() => {
          if (open.some((entry) => entry.generation !== this.#generation)) this.#planAgain();
        });
    }, this.#options.againMs ?? LOCK_AGAIN_MS);
    this.#againTimer.unref();
  }

  async #closeWhenIdle(): Promise<void> {
    if (this.#held.size) return;
    await this.#chain;
    if (!this.#held.size) await this.#close();
  }

  async #close(): Promise<void> {
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    this.#generation++;
    await session.then(
      (open) => open.close(),
      () => {},
    );
  }
}
