/**
 * System health → workers (#65): queues of background work with a limit, for the app and for
 * packages. After the generic part of Ablago's workers (motom001/dms, server/src/prozesse/ and
 * `ArbeiterStand` in shared/src/systemlast.ts): how many run, how many wait, how many were refused
 * because the queue was full. Browser-safe, no Node here.
 */
import type { WorkerState } from "./health.js";

export interface QueueOptions {
  /** Text key or plain name. */
  readonly name: string;
  readonly package?: string;
  /** How many run at once; default 1. `null` = no limit. */
  readonly limit?: number | null;
  /** How many may wait; more are refused. Default no bound. */
  readonly maxWaiting?: number;
}

export class QueueFull extends Error {
  constructor(readonly queue: string) {
    super(`Queue "${queue}" is full`);
    this.name = "QueueFull";
  }
}

export interface Queue {
  /** Runs the work when a place is free; throws `QueueFull` when too many wait. */
  run<T>(work: () => Promise<T>): Promise<T>;
  state(): WorkerState;
}

export interface WorkerBoard {
  /** A queue of the app or of a package; the same id gives the same queue. */
  queue(id: string, options: QueueOptions): Queue;
  remove(id: string): void;
  list(): WorkerState[];
}

export function createWorkerBoard(clock: () => Date = () => new Date()): WorkerBoard {
  const queues = new Map<string, Queue>();

  const make = (id: string, options: QueueOptions): Queue => {
    const limit = options.limit === undefined ? 1 : options.limit;
    const waiting: Array<() => void> = [];
    let running = 0;
    let done = 0;
    let failed = 0;
    let refused = 0;
    let lastRun: string | null = null;

    const next = () => {
      if (limit !== null && running >= limit) return;
      const go = waiting.shift();
      if (go) go();
    };
    return {
      async run<T>(work: () => Promise<T>): Promise<T> {
        if (limit !== null && running >= limit) {
          if (options.maxWaiting !== undefined && waiting.length >= options.maxWaiting) {
            refused += 1;
            throw new QueueFull(id);
          }
          await new Promise<void>((resolve) => waiting.push(resolve));
        }
        running += 1;
        lastRun = clock().toISOString();
        try {
          const result = await work();
          done += 1;
          return result;
        } catch (error) {
          failed += 1;
          throw error;
        } finally {
          running -= 1;
          next();
        }
      },
      state: () => ({
        id,
        name: options.name,
        ...(options.package === undefined ? {} : { package: options.package }),
        running,
        waiting: waiting.length,
        limit,
        done,
        failed,
        refused,
        lastRun,
      }),
    };
  };

  return {
    queue(id, options) {
      const known = queues.get(id);
      if (known) return known;
      const queue = make(id, options);
      queues.set(id, queue);
      return queue;
    },
    remove(id) {
      queues.delete(id);
    },
    list: () => [...queues.values()].map((q) => q.state()),
  };
}
