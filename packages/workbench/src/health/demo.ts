/**
 * Made-up system health of the demo house, for tests, screenshots and the README: no real data.
 */
import { GB, type HealthAnswer, type Sample } from "./health.js";

const minute = 60_000;
const start = Date.parse("2026-12-12T09:00:00Z");

const history: Sample[] = Array.from({ length: 60 }, (_, i) => ({
  time: new Date(start + i * minute).toISOString(),
  cpu: Math.round((12 + 8 * Math.sin(i / 6) + (i > 48 ? 25 : 0)) * 10) / 10,
  memory: Math.round((41 + i / 10) * 10) / 10,
  rx: 18_000 + ((i * 7919) % 9000),
  tx: 6_000 + ((i * 3571) % 4000),
  serverCpu: Math.round((24 + 6 * Math.sin(i / 9) + (i > 48 ? 14 : 0)) * 10) / 10,
  serverMemory: Math.round((63 + i / 20) * 10) / 10,
}));

export const DEMO_HEALTH: HealthAnswer = {
  load: {
    now: history.at(-1) as Sample,
    history,
    cgroup: "v2",
    cores: 2,
    coresLimited: true,
    memory: { used: 0.95 * GB, limit: 2 * GB, unlimited: false },
    serverMemory: { used: 10.6 * GB, total: 16 * GB },
    loadAverage: [0.42, 0.37, 0.31],
    hostCores: 4,
    network: true,
    warnings: [],
  },
  processes: {
    processes: [
      { pid: 7, name: "node", role: "app", memory: 310 * 1024 ** 2, cpu: 18.4 },
      { pid: 21, name: "node", role: "packages", memory: 96 * 1024 ** 2, cpu: 6.2 },
      { pid: 48, name: "pdftoppm", memory: 41 * 1024 ** 2, cpu: null },
    ],
    more: 0,
  },
  storage: {
    level: "warning",
    measured: "2026-12-12T10:00:00Z",
    settings: { warning: { value: 10, unit: "percent" }, limit: { value: 2, unit: "gb" } },
    folders: [
      {
        id: "data",
        label: "workbench.health.folder.data",
        path: "/data",
        total: 64 * GB,
        free: 22.4 * GB,
        used: 41.6 * GB,
        device: "a",
        level: "ok",
        warnBytes: 6.4 * GB,
        limitBytes: 2 * GB,
      },
      {
        id: "packages",
        label: "workbench.health.folder.packages",
        path: "/data/packages",
        total: 64 * GB,
        free: 22.4 * GB,
        used: 41.6 * GB,
        device: "a",
        level: "ok",
        warnBytes: 6.4 * GB,
        limitBytes: 2 * GB,
      },
      {
        id: "backup",
        label: "workbench.health.folder.backup",
        path: "/backup",
        total: 32 * GB,
        free: 2.9 * GB,
        used: 29.1 * GB,
        device: "b",
        level: "warning",
        warnBytes: 3.2 * GB,
        limitBytes: 2 * GB,
      },
      {
        id: "mount:/media/photos",
        label: "/media/photos",
        path: "/media/photos",
        mounted: true,
        total: 4000 * GB,
        free: 2310 * GB,
        used: 1690 * GB,
        device: "c",
        level: "ok",
        warnBytes: 400 * GB,
        limitBytes: 2 * GB,
      },
    ],
  },
  workers: [
    {
      id: "backup",
      name: "Backup",
      running: 0,
      waiting: 0,
      limit: 1,
      done: 14,
      failed: 0,
      refused: 0,
      lastRun: "2026-12-12T03:00:00Z",
    },
    {
      id: "demo.weather.fetch",
      name: "Weather forecast",
      package: "demo.weather",
      running: 1,
      waiting: 2,
      limit: 1,
      done: 312,
      failed: 3,
      refused: 0,
      lastRun: "2026-12-12T09:59:00Z",
    },
  ],
  queries: [
    {
      query: "SELECT * FROM rooms WHERE floor = ?",
      calls: 1204,
      meanMs: 0.4,
      maxMs: 12.3,
      totalMs: 481.6,
    },
    {
      query: "UPDATE settings SET value = ? WHERE key = ?",
      calls: 87,
      meanMs: 2.1,
      maxMs: 31.0,
      totalMs: 182.7,
    },
  ],
};
