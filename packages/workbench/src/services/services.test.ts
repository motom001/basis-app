// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createWorkbenchServer } from "../server/handler.js";
import { demoAreaList } from "../demo/demo.js";
import { createServiceMeter } from "./meter.js";
import { createServicesServer } from "./server.js";
import { figures, isTimeout, percentile, type ServicesAnswer } from "./services.js";
import { memoryCallStore, sqliteCallStore, type CallStore } from "./store.js";

const call = (
  over: Partial<Parameters<ReturnType<typeof createServiceMeter>["record"]>[0]> = {},
) => ({
  service: "smtp",
  package: null,
  purpose: "send",
  firstMs: 10,
  ms: 100,
  sent: 300,
  received: 20,
  result: "ok" as const,
  ...over,
});

describe("figures", () => {
  it("gives mean, percentiles, errors and bytes", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([1, 2, 3, 4], 95)).toBe(4);
    const f = figures([
      { ...call(), time: "2026-12-12T09:00:00Z" },
      { ...call({ ms: 300, firstMs: null, result: "error" }), time: "2026-12-12T10:00:00Z" },
      { ...call({ ms: 200, result: "timeout" }) },
    ]);
    expect(f).toMatchObject({
      calls: 3,
      errors: 1,
      timeouts: 1,
      meanMs: 200,
      p50Ms: 200,
      p95Ms: 300,
      firstMs: 10,
      sent: 900,
    });
    expect(f.last).toBe("2026-12-12T10:00:00Z");
    expect(isTimeout(Object.assign(new Error("x"), { name: "TimeoutError" }))).toBe(true);
    expect(isTimeout({ code: "ETIMEDOUT" })).toBe(true);
    expect(isTimeout(new Error("refused"))).toBe(false);
  });
});

for (const [name, make] of [
  ["memory", () => memoryCallStore()],
  ["sqlite", () => sqliteCallStore(new DatabaseSync(":memory:"))],
] as const)
  describe(`meter with the ${name} store`, () => {
    let at = new Date("2026-12-12T10:00:00Z");
    const store: CallStore = make();
    const meter = createServiceMeter({ store, clock: () => at, account: () => "demo-anna" });

    it("measures calls, also failing ones, and never keeps more than metadata", async () => {
      await meter.measure({ service: "github", purpose: "release" }, async (probe) => {
        probe.first();
        probe.bytes(100, 2000);
      });
      await expect(
        meter.measure({ service: "smtp" }, async () => {
          throw Object.assign(new Error("slow"), { code: "ETIMEDOUT" });
        }),
      ).rejects.toThrow("slow");
      meter.record(call({ package: "demo.weather", service: "net", result: "error" }), {
        background: true,
      });
      const answer = await meter.overview(24);
      expect(answer.services.map((s) => [s.service, s.package, s.calls])).toEqual([
        ["github", null, 1],
        ["net", "demo.weather", 1],
        ["smtp", null, 1],
      ]);
      expect(answer.last.find((c) => c.service === "github")?.account).toBe("demo-anna");
      expect(answer.last.find((c) => c.service === "net")?.account).toBeNull();
      expect(answer.last.find((c) => c.service === "smtp")?.result).toBe("timeout");
      expect(Object.keys(answer.last[0] ?? {}).sort()).toEqual(
        [
          "account",
          "firstMs",
          "ms",
          "package",
          "purpose",
          "received",
          "result",
          "sent",
          "service",
          "time",
        ].sort(),
      );
      expect((await meter.overview(24, "demo.weather")).services).toHaveLength(1);
    });

    it("counts failures in a row and keeps monthly sums after the raw days", async () => {
      for (let i = 0; i < 3; i += 1) meter.record(call({ result: "error" }));
      const answer = await meter.overview(24);
      expect(answer.services.find((s) => s.service === "smtp")?.failingInARow).toBe(4);
      at = new Date("2027-02-01T10:00:00Z");
      await meter.cleanup();
      const later = await meter.overview(24);
      expect(later.services).toEqual([]);
      expect(later.months.find((m) => m.service === "smtp")).toMatchObject({
        month: "2026-12",
        calls: 4,
        errors: 4,
      });
    });
  });

describe("measured fetch", () => {
  it("measures the bytes and counts a 503 as an error, without keeping the URL", async () => {
    const store = memoryCallStore();
    const meter = createServiceMeter({ store });
    const fetcher = meter.measuredFetch(
      { service: "net", package: "demo.weather", purpose: "forecast" },
      async () =>
        new Response("x".repeat(10), { status: 503, headers: { "content-length": "10" } }),
    );
    await fetcher("https://weather.invalid/forecast?city=demo", { method: "POST", body: "abc" });
    await meter.settled();
    expect(store.kept[0]).toMatchObject({
      sent: 3,
      received: 10,
      result: "error",
      purpose: "forecast",
    });
    expect(JSON.stringify(store.kept)).not.toContain("weather.invalid");
  });
});

describe("external services on the server", () => {
  const meter = createServiceMeter();
  for (let i = 0; i < 3; i += 1)
    meter.record(call({ result: "error", package: "demo.weather", service: "net" }));
  const server = createServicesServer({ meter });
  const request = (method: string, path: string, areas = "services") =>
    new Request(`http://demo.invalid${path}`, { method, headers: { "x-areas": areas } });

  it("is bound to its area and answers the overview", async () => {
    const areas = demoAreaList();
    areas.add({ path: "services", group: "maintenance" });
    const workbench = createWorkbenchServer({
      areas,
      rules: server.rules,
      rights: { managedAreas: async (r) => (r.headers.get("x-areas") ?? "").split(",") },
    });
    expect(
      (await workbench.guard(request("GET", "/api/workbench/services", "rooms")))?.status,
    ).toBe(403);
    expect(await workbench.guard(request("GET", "/api/workbench/services?hours=1"))).toBeNull();
    const answer = (await (
      await server.handle(request("GET", "/api/workbench/services?hours=1"))
    )?.json()) as ServicesAnswer;
    expect(answer.hours).toBe(1);
    expect(answer.services[0]?.failingInARow).toBe(3);
    expect((await server.handle(request("POST", "/api/workbench/services")))?.status).toBe(405);
    expect(await server.handle(request("GET", "/api/workbench/other"))).toBeNull();
  });

  it("gives the overview a notice when a service keeps failing", async () => {
    expect(await server.overview.notices()).toEqual([
      {
        key: "services.failing:net.demo.weather",
        level: "warn",
        area: "services",
        text: {
          key: "workbench.services.notice.failing-package",
          values: { service: "net", package: "demo.weather", count: 3 },
        },
        action: { label: { key: "workbench.services.notice.open" }, href: "/workbench/services" },
      },
    ]);
  });
});
