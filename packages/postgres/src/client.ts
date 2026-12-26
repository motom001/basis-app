import postgres from "postgres";

/**
 * From Ablago (motom001/dms), path server/src/datenbank/db.ts: the pool of an app and what it says about itself.
 */

/**
 * An app's own waiting limit for a free connection: a query gives up after this many seconds instead of hanging
 * for ever. Under load the wait stays far below a second; only a stuck pool reaches 30 s, and that still lies
 * before the time limit of most reverse proxies (60 to 90 s).
 */
export const WAIT_FOR_CONNECTION_S = 30;

/** A name of a table, column or schema for the text of a query. */
export const identifier = (name: string): string => `"${name.replace(/"/g, '""')}"`;

export interface ConnectOptions {
  /** Connections of this pool. */
  max: number;
  /** Give up after this many seconds without a free connection (`isWaitTimeout`); left out, a query waits. */
  waitSeconds?: number;
  /** Work in this schema instead of the one the server chooses. */
  schema?: string;
}

/**
 * A pool. `infer: true` keeps the parameter types of version 3 of the driver (a Date as timestamptz, booleans,
 * bytea), so that queries without an explicit type keep working.
 */
export function connect(url: string, options: ConnectOptions): postgres.Sql {
  return postgres(url, {
    max: options.max,
    onnotice: () => {},
    infer: true,
    ...(options.waitSeconds ? { queue_timeout: options.waitSeconds } : {}),
    ...(options.schema ? { connection: { search_path: identifier(options.schema) } } : {}),
  });
}

const codeOf = (error: unknown): unknown => (error as { code?: unknown } | null)?.code;

/** The query got no connection in time (`waitSeconds`). An app answers with 503, not with an internal error. */
export const isWaitTimeout = (error: unknown): boolean => codeOf(error) === "QUEUE_TIMEOUT";

/**
 * Waits for `promise` at most `ms`, then `instead()` counts. The query itself goes on until its own end; an error
 * it ends with later is dropped.
 */
export function atMost<T>(promise: Promise<T>, ms: number, instead: () => T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(instead()), ms);
  });
  promise.catch(() => {});
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/** How full a pool is. */
export interface PoolUsage {
  open: number;
  idle: number;
  busy: number;
  /** Lent out as a whole, for a transaction or with `reserve()`. */
  reserved: number;
  /** Queries without a connection. */
  waiting: number;
}

interface Stats {
  connections: number;
  idle: number;
  leased: number;
  waiting: number;
}

/** Null when the driver does not say. */
export function poolUsage(sql: postgres.Sql): PoolUsage | null {
  try {
    const stats = (sql as unknown as { stats?: Stats }).stats;
    if (!stats) return null;
    return {
      open: stats.connections,
      idle: stats.idle,
      busy: stats.connections - stats.idle,
      reserved: stats.leased,
      waiting: stats.waiting,
    };
  } catch {
    return null;
  }
}
