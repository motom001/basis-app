/**
 * From Ablago (motom001/dms), path server/src/datenbank/db.ts: how many connections an app opens, and how several
 * processes share them.
 *
 * Measured in Ablago with 100 requests at once: 5, 10 and 20 connections were equally fast, because computing time
 * is the limit, not the number of connections. Each one costs PostgreSQL 5 to 10 MB. With one database on the same
 * machine, 40 connections of four processes were no faster than 22, they only waited longer for locks.
 */
export const CONNECTIONS_DEFAULT = 10;
export const CONNECTIONS_MIN = 2;
export const CONNECTIONS_MAX = 100;
/** Every further process adds this many to the default. */
export const CONNECTIONS_PER_PROCESS = 4;
/** The leading process gets this many more: one for the locks (`LockConnection`), the rest for background work. */
export const LEADER_EXTRA = 4;
/** The connection for locks counts towards the leader's share. */
export const LOCK_CONNECTIONS = 1;
/** The leader never gets fewer than its extra ones and two to work with. */
export const LEADER_MIN = LEADER_EXTRA + 2;
/** Left free for the database's superuser and other programs. */
export const CONNECTIONS_SPARE = 10;

export const defaultConnections = (processes = 1): number =>
  CONNECTIONS_DEFAULT + CONNECTIONS_PER_PROCESS * Math.max(0, processes - 1);

export interface ConnectionCount {
  /** For all processes together. */
  max: number;
  from: "default" | "setting";
  /** What was set but is no whole number from 2 to 100; the default counts then. */
  invalid?: string;
}

/** The number of connections from a setting (an environment variable of the app); empty means the default. */
export function connectionCount(setting: string | undefined, processes = 1): ConnectionCount {
  const max = defaultConnections(processes);
  const raw = setting?.trim();
  if (!raw) return { max, from: "default" };
  const wanted = Number(raw);
  if (!Number.isInteger(wanted) || wanted < CONNECTIONS_MIN || wanted > CONNECTIONS_MAX)
    return { max, from: "default", invalid: raw };
  return { max: wanted, from: "setting" };
}

export interface ConnectionShare {
  /** All processes together, after raising or cutting. */
  total: number;
  leader: number;
  /** Each further process; 0 with a single process. */
  others: number;
  /** Fewer were wanted than the processes need. */
  raised: boolean;
  /** More were wanted than the database allows. */
  cut: boolean;
}

/**
 * Splits `wanted` connections between `processes`. The leader keeps its extra ones first, the rest is split evenly.
 * Together never more than `allowed` (`max_connections`) minus the spare ones. A single process gets all.
 */
export function shareConnections(
  wanted: number,
  processes: number,
  allowed: number | null,
): ConnectionShare {
  let total = wanted;
  let cut = false;
  let raised = false;
  if (allowed && total > allowed - CONNECTIONS_SPARE) {
    total = Math.max(CONNECTIONS_MIN, allowed - CONNECTIONS_SPARE);
    cut = true;
  }
  if (processes <= 1) return { total, leader: total, others: 0, raised, cut };
  const further = processes - 1;
  const least = LEADER_MIN + CONNECTIONS_MIN * further;
  if (total < least) {
    total = least;
    raised = true;
  }
  let others = Math.max(CONNECTIONS_MIN, Math.floor((total - LEADER_EXTRA) / processes));
  if (total - others * further < LEADER_MIN)
    others = Math.max(CONNECTIONS_MIN, Math.floor((total - LEADER_MIN) / further));
  return { total, leader: total - others * further, others, raised, cut };
}

/** The share of one process; number 1 is the leader. */
export const shareOf = (share: ConnectionShare, process: number): number =>
  process <= 1 ? share.leader : share.others;

/** The pool of a process: its share, for the leader without the connection for locks (at least 1). */
export const poolSize = (share: number, leader: boolean): number =>
  Math.max(1, share - (leader ? LOCK_CONNECTIONS : 0));
