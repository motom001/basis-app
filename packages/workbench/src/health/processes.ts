/**
 * System health → processes (#724): what runs in the container now, with CPU and memory, from `/proc`. After
 * Ablago's table of processes (motom001/dms, server/src/system/systemlast.ts).
 *
 * Only the name of a program is read, never its arguments: those can hold passwords and keys.
 */
import { readdirSync } from "node:fs";
import type { ProcessState, ProcessList } from "./health.js";
import { readPss, type Reader } from "./load.js";

/** `/proc` counts CPU time in hundredths of a second on every Linux. */
const TICKS = 100;
const KB = 1024;
/** So many are listed, the busiest first; a container that sees the whole server can have hundreds. */
export const PROCESSES_MAX = 15;

export const listPids = (): number[] => {
  try {
    return readdirSync("/proc")
      .filter((name) => /^\d+$/u.test(name))
      .map(Number);
  } catch {
    return [];
  }
};

export interface RawProcess {
  readonly pid: number;
  readonly name: string;
  /** CPU time used so far, in seconds. */
  readonly seconds: number;
  /** When it started, in ticks since the boot: tells a new process from an old one with the same id. */
  readonly started: number;
}

/** One process; `null` when it has ended, cannot be read or only waits to be cleared away. */
export function readProcess(read: Reader, pid: number): RawProcess | null {
  const text = read(`/proc/${String(pid)}/stat`);
  if (!text) return null;
  // The name in brackets may hold spaces and brackets itself: count only after the last one.
  const end = text.lastIndexOf(")");
  const fields = text
    .slice(end + 1)
    .trim()
    .split(/\s+/u);
  const seconds = (Number(fields[11]) + Number(fields[12])) / TICKS;
  const started = Number(fields[19]);
  // Threads of the kernel are children of process 2; only a container that sees the server has them.
  if (pid === 2 || fields[1] === "2") return null;
  if (end < 0 || fields[0] === "Z" || !Number.isFinite(seconds) || !Number.isFinite(started))
    return null;
  // The first word of the command without its folder: the short name is often only that of a thread.
  const command = read(`/proc/${String(pid)}/cmdline`)
    ?.split("\0")[0]
    ?.split(/[\s:]/u)[0];
  const name = command?.split("/").at(-1) || text.slice(text.indexOf("(") + 1, end);
  return { pid, name, seconds, started };
}

/** Its share of the memory (Pss); without the right to read that, what it holds itself (Rss). */
function memoryOf(read: Reader, pid: number): number | null {
  const share = readPss(read, pid);
  if (share !== null) return share;
  const kb = read(`/proc/${String(pid)}/status`)?.match(/^VmRSS:\s+(\d+)\s+kB/mu)?.[1];
  return kb ? Number(kb) * KB : null;
}

export interface ProcessSnapshot {
  /** In milliseconds. */
  readonly time: number;
  readonly processes: ReadonlyMap<number, RawProcess>;
}

export function takeSnapshot(
  read: Reader,
  pids: () => readonly number[],
  time: number,
): ProcessSnapshot {
  const processes = new Map<number, RawProcess>();
  for (const pid of pids()) {
    const one = readProcess(read, pid);
    if (one) processes.set(pid, one);
  }
  return { time, processes };
}

/** The processes of `now`, with the CPU they used since `before`; `null` when none can be read. */
export function processList(
  read: Reader,
  before: ProcessSnapshot | null,
  now: ProcessSnapshot,
  roles: { readonly app: number; readonly packages: number | null },
): ProcessList | null {
  if (now.processes.size === 0) return null;
  const seconds = before ? (now.time - before.time) / 1000 : 0;
  const withCpu = [...now.processes.values()].map((one) => {
    const old = before?.processes.get(one.pid);
    const known = old !== undefined && old.started === one.started && seconds >= 1;
    return {
      ...one,
      memory: memoryOf(read, one.pid),
      cpu: known
        ? Math.max(0, Math.round(((one.seconds - old.seconds) / seconds) * 1000) / 10)
        : null,
    };
  });
  const all = withCpu
    .sort((a, b) => (b.cpu ?? 0) - (a.cpu ?? 0) || (b.memory ?? 0) - (a.memory ?? 0))
    .map(({ pid, name, memory, cpu }): ProcessState => {
      const role =
        pid === roles.app
          ? ("app" as const)
          : pid === roles.packages
            ? ("packages" as const)
            : null;
      return { pid, name, ...(role ? { role } : {}), memory, cpu };
    });
  return {
    processes: all.slice(0, PROCESSES_MAX),
    more: Math.max(0, all.length - PROCESSES_MAX),
  };
}
