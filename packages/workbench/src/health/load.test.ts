// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sustainedHigh, type Sample } from "./health.js";
import {
  createLoadSampler,
  readCgroup,
  readNetwork,
  readPss,
  readServerCpu,
  readServerMemory,
  type Reader,
} from "./load.js";

const files =
  (map: Record<string, string>): Reader =>
  (path) =>
    map[path] ?? null;

const NET = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 9999 1 0 0 0 0 0 0 9999 1 0 0 0 0 0 0
  eth0: 1000 10 0 0 0 0 0 0 500 5 0 0 0 0 0 0
  eth1: 24 1 0 0 0 0 0 0 12 1 0 0 0 0 0 0
`;

describe("load: reading what the container sees", () => {
  it("reads cgroup v2 with a CPU quota and a memory limit", () => {
    const c = readCgroup(
      files({
        "/sys/fs/cgroup/cpu.stat": "usage_usec 5000000\nuser_usec 1\n",
        "/sys/fs/cgroup/cpu.max": "200000 100000\n",
        "/sys/fs/cgroup/memory.current": "1073741824\n",
        "/sys/fs/cgroup/memory.max": "4294967296\n",
      }),
    );
    expect(c).toEqual({
      version: "v2",
      cpuUs: 5_000_000,
      cores: 2,
      memory: 2 ** 30,
      limit: 2 ** 32,
    });
  });

  it("reads cgroup v2 without limits as null, not as a guess", () => {
    const c = readCgroup(
      files({
        "/sys/fs/cgroup/cpu.stat": "usage_usec 1\n",
        "/sys/fs/cgroup/cpu.max": "max 100000\n",
        "/sys/fs/cgroup/memory.current": "10\n",
        "/sys/fs/cgroup/memory.max": "max\n",
      }),
    );
    expect(c.cores).toBeNull();
    expect(c.limit).toBeNull();
  });

  it("falls back to cgroup v1, where a huge limit means none", () => {
    const c = readCgroup(
      files({
        "/sys/fs/cgroup/cpu,cpuacct/cpuacct.usage": "3000000000",
        "/sys/fs/cgroup/cpu,cpuacct/cpu.cfs_quota_us": "-1",
        "/sys/fs/cgroup/cpu,cpuacct/cpu.cfs_period_us": "100000",
        "/sys/fs/cgroup/memory/memory.usage_in_bytes": "2048",
        "/sys/fs/cgroup/memory/memory.limit_in_bytes": "9223372036854771712",
      }),
    );
    expect(c).toEqual({ version: "v1", cpuUs: 3_000_000, cores: null, memory: 2048, limit: null });
    expect(readCgroup(files({}))).toEqual({
      version: null,
      cpuUs: null,
      cores: null,
      memory: null,
      limit: null,
    });
  });

  it("sums the network without lo, and reads Pss", () => {
    expect(readNetwork(NET)).toEqual({ rx: 1024, tx: 512 });
    expect(readNetwork(null)).toBeNull();
    expect(readPss(files({ "/proc/7/smaps_rollup": "Rss: 10 kB\nPss:   200 kB\n" }), 7)).toBe(
      204_800,
    );
    expect(readPss(files({}), 7)).toBeNull();
  });
});

describe("load: the whole server", () => {
  it("reads CPU and memory, and counts neither guests nor waiting for a disk as busy", () => {
    expect(readServerCpu("cpu  10 0 20 60 5 0 5 0 7 0\ncpu0 1 1 1 1\n")).toEqual({
      total: 100,
      busy: 35,
    });
    expect(readServerCpu("cpu0 1 1 1 1\n")).toBeNull();
    expect(
      readServerMemory("MemTotal:   1000 kB\nMemFree:  100 kB\nMemAvailable:    400 kB\n"),
    ).toEqual({ used: 600 * 1024, total: 1000 * 1024 });
    expect(readServerMemory("MemTotal: 1000 kB\n")).toBeNull();
  });
});

describe("load: samples and warnings", () => {
  it("measures CPU, memory and network between two samples", () => {
    let now = 0;
    let usage = 0;
    let rx = 0;
    const read: Reader = (path) =>
      ({
        "/sys/fs/cgroup/cpu.stat": `usage_usec ${String(usage)}\n`,
        "/sys/fs/cgroup/cpu.max": "100000 100000",
        "/sys/fs/cgroup/memory.current": "512",
        "/sys/fs/cgroup/memory.max": "1024",
        "/proc/net/dev": `h\nh\n eth0: ${String(rx)} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n`,
        "/proc/1/smaps_rollup": "Pss: 1 kB\n",
      })[path] ?? null;
    const sampler = createLoadSampler({
      read,
      clock: () => now,
      machine: {
        cores: () => 4,
        memory: () => 4096,
        loadAverage: () => [0.5, 0.25, 0.125],
        hostCores: () => 4,
        pid: 1,
      },
    });
    sampler.start(60_000);
    sampler.stop();
    now = 60_000;
    usage = 30_000_000; // 30 s of one core in 60 s
    rx = 6000;
    expect(sampler.sample()).toEqual({
      time: new Date(60_000).toISOString(),
      cpu: 50,
      memory: 50,
      rx: 100,
      tx: 0,
      serverCpu: null,
      serverMemory: null,
    });
    const state = sampler.state();
    expect(state.cgroup).toBe("v2");
    expect(state.cores).toBe(1);
    expect(state.coresLimited).toBe(true);
    expect(state.memory).toEqual({ used: 512, limit: 1024, unlimited: false });
    expect(state.loadAverage).toEqual([0.5, 0.25, 0.13]);
    expect(state.history).toHaveLength(1);
  });

  it("keeps the last 60 samples and warns when a value stays high for 5 minutes", () => {
    const sample = (cpu: number | null, memory: number | null): Sample => ({
      time: "",
      cpu,
      memory,
      rx: null,
      tx: null,
      serverCpu: null,
      serverMemory: null,
    });
    expect(sustainedHigh([sample(95, 10), sample(95, 10)])).toEqual([]);
    const high = Array.from({ length: 5 }, () => sample(95, 92));
    expect(sustainedHigh(high)).toEqual(["cpu", "memory"]);
    expect(sustainedHigh([...high.slice(1), sample(50, null)])).toEqual([]);
  });
});
