// @vitest-environment node
import { describe, expect, it } from "vitest";
import { memoryStore } from "../ports.js";
import { switchDebug, syncDebug, SWITCH_KEY, VARIABLE_KEY } from "./debug.js";
import { DEBUG_MS, line, withoutSecrets, type LogAnswer } from "./log.js";
import { createLog } from "./logger.js";
import { createLogServer, logAnswer, sinceFor, type LogCluster } from "./server.js";

const T0 = Date.parse("2026-12-12T10:00:00Z");

describe("the log", () => {
  it("writes from its level, with who asked, without secrets, as safe lines", () => {
    const lines: string[] = [];
    let now = T0;
    const log = createLog({ out: (l) => lines.push(l), clock: () => now });
    const http = log.module("http");
    http.debug("not written");
    log.withContext({ account: "demo-anna", request: "q-1" }, () => {
      http.info("Signed in\nFAKE INFO line", { password: "x", token: "", room: "kitchen" });
    });
    expect(log.entries()).toHaveLength(1);
    const [entry] = log.entries();
    expect(entry).toMatchObject({ account: "demo-anna", request: "q-1", module: "http" });
    expect(entry?.details).toEqual({ password: "set", token: "not set", room: "kitchen" });
    expect(lines[0]).toBe(
      '2026-12-12T10:00:00.000Z INFO  [http] Signed in\n  | FAKE INFO line account=demo-anna request=q-1 password=set token="not set" room=kitchen',
    );
    now += 25 * 60 * 60 * 1000;
    http.warn("later");
    expect(log.entries().map((e) => e.text)).toEqual(["later"]);
  });

  it("keeps at most the newest entries and filters them", () => {
    const log = createLog({ out: () => {}, maxEntries: 3, clock: () => T0 });
    const m = log.module("system");
    for (const text of ["a", "b", "c", "d"]) m.info(text);
    log.withContext({ account: "package:demo-weather" }, () => {
      log.module("packages").error("weather down", { service: "weather.demo.invalid" });
    });
    expect(log.kept).toBe(3);
    expect(log.entries({ level: "error" }).map((e) => e.text)).toEqual(["weather down"]);
    expect(log.entries({ search: "WEATHER.demo" })).toHaveLength(1);
    expect(log.entries({ account: "package:demo-weather", module: "packages" })).toHaveLength(1);
    expect(log.entries({ since: 4 }).map((e) => e.nr)).toEqual([5]);
    expect(log.accounts()).toEqual(["package:demo-weather"]);
    expect(log.perModule()).toEqual({ system: 2, packages: 1 });
  });

  it("removes secrets deep and in lists", () => {
    expect(withoutSecrets({ a: [{ apiKey: "k" }], b: { Authorization: "Bearer x" } })).toEqual({
      a: [{ apiKey: "set" }],
      b: { Authorization: "set" },
    });
    expect(
      line({
        nr: 1,
        at: "t",
        level: "error",
        module: "x",
        text: "bad\u001b[31m",
        details: { error: "E\nat f" },
      }),
    ).toBe("t ERROR [x] bad\\u001b[31m\n  | E\n  | at f");
  });

  it("tells observers about warnings and errors", () => {
    const log = createLog({ out: () => {} });
    const seen: string[] = [];
    const stop = log.observe((e) => seen.push(e.text));
    log.module("system").info("quiet");
    log.module("system").error("loud");
    stop();
    log.module("system").error("after");
    expect(seen).toEqual(["loud"]);
  });
});

describe("debug mode", () => {
  it("runs 24 hours from the Workbench for all processes, then ends by itself", async () => {
    const store = memoryStore();
    let now = T0;
    const one = createLog({ out: () => {}, clock: () => now });
    const two = createLog({ out: () => {}, clock: () => now });
    const state = await switchDebug(store, one, true, "demo-admin", undefined, now);
    expect(state).toMatchObject({ on: true, source: "workbench", by: "demo-admin" });
    await syncDebug(store, two, undefined, now);
    expect(two.level).toBe("debug");
    now += DEBUG_MS + 1;
    expect(one.level).toBe("info");
    await syncDebug(store, two, undefined, now);
    expect(await store.get(SWITCH_KEY)).toBeNull();
    expect(two.entries().some((e) => e.text.includes("ended by itself"))).toBe(true);
  });

  it("takes LOG_LEVEL=debug for 24 hours and then says to remove it", async () => {
    const store = memoryStore();
    let now = T0;
    const log = createLog({ level: "debug", out: () => {}, clock: () => now });
    expect((await syncDebug(store, log, "debug", now)).source).toBe("variable");
    now += DEBUG_MS + 1;
    const after = await syncDebug(store, log, "debug", now);
    expect(after).toMatchObject({ on: false, base: "info" });
    expect(after.variableEnded).not.toBeNull();
    await syncDebug(store, log, undefined, now);
    expect(await store.get(VARIABLE_KEY)).toBeNull();
  });
});

describe("the log on the server", () => {
  const request = (method: string, path: string, body?: unknown) =>
    new Request(`http://demo.invalid${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });

  it("answers with filters, only new ones, and switches debug", async () => {
    const log = createLog({ out: () => {}, clock: () => T0 });
    log.module("http").info("GET /rooms");
    log.module("database").warn("Slow query");
    const server = createLogServer({
      log,
      store: memoryStore(),
      actor: async () => "demo-admin",
      clock: () => T0,
      audit: async (_r, q) => [
        {
          seq: 1,
          at: T0,
          actor: "demo-admin",
          action: "log.trim",
          result: "ok",
          ...(q.actor ? {} : {}),
        },
      ],
    });
    expect(server.rules).toEqual([
      ["*", "/api/workbench/log/settings*", ["logging"]],
      ["*", "/api/workbench/log*", ["log"]],
    ]);
    const all = (await (
      await server.handle(request("GET", "/api/workbench/log"))
    )?.json()) as LogAnswer;
    expect(all.entries.map((e) => e.text)).toEqual(["Slow query", "GET /rooms"]);
    expect(all.modules).toContain("backup");
    const warn = (await (
      await server.handle(request("GET", "/api/workbench/log?level=warn&module=database"))
    )?.json()) as LogAnswer;
    expect(warn.entries).toHaveLength(1);
    log.module("http").info("GET /weather");
    const fresh = (await (
      await server.handle(request("GET", `/api/workbench/log?since=${String(all.last)}`))
    )?.json()) as LogAnswer;
    expect(fresh.entries.map((e) => e.text)).toEqual(["GET /weather"]);
    const on = await server.handle(request("PUT", "/api/workbench/log/debug", { on: true }));
    expect(await on?.json()).toMatchObject({ on: true, by: "demo-admin" });
    expect(log.level).toBe("debug");
    expect((await server.handle(request("PUT", "/api/workbench/log/debug", "x{")))?.status).toBe(
      400,
    );
    const audit = await server.handle(request("GET", "/api/workbench/log/audit"));
    expect(((await audit!.json()) as unknown[]).length).toBe(1);
    expect(await server.handle(request("GET", "/api/workbench/logs"))).toBeNull();
  });

  it("merges the entries of more processes", async () => {
    const a = createLog({ out: () => {}, clock: () => T0 });
    const b = createLog({ out: () => {}, clock: () => T0 + 1000 });
    a.module("system").info("from a");
    b.module("system").info("from b");
    const cluster: LogCluster = {
      many: true,
      serve() {},
      askAll: async <T>(_name: string, args: unknown[]) =>
        [a, b].map((log, i) => ({
          nr: i + 1,
          pid: 100 + i,
          value: {
            pid: 100 + i,
            entries: log.entries(args[0] as object),
            last: log.last,
            kept: log.kept,
            debug: log.debug,
            perModule: log.perModule(),
            accounts: [],
          } as T,
        })),
    };
    const answer = await logAnswer(a, {}, undefined, cluster);
    expect(answer.entries.map((e) => [e.text, e.process])).toEqual([
      ["from b", 2],
      ["from a", 1],
    ]);
    expect(answer.last).toBe("100:1,101:1");
    expect(answer.kept).toBe(2);
    expect(sinceFor("100:4,101:9", 101)).toBe(9);
    expect(sinceFor("7", 1)).toBe(7);
  });
});
