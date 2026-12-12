// @vitest-environment node
import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import type { OverviewSource } from "../ports.js";
import { createWorkbenchServer } from "../server/handler.js";
import { GB, type HealthAnswer } from "./health.js";
import { createLoadSampler } from "./load.js";
import { createHealthServer } from "./server.js";
import { createStorageWatch, type SettingsStore } from "./storage.js";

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

const health = (queries?: () => Promise<[]>) =>
  createHealthServer({
    load: createLoadSampler({ read: () => null }),
    storage: createStorageWatch({
      folders: [{ id: "data", path: "/demo/data" }],
      store: memory(),
      measurer: async () => ({ total: 10 * GB, free: 0.5 * GB }),
      device: async () => null,
    }),
    workers: () => [],
    ...(queries ? { queries } : {}),
  });

const request = (method: string, path: string, areas: string, body?: unknown) =>
  new Request(`http://demo.invalid${path}`, {
    method,
    headers: { "x-areas": areas },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe("system health on the server", () => {
  it("is bound to its area, so the Workbench's guard checks the right", async () => {
    const server = health();
    const workbench = createWorkbenchServer({
      areas: demoAreaList(),
      rules: server.rules,
      rights: {
        async managedAreas(r) {
          const a = r.headers.get("x-areas") ?? "";
          return a === "all" ? null : a.split(",");
        },
      },
    });
    expect((await workbench.guard(request("GET", "/api/workbench/health", "rooms")))?.status).toBe(
      403,
    );
    expect(await workbench.guard(request("GET", "/api/workbench/health", "health"))).toBeNull();
    expect(
      await workbench.guard(request("PUT", "/api/workbench/health/storage", "health")),
    ).toBeNull();
  });

  it("answers load, storage and workers, and hides queries the store cannot measure", async () => {
    const answer = await health().handle(request("GET", "/api/workbench/health", "health"));
    const body = (await answer?.json()) as HealthAnswer;
    expect(body.load.cgroup).toBeNull();
    expect(body.load.now.cpu).toBeNull();
    expect(body.storage.level).toBe("limit");
    expect(body.queries).toBeNull();
    const withQueries = await health(async () => []).handle(
      request("GET", "/api/workbench/health", "health"),
    );
    expect(((await withQueries?.json()) as HealthAnswer).queries).toEqual([]);
  });

  it("keeps thresholds and refuses wrong ones with a text key", async () => {
    const server = health();
    const wrong = await server.handle(
      request("PUT", "/api/workbench/health/storage", "health", {
        warning: { value: 99, unit: "percent" },
      }),
    );
    expect(wrong?.status).toBe(422);
    expect(await wrong?.json()).toEqual({ error: "workbench.health.storage.problem.percent" });
    const right = await server.handle(
      request("PUT", "/api/workbench/health/storage", "health", {
        warning: { value: 0.4, unit: "gb" },
        limit: { value: 0.2, unit: "gb" },
      }),
    );
    expect(right?.status).toBe(200);
    expect(((await right?.json()) as HealthAnswer["storage"]).level).toBe("ok");
    expect((await server.handle(request("POST", "/api/workbench/health", "health")))?.status).toBe(
      405,
    );
    expect(await server.handle(request("GET", "/api/workbench/other", "health"))).toBeNull();
  });

  it("gives the overview a red notice at the limit", async () => {
    const source: OverviewSource = health().overview;
    const notices = await source.notices?.(new Request("http://demo.invalid/"));
    expect(notices).toEqual([
      {
        key: "health.storage",
        level: "bad",
        area: "health",
        text: { key: "workbench.health.notice.storage-limit", values: { folders: "/demo/data" } },
        action: { label: { key: "workbench.health.notice.open" }, href: "/workbench/health" },
      },
    ]);
  });
});
