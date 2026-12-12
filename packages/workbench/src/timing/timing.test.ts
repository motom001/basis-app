// @vitest-environment node
import { describe, expect, it } from "vitest";
import { memoryStore } from "../ports.js";
import { createTimer, developerMode, timedStore } from "./measure.js";
import { createTimingServer } from "./server.js";
import { readServerTiming, serverTimingHeader, split, timingText } from "./timing.js";
import { DEMO_PAGE_TIMING } from "./demo.js";

describe("Server-Timing", () => {
  it("writes and reads the phases", () => {
    const header = serverTimingHeader({
      wait: 0.42,
      app: 30,
      store: 12.5,
      storeCount: 4,
      rights: 3,
      json: 1.25,
      total: 32,
    });
    expect(header).toBe(
      'wait;dur=0.4, app;dur=30.0, store;dur=12.5;desc="4", rights;dur=3.0, json;dur=1.3, total;dur=32.0',
    );
    expect(readServerTiming(header)).toEqual({
      values: { wait: 0.4, app: 30, store: 12.5, rights: 3, json: 1.3, total: 32 },
      storeCount: 4,
    });
    expect(readServerTiming(null)).toEqual({ values: {} });
  });

  it("splits a request with the browser's times", () => {
    const parts = split(
      readServerTiming(
        'wait;dur=1, app;dur=30, store;dur=12;desc="4", rights;dur=3, json;dur=2, total;dur=33',
      ),
      {
        startTime: 100,
        requestStart: 105,
        responseStart: 150,
        responseEnd: 160,
        connectStart: 101,
        connectEnd: 103,
      },
      0,
    );
    expect(parts).toEqual({
      waitBrowser: 3,
      line: 14,
      waitServer: 1,
      rights: 3,
      processing: 15,
      store: 12,
      storeCount: 4,
      json: 2,
      transfer: 10,
    });
    expect(split({ values: {} }, undefined, 20)).toEqual({});
  });

  it("writes a page as text for support", () => {
    const text = timingText(DEMO_PAGE_TIMING);
    expect(text).toContain("Page: /rooms/living-room · until shown 184.6 ms");
    expect(text).toContain("  store: 62.5 ms (7)");
  });
});

describe("measuring on the server", () => {
  it("measures store, rights and JSON and sends the header only when on", async () => {
    let clock = 0;
    const tick = (ms: number) => {
      clock += ms;
    };
    let on = true;
    const timer = createTimer({ enabled: async () => on, now: () => clock });
    const store = timedStore(timer, {
      rooms: {
        list: async () => {
          tick(5);
          return ["kitchen"];
        },
      },
      count: () => {
        tick(2);
        return 1;
      },
      name: "demo",
    });
    const handler = timer.wrap(
      async () => {
        tick(1);
        await timer.rights(async () => {
          tick(3);
          await store.rooms.list();
        });
        store.count();
        const body = timer.json({ ok: true });
        tick(4);
        return new Response(body, { headers: { "x-demo": "1" } });
      },
      () => -2,
    );
    const response = await handler(new Request("http://demo.invalid/api/rooms"));
    expect(response?.headers.get("x-demo")).toBe("1");
    expect(readServerTiming(response?.headers.get("server-timing"))).toEqual({
      values: { wait: 2, app: 15, store: 7, rights: 3, json: 0, total: 17 },
      storeCount: 2,
    });
    expect(store.name).toBe("demo");
    on = false;
    const off = await handler(new Request("http://demo.invalid/api/rooms"));
    expect(off?.headers.get("server-timing")).toBeNull();
    expect(await timer.wrap(async () => null)(new Request("http://demo.invalid/x"))).toBeNull();
  });

  it("keeps the switch per own account, cached", async () => {
    let now = 0;
    const store = memoryStore();
    const mode = developerMode(store, 1000, () => now);
    expect(await mode.isOn("demo-sam")).toBe(false);
    await store.set("workbench.timing.developer:demo-sam", true);
    expect(await mode.isOn("demo-sam")).toBe(false);
    now = 2000;
    expect(await mode.isOn("demo-sam")).toBe(true);
    expect(await mode.isOn(null)).toBe(false);
  });

  it("lets a signed-in person switch it for their own account only", async () => {
    const server = createTimingServer({
      store: memoryStore(),
      account: async (r) => r.headers.get("x-account"),
      allowed: async (r) => r.headers.get("x-account") === "demo-sam",
    });
    const call = (account: string, method = "GET", body?: unknown) =>
      server.handle(
        new Request("http://demo.invalid/api/account/developer-mode", {
          method,
          headers: account ? { "x-account": account } : {},
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    expect((await call(""))?.status).toBe(401);
    expect(await (await call("demo-sam"))?.json()).toEqual({ on: false, allowed: true });
    expect(await (await call("demo-sam", "PUT", { on: true }))?.json()).toEqual({
      on: true,
      allowed: true,
    });
    expect((await call("demo-ben", "PUT", { on: true }))?.status).toBe(403);
    expect(
      await server.enabled(
        new Request("http://demo.invalid/", { headers: { "x-account": "demo-sam" } }),
      ),
    ).toBe(true);
    expect(
      await server.enabled(
        new Request("http://demo.invalid/", { headers: { "x-account": "demo-ben" } }),
      ),
    ).toBe(false);
    expect(await server.handle(new Request("http://demo.invalid/api/other"))).toBeNull();
  });
});
