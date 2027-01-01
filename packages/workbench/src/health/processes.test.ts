// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Reader } from "./load.js";
import { PROCESSES_MAX, processList, readProcess, takeSnapshot } from "./processes.js";

/** `/proc/<pid>/stat`: user and system time are fields 14 and 15, the start is field 22. */
const stat = (pid: number, name: string, ticks: number, started = 100, state = "S") =>
  `${String(pid)} (${name}) ${state} 1 1 1 0 -1 0 0 0 0 0 ${String(ticks)} 0 0 0 20 0 1 0 ${String(started)} 0 0`;
const files =
  (map: Record<string, string>): Reader =>
  (path) =>
    map[path] ?? null;
const roles = { app: 7, packages: null };

describe("processes", () => {
  it("shows the name of the program, never its arguments", () => {
    const read = files({
      "/proc/7/stat": stat(7, "MainThread", 250),
      "/proc/7/cmdline": "/usr/bin/node\0server.ts\0--token=secret\0",
      "/proc/8/stat": stat(8, "a (b) c", 0),
      "/proc/9/stat": stat(9, "postgres", 0),
      "/proc/9/cmdline": "postgres: app demo [local] idle",
    });
    expect(readProcess(read, 7)).toEqual({ pid: 7, name: "node", seconds: 2.5, started: 100 });
    expect(readProcess(read, 8)?.name).toBe("a (b) c");
    expect(readProcess(read, 9)?.name).toBe("postgres");
  });

  it("leaves out what has ended", () => {
    expect(readProcess(files({ "/proc/7/stat": stat(7, "sh", 0, 100, "Z") }), 7)).toBeNull();
    const kernel = stat(9, "kworker/0:0", 0).replace(" S 1 ", " S 2 ");
    expect(readProcess(files({ "/proc/9/stat": kernel }), 9)).toBeNull();
    expect(readProcess(files({}), 7)).toBeNull();
  });

  it("measures the CPU between two looks, and not for a new process with an old number", () => {
    const at = (time: number, first: string, second: string) =>
      takeSnapshot(files({ "/proc/7/stat": first, "/proc/8/stat": second }), () => [7, 8], time);
    const before = at(0, stat(7, "node", 100), stat(8, "sh", 900, 100));
    const now = at(10_000, stat(7, "node", 600), stat(8, "pdftoppm", 950, 2000));
    const read = files({
      "/proc/7/smaps_rollup": "Pss: 2 kB\n",
      "/proc/8/status": "VmRSS:\t 4 kB\n",
    });
    expect(processList(read, before, now, roles)).toEqual({
      processes: [
        { pid: 7, name: "node", role: "app", memory: 2048, cpu: 50 },
        { pid: 8, name: "pdftoppm", memory: 4096, cpu: null },
      ],
      more: 0,
    });
  });

  it("lists the busiest and counts the rest; says nothing when none can be read", () => {
    const pids = Array.from({ length: PROCESSES_MAX + 5 }, (_, i) => i + 10);
    const read: Reader = (path) => (path.endsWith("/stat") ? stat(1, "sh", 0) : null);
    const list = processList(
      read,
      null,
      takeSnapshot(read, () => pids, 0),
      roles,
    );
    expect(list?.processes).toHaveLength(PROCESSES_MAX);
    expect(list?.more).toBe(5);
    expect(
      processList(
        read,
        null,
        takeSnapshot(read, () => [], 0),
        roles,
      ),
    ).toBeNull();
  });
});
