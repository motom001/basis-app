import type postgres from "postgres";

/** From Ablago (motom001/dms), path server/src/datenbank/db.ts: does the database answer, and if not, why. */

/** How long an answer counts. */
export const HEALTH_VALID_MS = 5000;
/** `SELECT 1` has to come back within this time. */
export const HEALTH_LIMIT_MS = 5000;

/**
 * - `ok`: `SELECT 1` came back in time.
 * - `hanging`: no free connection or no answer in time. The app is stuck; a restart mostly helps.
 * - `refused`: the connection is turned down (the database is off, out of reach or takes no connections).
 */
export type DatabaseState = "ok" | "hanging" | "refused";

/** Says nothing about errors, addresses or names: everyone who knows the app's address may see it. */
export interface DatabaseHealth {
  state: DatabaseState;
  /** First failed check in a row (ISO time); null while all is well. */
  since: string | null;
  forSeconds: number | null;
}

/** Waiting for a connection counts as hanging, every other error as refused. */
export function refusedOrHanging(error: unknown): DatabaseState {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "QUEUE_TIMEOUT" || code === "CONNECT_TIMEOUT" ? "hanging" : "refused";
}

export interface HealthOptions {
  validMs?: number;
  limitMs?: number;
  clock?: () => number;
}

/**
 * The health check of an app: `SELECT 1` over the pool of the requests, so that a full pool shows too. It adds no
 * load: an answer counts for a while, checks at the same time share one query, and while an earlier query still
 * waits no other one joins the queue.
 */
export class HealthCheck {
  #last: { state: DatabaseState; at: number } | null = null;
  #running: Promise<DatabaseState> | null = null;
  #stuck: Promise<unknown> | null = null;
  #badSince: number | null = null;
  readonly #sql: postgres.Sql;
  readonly #options: HealthOptions;

  constructor(sql: postgres.Sql, options: HealthOptions = {}) {
    this.#sql = sql;
    this.#options = options;
  }

  async ok(): Promise<boolean> {
    return (await this.#state()) === "ok";
  }

  async check(): Promise<DatabaseHealth> {
    const state = await this.#state();
    if (state === "ok" || this.#badSince === null) return { state, since: null, forSeconds: null };
    return {
      state,
      since: new Date(this.#badSince).toISOString(),
      forSeconds: Math.max(0, Math.round((this.#now() - this.#badSince) / 1000)),
    };
  }

  #now(): number {
    return (this.#options.clock ?? Date.now)();
  }

  #state(): Promise<DatabaseState> {
    const last = this.#last;
    if (last && this.#now() - last.at < (this.#options.validMs ?? HEALTH_VALID_MS))
      return Promise.resolve(last.state);
    this.#running ??= this.#ask()
      .then((state) => {
        const at = this.#now();
        this.#last = { state, at };
        if (state === "ok") this.#badSince = null;
        else this.#badSince ??= at;
        return state;
      })
      .finally(() => {
        this.#running = null;
      });
    return this.#running;
  }

  async #ask(): Promise<DatabaseState> {
    // The query before still waits (the pool is full): no second one into the queue.
    if (this.#stuck) return "hanging";
    const sql = this.#sql;
    const query = sql`SELECT 1`.then((): DatabaseState => "ok", refusedOrHanging);
    this.#stuck = query;
    void query.finally(() => {
      if (this.#stuck === query) this.#stuck = null;
    });
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<DatabaseState>((resolve) => {
      timer = setTimeout(() => resolve("hanging"), this.#options.limitMs ?? HEALTH_LIMIT_MS);
    });
    try {
      return await Promise.race([query, limit]);
    } finally {
      clearTimeout(timer);
    }
  }
}
