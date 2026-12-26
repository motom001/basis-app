/** From Ablago (motom001/dms), path server/src/datenbank/db.ts: try again when two transactions block each other. */

/** Deadlock (40P01) or serialization failure (40001): PostgreSQL ended one of two transactions. */
export function isDeadlock(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "40P01" || code === "40001";
}

export const DEADLOCK_ATTEMPTS = 5;
const DEADLOCK_WAIT_MS = 50;

export interface RetryOptions {
  attempts?: number;
  /** First pause; it doubles each time (50, 100, 200, 400 ms) and is spread by half. */
  waitMs?: number;
  onRetry?: (attempt: number, error: unknown) => void;
}

/**
 * Runs `work` again after a deadlock, at most `attempts` times. Other errors and the last failure go to the caller.
 * `work` has to be complete in itself: its own transaction or savepoint.
 */
export async function retryOnDeadlock<T>(
  work: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = options.attempts ?? DEADLOCK_ATTEMPTS;
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (!isDeadlock(error) || attempt >= attempts) throw error;
      options.onRetry?.(attempt, error);
      const pause =
        (options.waitMs ?? DEADLOCK_WAIT_MS) * 2 ** (attempt - 1) * (0.5 + Math.random());
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
}
