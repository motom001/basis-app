/**
 * System health → load (#65): CPU, memory and network of the app's container. From Ablago
 * (motom001/dms), path server/src/system/systemlast.ts.
 *
 * Only what the container sees without extra rights is read: cgroup v2 (`cpu.stat`, `cpu.max`,
 * `memory.current`, `memory.max`) or v1 (`cpuacct.usage`, `cpu.cfs_quota_us`,
 * `memory.usage_in_bytes`, `memory.limit_in_bytes`), `/proc/net/dev` and
 * `/proc/<pid>/smaps_rollup`. What cannot be read stays `null` and shows as "not available":
 * nothing is guessed. One sample a minute, the last 60 in memory only. CPU and memory of the whole server
 * come from `/proc/stat` and `/proc/meminfo`, which a container sees as they are on the server.
 *
 * Left out from Ablago: PostgreSQL in the same container, the load test.
 */
import { readFileSync } from "node:fs";
import { availableParallelism, cpus, loadavg, totalmem } from "node:os";
import {
  HISTORY_MINUTES,
  sustainedHigh,
  type LoadState,
  type LoadWarning,
  type ProcessList,
  type Sample,
} from "./health.js";
import { listPids, processList, takeSnapshot, type ProcessSnapshot } from "./processes.js";

/** Reads a file as text; `null` when it is missing or cannot be read. */
export type Reader = (path: string) => string | null;
export const fileReader: Reader = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

/** Limits above 2^60 bytes mean "no limit" in cgroup v1. */
const NO_LIMIT = 2 ** 60;
const KB = 1024;
const number = (text: string | null | undefined) => {
  const value = Number(text?.trim());
  return text != null && text.trim() !== "" && Number.isFinite(value) ? value : null;
};

export interface Cgroup {
  readonly version: "v2" | "v1" | null;
  /** CPU time used by the container in microseconds (running total). */
  readonly cpuUs: number | null;
  /** Cores allowed (quota / period); `null` = no limit. */
  readonly cores: number | null;
  readonly memory: number | null;
  /** Limit in bytes; `null` = no limit set (or not readable). */
  readonly limit: number | null;
}

/** cgroup v2 before v1; reads only files under `root` (default /sys/fs/cgroup). */
export function readCgroup(read: Reader, root = "/sys/fs/cgroup"): Cgroup {
  const stat = read(`${root}/cpu.stat`);
  const memory = read(`${root}/memory.current`);
  if (stat !== null || memory !== null) {
    const usage = stat?.match(/^usage_usec\s+(\d+)/mu)?.[1];
    const [quota, period] = (read(`${root}/cpu.max`) ?? "").trim().split(/\s+/u);
    const q = quota && quota !== "max" ? number(quota) : null;
    const p = number(period);
    const max = read(`${root}/memory.max`)?.trim();
    return {
      version: "v2",
      cpuUs: number(usage),
      cores: q && p ? q / p : null,
      memory: number(memory),
      limit: max && max !== "max" ? number(max) : null,
    };
  }
  const either = (name: string) =>
    read(`${root}/cpuacct/${name}`) ?? read(`${root}/cpu,cpuacct/${name}`);
  const cpuDir = (name: string) =>
    read(`${root}/cpu/${name}`) ?? read(`${root}/cpu,cpuacct/${name}`);
  const usageNs = number(either("cpuacct.usage"));
  const quota = number(cpuDir("cpu.cfs_quota_us"));
  const period = number(cpuDir("cpu.cfs_period_us"));
  const used = number(read(`${root}/memory/memory.usage_in_bytes`));
  const limit = number(read(`${root}/memory/memory.limit_in_bytes`));
  if (usageNs === null && used === null)
    return { version: null, cpuUs: null, cores: null, memory: null, limit: null };
  return {
    version: "v1",
    cpuUs: usageNs === null ? null : usageNs / 1000,
    cores: quota !== null && quota > 0 && period ? quota / period : null,
    memory: used,
    limit: limit !== null && limit < NO_LIMIT ? limit : null,
  };
}

/** Bytes received and sent on every interface but `lo`, from `/proc/net/dev`. */
export function readNetwork(text: string | null): { rx: number; tx: number } | null {
  if (!text) return null;
  let rx = 0;
  let tx = 0;
  let found = false;
  for (const line of text.split("\n").slice(2)) {
    const colon = line.indexOf(":");
    const name = line.slice(0, colon).trim();
    if (colon < 0 || !name || name === "lo") continue;
    const fields = line
      .slice(colon + 1)
      .trim()
      .split(/\s+/u)
      .map(Number);
    const r = fields[0];
    const t = fields[8];
    if (fields.length < 9 || r === undefined || t === undefined) continue;
    if (!Number.isFinite(r) || !Number.isFinite(t)) continue;
    rx += r;
    tx += t;
    found = true;
  }
  return found ? { rx, tx } : null;
}

/** Proportional share of memory (Pss) of a process in bytes; shared memory counts in part. */
export function readPss(read: Reader, pid: number): number | null {
  const kb = read(`/proc/${String(pid)}/smaps_rollup`)?.match(/^Pss:\s+(\d+)\s+kB/mu)?.[1];
  return kb ? Number(kb) * KB : null;
}

/** CPU time of the whole server so far, all cores together: busy and in total. */
export function readServerCpu(text: string | null): { busy: number; total: number } | null {
  // user nice system idle iowait irq softirq steal; guest time is in user already.
  const fields = text
    ?.split("\n")
    .find((line) => line.startsWith("cpu "))
    ?.trim()
    .split(/\s+/u)
    .slice(1, 9)
    .map(Number);
  if (!fields || fields.length < 4 || !fields.every(Number.isFinite)) return null;
  const total = fields.reduce((sum, one) => sum + one, 0);
  return { total, busy: total - (fields[3] ?? 0) - (fields[4] ?? 0) };
}

/** Memory of the whole server in bytes. What the system could give back at once does not count as used. */
export function readServerMemory(text: string | null): { used: number; total: number } | null {
  const value = (name: string) =>
    number(text?.match(new RegExp(`^${name}:\\s+(\\d+)\\s+kB`, "mu"))?.[1]);
  const total = value("MemTotal");
  const free = value("MemAvailable");
  return total && free !== null
    ? { used: Math.max(0, total - free) * KB, total: total * KB }
    : null;
}

interface Raw {
  readonly t: number;
  readonly cpuUs: number | null;
  readonly network: { rx: number; tx: number } | null;
  readonly server: { busy: number; total: number } | null;
}

export interface LoadOptions {
  readonly read?: Reader;
  readonly cgroupRoot?: string;
  /** Pid of the package runner, when it runs. */
  readonly runner?: () => number | null;
  /** The ids of every process; default the folders of `/proc`. */
  readonly pids?: () => readonly number[];
  readonly clock?: () => number;
  /** The machine; tests pass fixed values. */
  readonly machine?: {
    readonly cores: () => number;
    readonly memory: () => number;
    readonly loadAverage: () => readonly number[];
    readonly hostCores: () => number;
    readonly pid: number;
  };
}

const MACHINE = {
  cores: availableParallelism,
  memory: totalmem,
  loadAverage: loadavg,
  hostCores: () => cpus().length,
  pid: process.pid,
};

export interface LoadSampler {
  start(intervalMs?: number): void;
  stop(): void;
  /** One sample (every minute); open for tests. */
  sample(): Sample | null;
  warnings(): LoadWarning[];
  state(): LoadState;
  /** What runs now; `null` when it cannot be read. */
  processes(): ProcessList | null;
}

export function createLoadSampler(options: LoadOptions = {}): LoadSampler {
  const read = options.read ?? fileReader;
  const clock = options.clock ?? Date.now;
  const machine = options.machine ?? MACHINE;
  const cgroup = () => readCgroup(read, options.cgroupRoot);
  let history: Sample[] = [];
  let last: Raw | null = null;
  let seen: ProcessSnapshot | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  const raw = (): Raw => ({
    t: clock(),
    cpuUs: cgroup().cpuUs,
    network: readNetwork(read("/proc/net/dev")),
    server: readServerCpu(read("/proc/stat")),
  });
  const look = () => takeSnapshot(read, options.pids ?? listPids, clock());
  const cores = (c: Cgroup) => c.cores ?? machine.cores();
  const round = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

  const between = (from: Raw, to: Raw): Sample => {
    const c = cgroup();
    const seconds = Math.max(0.001, (to.t - from.t) / 1000);
    const cpu =
      from.cpuUs !== null && to.cpuUs !== null
        ? Math.min(100, Math.max(0, ((to.cpuUs - from.cpuUs) / 1e6 / seconds / cores(c)) * 100))
        : null;
    const limit = c.limit ?? (c.memory !== null ? machine.memory() : null);
    const memory = c.memory !== null && limit ? Math.min(100, (c.memory / limit) * 100) : null;
    const net =
      from.network && to.network
        ? {
            rx: Math.max(0, (to.network.rx - from.network.rx) / seconds),
            tx: Math.max(0, (to.network.tx - from.network.tx) / seconds),
          }
        : null;
    const ticks = from.server && to.server ? to.server.total - from.server.total : 0;
    const serverCpu =
      from.server && to.server && ticks > 0
        ? Math.min(100, Math.max(0, ((to.server.busy - from.server.busy) / ticks) * 100))
        : null;
    const serverMemory = readServerMemory(read("/proc/meminfo"));
    return {
      time: new Date(to.t).toISOString(),
      cpu: round(cpu),
      memory: round(memory),
      rx: net ? Math.round(net.rx) : null,
      tx: net ? Math.round(net.tx) : null,
      serverCpu: round(serverCpu),
      serverMemory: round(serverMemory && (serverMemory.used / serverMemory.total) * 100),
    };
  };

  const sampler: LoadSampler = {
    start(intervalMs = 60_000) {
      if (timer) return;
      last = raw();
      seen = look();
      timer = setInterval(() => sampler.sample(), intervalMs);
      (timer as { unref?: () => void }).unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
    sample() {
      const fresh = raw();
      const before = last;
      last = fresh;
      seen = look();
      if (!before) return null;
      const point = between(before, fresh);
      history = [...history, point].slice(-HISTORY_MINUTES);
      return point;
    },
    warnings: () => sustainedHigh(history),
    state() {
      const c = cgroup();
      const fresh = raw();
      // "Now": since the last sample; less than a second ago, the last sample stands.
      const now =
        last && fresh.t - last.t >= 1000
          ? between(last, fresh)
          : (history.at(-1) ?? {
              time: new Date(fresh.t).toISOString(),
              cpu: null,
              memory: null,
              rx: null,
              tx: null,
              serverCpu: null,
              serverMemory: null,
            });
      const average = machine.loadAverage().map((x) => Math.round(x * 100) / 100);
      return {
        now,
        history: [...history],
        cgroup: c.version,
        cores: Math.round(cores(c) * 100) / 100,
        coresLimited: c.cores !== null,
        memory: {
          used: c.memory,
          limit: c.limit ?? (c.memory !== null ? machine.memory() : null),
          unlimited: c.limit === null,
        },
        serverMemory: readServerMemory(read("/proc/meminfo")),
        loadAverage: [average[0] ?? 0, average[1] ?? 0, average[2] ?? 0],
        hostCores: machine.hostCores(),
        network: fresh.network !== null,
        warnings: sampler.warnings(),
      };
    },
    processes: () =>
      processList(read, seen, look(), {
        app: machine.pid,
        packages: options.runner?.() ?? null,
      }),
  };
  return sampler;
}
