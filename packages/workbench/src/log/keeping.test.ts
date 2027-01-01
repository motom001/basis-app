// @vitest-environment node
import { createSocket } from "node:dgram";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { memoryStore } from "../ports.js";
import { areasOfRoute } from "../server/routes.js";
import { createLogFiles } from "./files.js";
import type { LogEntry } from "./log.js";
import { createLog } from "./logger.js";
import { createLogServer } from "./server.js";
import { isHost, LOG_DEFAULTS, readLogSettings, type LogSettingsAnswer } from "./settings.js";
import { auditToLog, logRequests, pathForLog, startLog } from "./start.js";
import { createSyslogSender, syslogMessage } from "./syslog.js";

const T0 = Date.parse("2026-12-12T10:00:00Z");
const HOUR = 3_600_000;
const DISK = { ...LOG_DEFAULTS, storage: "disk" } as const;
const until = async (done: () => boolean) => {
  for (let i = 0; i < 100 && !done(); i += 1) await new Promise((r) => setTimeout(r, 20));
  expect(done()).toBe(true);
};

describe("the log on the disk", () => {
  let base = "";
  let folder = "";
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "log-test-"));
    folder = join(base, "log");
  });
  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it("writes nothing until it is chosen, then goes on after a restart", async () => {
    const one = createLog({ out: () => {}, folder });
    one.module("system").info("before");
    expect(existsSync(folder)).toBe(false);
    one.configure(DISK);
    one.module("system").info("a", { password: "x" });
    await one.close();
    const files = readdirSync(folder);
    expect(files).toEqual(["log-1-000000000001.jsonl"]);
    expect(readFileSync(join(folder, files[0]!), "utf8")).not.toContain('"x"');

    const two = createLog({ out: () => {}, folder });
    two.module("system").info("early");
    two.configure(DISK);
    two.module("system").warn("b");
    expect(two.entries().map((e) => [e.nr, e.text])).toEqual([
      [4, "b"],
      [3, "early"],
      [2, "a"],
      [1, "before"],
    ]);
    expect(two.kept).toBe(4);
    two.configure(LOG_DEFAULTS);
    expect(readdirSync(folder)).toEqual([]);
    expect(two.entries()).toHaveLength(4);
  });

  it("finds entries that are no longer in memory, and older ones by time", async () => {
    let now = T0;
    const log = createLog({ out: () => {}, folder, maxEntries: 2, clock: () => now });
    log.configure({ ...DISK, keepHours: 24 * 7 });
    for (const text of ["a", "b", "c", "d"]) {
      log.module("system").info(text);
      now += 1000;
    }
    expect(log.entries().map((e) => e.text)).toEqual(["d", "c"]);
    expect((await log.find()).map((e) => e.text)).toEqual(["d", "c", "b", "a"]);
    expect((await log.find({ max: 3 })).map((e) => e.text)).toEqual(["d", "c", "b"]);
    expect((await log.find({ search: "a" })).map((e) => e.text)).toEqual(["a"]);
    const second = new Date(T0 + 1000).toISOString();
    expect((await log.find({ until: second })).map((e) => e.text)).toEqual(["b", "a"]);
    expect(await log.find({ since: 3 })).toHaveLength(1);
    expect(log.kept).toBe(4);
  });

  it("removes what is too old and what is too much", () => {
    let now = Date.now();
    const entry = (nr: number): LogEntry => ({
      nr,
      at: new Date(now).toISOString(),
      level: "warn",
      module: "system",
      text: "x".repeat(200),
    });
    const files = createLogFiles({ folder, clock: () => now, fileBytes: 500 });
    files.open({ keepMs: 24 * HOUR, maxBytes: 1500 }, 10);
    for (let nr = 1; nr <= 20; nr += 1) files.write(entry(nr));
    expect(files.bytes).toBeLessThanOrEqual(1500);
    expect(files.count).toBeLessThan(20);
    now += 25 * HOUR;
    files.write(entry(21));
    expect(files.count).toBe(1);
  });

  it("reads around a line that was cut off", () => {
    const log = createLog({ out: () => {}, folder });
    log.configure(DISK);
    log.module("system").warn("whole");
    const [file] = readdirSync(folder);
    writeFileSync(join(folder, file!), '{"nr":2,"at":"2026', { flag: "a" });
    const next = createLog({ out: () => {}, folder });
    next.configure(DISK);
    next.module("system").warn("after");
    expect(next.entries().map((e) => e.text)).toEqual(["after", "whole"]);
  });

  it("runs on in memory when the disk does not work, says so once, and tries again", () => {
    let now = T0;
    writeFileSync(folder, "a file where the folder should be");
    const log = createLog({ out: () => {}, folder, clock: () => now });
    log.configure(DISK);
    log.module("system").warn("one");
    log.module("system").warn("two");
    expect(log.disk?.trouble?.problem).toBe("other");
    expect(log.entries().filter((e) => e.text.includes("cannot be written"))).toHaveLength(1);
    rmSync(folder);
    now += 61_000;
    log.module("system").warn("three");
    expect(log.disk?.trouble).toBeNull();
    expect(readFileSync(join(folder, readdirSync(folder)[0]!), "utf8")).toContain('"one"');
  });
});

describe("the log server", () => {
  const entry: LogEntry = {
    nr: 1,
    at: "2026-12-12T10:00:00.000Z",
    level: "error",
    module: "packages",
    text: "No answer\n<0>1 fake",
    account: "demo-anna",
    details: { ms: 12 },
  };

  it("writes an entry as one line of RFC 5424", () => {
    expect(syslogMessage(entry, { app: "Demo Häuschen", host: "demo", pid: 7 })).toBe(
      "<131>1 2026-12-12T10:00:00.000Z demo Demo_H_uschen 7 packages - No answer | <0>1 fake account=demo-anna ms=12",
    );
  });

  it("sends over UDP", async () => {
    const got: string[] = [];
    const server = createSocket("udp4");
    server.on("message", (m) => got.push(m.toString()));
    await new Promise<void>((r) => server.bind(0, "127.0.0.1", r));
    const log = createLog({ out: () => {}, app: "demo" });
    const target = {
      on: true,
      host: "127.0.0.1",
      port: server.address().port,
      way: "udp",
    } as const;
    log.configure({ ...LOG_DEFAULTS, server: target });
    log.module("system").info("ä".repeat(900));
    await until(() => got.length === 1);
    expect(Buffer.byteLength(got[0]!)).toBeLessThanOrEqual(1200);
    expect(got[0]).not.toContain("\ufffd");
    await log.sender.test(target, entry);
    await until(() => got.length === 2);
    await log.close();
    server.close();
  });

  it("sends over TCP with the length in front, and again after the server was away", async () => {
    let text = "";
    let peers: Socket[] = [];
    const listen = (port: number) =>
      new Promise<ReturnType<typeof createServer>>((resolve) => {
        const s = createServer((c) => {
          peers.push(c);
          c.on("data", (d) => (text += d.toString()));
          c.on("error", () => {});
        });
        s.listen(port, "127.0.0.1", () => resolve(s));
      });
    let server = await listen(0);
    const { port } = server.address() as AddressInfo;
    const target = { on: true, host: "127.0.0.1", port, way: "tcp" } as const;
    const log = createLog({ out: () => {}, app: "demo" });
    log.configure({ ...LOG_DEFAULTS, server: target });
    log.module("system").info("first");
    await until(() => text.includes("first"));
    expect(Number(/^(\d+) </u.exec(text)![1])).toBe(text.length - text.indexOf(" ") - 1);

    for (const p of peers) p.destroy();
    peers = [];
    await new Promise((r) => server.close(r));
    await new Promise((r) => setTimeout(r, 50));
    log.module("system").info("while away");
    await until(() => log.sender.trouble?.problem === "refused");
    await expect(log.sender.test(target, entry)).rejects.toMatchObject({ code: "ECONNREFUSED" });
    server = await listen(port);
    await until(() => text.includes("while away") && text.includes("reached again"));
    expect(log.sender.trouble).toBeNull();
    expect(text.match(/out of reach/gu)).toHaveLength(1);
    await log.close();
    await new Promise((r) => server.close(r));
  });

  it("gives up the oldest entries when too many wait", () => {
    const sender = createSyslogSender({ host: "demo" });
    sender.target({ on: true, host: "log.invalid", port: 514, way: "tcp" });
    for (let i = 0; i < 1010; i += 1) sender.send(entry);
    expect(sender.unsent).toBe(10);
    sender.target(null);
  });
});

describe("the settings of the log", () => {
  it("accepts names and addresses only", () => {
    for (const host of ["nas", "log.home.example", "192.0.2.1", "2001:db8::1", "::1"])
      expect(isHost(host), host).toBe(true);
    for (const host of ["", "http://nas", "nas:514", "a b", "nas/x", "-nas", "a..b"])
      expect(isHost(host), host).toBe(false);
    expect(readLogSettings({ level: "debug", keepHours: 0, maxMB: 1e9, server: {} }).wrong).toEqual(
      ["level", "keepHours", "maxMB", "server"],
    );
  });

  const ask = (method: string, path = "", body?: unknown) =>
    new Request(`http://demo.invalid/api/workbench/log/settings${path}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  it("keeps them over a restart, for an area of their own", async () => {
    const store = memoryStore();
    const log = createLog({ out: () => {}, level: "warn" });
    const server = createLogServer({ log, store, logLevel: "warn" });
    expect(areasOfRoute(server.rules, "PUT", "/api/workbench/log/settings")).toEqual(["logging"]);
    expect(areasOfRoute(server.rules, "POST", "/api/workbench/log/settings/test")).toEqual([
      "logging",
    ]);
    const read = async (r: Promise<Response | null>) => (await r)?.json() as Promise<unknown>;
    expect(await read(server.handle(ask("GET")))).toMatchObject({
      settings: { level: "warn", keepHours: 24 },
      disk: false,
    });
    expect((await server.handle(ask("PUT", "", { storage: "disk" })))?.status).toBe(422);
    expect((await server.handle(ask("PUT", "", { keepHours: -1 })))?.status).toBe(422);
    const saved = (await read(
      server.handle(ask("PUT", "", { level: "info", keepHours: 168 })),
    )) as LogSettingsAnswer;
    expect(saved.settings).toMatchObject({ level: "info", keepHours: 168 });
    expect(log.level).toBe("info");

    const next = createLog({ out: () => {}, level: "warn" });
    const running = await startLog({ log: next, store, logLevel: "warn", version: "0.1.0" });
    expect(next.level).toBe("info");
    expect(next.settings.keepHours).toBe(168);
    expect(next.entries()[0]).toMatchObject({ text: "Started", details: { version: "0.1.0" } });
    await running.stop();
    expect(next.entries()[0]?.text).toBe("Stopped");
  });

  it("says why a test line did not arrive", async () => {
    const server = createLogServer({ log: createLog({ out: () => {} }) });
    const closed = createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const { port } = closed.address() as AddressInfo;
    await new Promise((r) => closed.close(r));
    const answer = await server.handle(
      ask("POST", "/test", { server: { on: true, host: "127.0.0.1", port, way: "tcp" } }),
    );
    expect(await answer?.json()).toEqual({
      sent: false,
      trouble: { problem: "refused", code: "ECONNREFUSED" },
    });
    expect((await server.handle(ask("POST", "/test", {})))?.status).toBe(422);
  });
});

describe("what the log tells by itself", () => {
  it("writes every request with who asked, without secrets", async () => {
    const log = createLog({ out: () => {}, level: "trace" });
    const handler = logRequests(
      log,
      async (request) => {
        const { pathname } = new URL(request.url);
        if (pathname === "/broken") throw new Error("broken");
        if (pathname === "/file.js") return null;
        log.module("system").info("inside");
        return new Response(null, { status: pathname === "/down" ? 503 : 200 });
      },
      { account: async () => "demo-anna" },
    );
    const go = (path: string, method = "GET") =>
      handler(new Request(`http://demo.invalid${path}`, { method }));
    await go("/api/rooms?token=secret");
    await go("/api/rooms", "POST");
    await go("/api/workbench/log?since=3");
    await go("/down");
    await go("/file.js");
    await expect(go("/broken")).rejects.toThrow("broken");
    const all = log.entries().reverse();
    expect(all.filter((e) => e.module === "http").map((e) => [e.level, e.text])).toEqual([
      ["debug", "GET /api/rooms"],
      ["info", "POST /api/rooms"],
      ["trace", "GET /api/workbench/log"],
      ["warn", "GET /down"],
      ["error", "GET /broken failed"],
    ]);
    expect(all[0]).toMatchObject({
      text: "inside",
      account: "demo-anna",
      request: all[1]!.request,
    });
    expect(JSON.stringify(all)).not.toContain("secret");
  });

  it("hides tokens in paths and keeps ids", () => {
    expect(pathForLog("/password/Zk3_9dLqP0aVbN7xTt1RrYw2")).toBe("/password/…");
    const id = "/api/notes/0b8f5a52-6f0e-4f0e-9d8b-0c2f3c1d4e5f";
    expect(pathForLog(id)).toBe(id);
  });

  it("repeats the audit log without its details", () => {
    const log = createLog({ out: () => {} });
    const tell = auditToLog(log);
    const event = { actor: "demo-anna", action: "signin.password", target: null, via: "session" };
    tell({ ...event, result: "ok" });
    tell({ ...event, result: "refused", details: { email: "x@example.org" } } as never);
    expect(log.entries()).toMatchObject([
      { level: "warn", module: "accounts", details: { result: "refused" } },
      { level: "info", module: "accounts", account: "demo-anna", text: "signin.password" },
    ]);
    expect(JSON.stringify(log.entries())).not.toContain("example.org");
  });
});
