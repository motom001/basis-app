// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkStorageSettings, GB, toBytes } from "./health.js";
import { createStorageWatch, type SettingsStore } from "./storage.js";
import { createWorkerBoard, QueueFull } from "./workers.js";

const memory = (): SettingsStore => {
  const values = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return (values.get(key) as T | undefined) ?? null;
    },
    async set(key, value) {
      values.set(key, value);
    },
  };
};

describe("storage", () => {
  const disks: Record<string, { total: number; free: number }> = {
    "/demo/data": { total: 100 * GB, free: 50 * GB },
    "/demo/backup": { total: 100 * GB, free: 50 * GB },
    "/demo/small": { total: 20 * GB, free: 1.5 * GB },
  };
  const watch = (store = memory()) =>
    createStorageWatch({
      folders: [
        { id: "data", path: "/demo/data" },
        { id: "backup", path: "/demo/backup" },
        { id: "small", path: "/demo/small", label: "demo.small" },
        { id: "gone", path: "/demo/gone" },
      ],
      store,
      measurer: async (path) => {
        const disk = disks[path];
        if (!disk) throw new Error("ENOENT");
        return disk;
      },
      device: async (path) => (path === "/demo/backup" || path === "/demo/data" ? "1" : null),
      clock: () => new Date("2026-12-12T10:00:00Z"),
    });

  it("measures each folder with the default thresholds and says what it cannot measure", async () => {
    const state = await watch().measure();
    expect(state.level).toBe("limit");
    const [data, backup, small, gone] = state.folders;
    expect(data).toMatchObject({
      level: "ok",
      used: 50 * GB,
      warnBytes: 10 * GB,
      limitBytes: 2 * GB,
    });
    expect(data?.label).toBe("workbench.health.folder.data");
    expect(backup?.device).toBe(data?.device);
    expect(small).toMatchObject({ level: "limit", label: "demo.small" });
    expect(gone).toMatchObject({ level: null, total: null, free: null, used: null });
  });

  it("checks and keeps thresholds", async () => {
    const store = memory();
    const w = watch(store);
    expect(
      await w.save({
        warning: { value: 5, unit: "percent" },
        limit: { value: 6, unit: "percent" },
      }),
    ).toEqual({
      problem: "workbench.health.storage.problem.order",
    });
    expect(checkStorageSettings({ warning: { value: 95, unit: "percent" } })).toEqual({
      problem: "workbench.health.storage.problem.percent",
    });
    expect(checkStorageSettings({ limit: { value: -1 } })).toEqual({
      problem: "workbench.health.storage.problem.number",
    });
    const saved = await w.save({
      warning: { value: 1, unit: "gb" },
      limit: { value: 0.5, unit: "gb" },
    });
    expect("problem" in saved).toBe(false);
    expect((await w.measure()).folders[2]?.level).toBe("ok");
    expect(toBytes({ value: 10, unit: "percent" }, 1000)).toBe(100);
  });
});

describe("workers", () => {
  it("runs within the limit, lets the rest wait and refuses a full queue", async () => {
    const board = createWorkerBoard(() => new Date("2026-12-12T10:00:00Z"));
    const queue = board.queue("export", { name: "Export", limit: 1, maxWaiting: 1 });
    expect(board.queue("export", { name: "other" })).toBe(queue);
    let release: () => void = () => {};
    const first = queue.run(
      () => new Promise<string>((resolve) => (release = () => resolve("one"))),
    );
    const second = queue.run(async () => "two");
    await expect(queue.run(async () => "three")).rejects.toBeInstanceOf(QueueFull);
    expect(board.list()[0]).toMatchObject({ running: 1, waiting: 1, refused: 1, limit: 1 });
    release();
    expect(await first).toBe("one");
    expect(await second).toBe("two");
    await expect(queue.run(async () => Promise.reject(new Error("x")))).rejects.toThrow("x");
    expect(board.list()[0]).toMatchObject({
      running: 0,
      waiting: 0,
      done: 2,
      failed: 1,
      lastRun: "2026-12-12T10:00:00.000Z",
    });
    board.queue("ocr", { name: "Text recognition", package: "demo.ocr", limit: null });
    expect(board.list().map((w) => w.package ?? "app")).toEqual(["app", "demo.ocr"]);
    board.remove("ocr");
    expect(board.list()).toHaveLength(1);
  });
});
