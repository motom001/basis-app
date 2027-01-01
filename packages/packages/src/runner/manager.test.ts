import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { ServiceAccounts } from "../ports.js";
import { LocalEngine } from "./engine.js";
import {
  historyKey,
  PackageRunner,
  switchedOffKey,
  type RunnablePackage,
  type CallStep,
} from "./manager.js";
import type { CallResult } from "./run.js";
import { buildModule, I, memoryImport, op } from "./wasm-builder.js";

const app = {
  events: { "door.opened": "Door opened", "alarm.armed": "Alarm armed" },
  rights: { "devices.read": "Read devices" },
};

const echo = () =>
  buildModule({
    imports: [memoryImport(), { module: "basis", name: "result", kind: "func", type: I(2) }],
    funcs: [
      { type: I(1), body: op.i32(1024), export: "buffer" },
      {
        type: I(2),
        body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
        export: "event",
      },
    ],
  });
const loop = () =>
  buildModule({
    imports: [memoryImport()],
    funcs: [
      { type: I(1), body: op.i32(1024), export: "buffer" },
      { type: I(2), body: [...op.loopForever, ...op.i32(0)], export: "event" },
    ],
  });

const pkg = (id: string, module: Uint8Array, events = ["door.opened"]): RunnablePackage => ({
  id,
  name: id,
  version: "1.0.0",
  module,
  code: {
    module: "code/main.wasm",
    events,
    actions: false,
    rights: ["devices.read"],
    network: [],
    addresses: [],
  },
});

function setup(paused = new Set<string>()) {
  const ensured: Array<{ id: string; rights: readonly string[] }> = [];
  const removed: string[] = [];
  const accounts: ServiceAccounts = {
    ensure: async (p, rights) => {
      ensured.push({ id: p.id, rights });
      return { id: `svc-${p.id}` };
    },
    remove: async (id) => {
      removed.push(id);
    },
    paused: async (id) => paused.has(id),
    call: async () => ({ status: 200, body: new Uint8Array() }),
  };
  const logger = memoryLogger();
  const runner = new PackageRunner({
    app,
    accounts,
    store: memoryStore(),
    logger,
    limits: { seconds: 1 },
    parallel: 2,
  });
  return { runner, ensured, removed, logger };
}

describe("package runner", () => {
  it("creates a service account with the confirmed rights when loading", async () => {
    const s = setup();
    const states = await s.runner.load([pkg("garden", echo())]);
    expect(states[0]).toMatchObject({
      id: "garden",
      loaded: true,
      error: null,
      account: { id: "svc-garden" },
    });
    expect(s.ensured).toEqual([{ id: "garden", rights: ["devices.read"] }]);
  });

  it("delivers an event only to packages that asked for it", async () => {
    const s = setup();
    await s.runner.load([pkg("garden", echo()), pkg("alarm", echo(), ["alarm.armed"])]);
    const r = await s.runner.event("door.opened", { room: "hall" });
    expect(r.map((x) => [x.package, x.result])).toEqual([
      ["garden", '{"room":"hall","event":"door.opened"}'],
    ]);
    expect(await s.runner.event("made.up")).toEqual([]);
  });

  it("sends no event to a disabled connection and answers a call with the reason (#653)", async () => {
    const s = setup();
    await s.runner.load([{ ...pkg("garden", echo()), disabled: true }]);
    expect(await s.runner.event("door.opened")).toEqual([]);
    const r = await s.runner.call("garden", { kind: "event", json: '{"event":"door.opened"}' });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("is disabled") });
    await s.runner.load([pkg("garden", echo())]);
    expect(await s.runner.event("door.opened")).toHaveLength(1);
  });

  it("keeps going when one package fails", async () => {
    const s = setup();
    await s.runner.load([pkg("slow", loop()), pkg("garden", echo())]);
    const r = await s.runner.event("door.opened");
    expect(r.find((x) => x.package === "slow")?.ok).toBe(false);
    expect(r.find((x) => x.package === "garden")?.ok).toBe(true);
    const slow = s.runner.states().find((x) => x.id === "slow")!;
    expect(slow.failures).toBe(1);
    expect(slow.history.at(-1)?.text).toContain("time limit");
  });

  it("keeps a broken module with its error and never runs it", async () => {
    const s = setup();
    const states = await s.runner.load([pkg("broken", new Uint8Array([0, 97, 115, 109, 9]))]);
    expect(states[0]).toMatchObject({ loaded: false });
    expect(states[0]?.error).toContain("module.notWasm");
    expect(s.ensured).toEqual([]);
    expect((await s.runner.call("broken", { kind: "event", json: "{}" })).ok).toBe(false);
  });

  it("does not run a paused package", async () => {
    const s = setup(new Set(["garden"]));
    await s.runner.load([pkg("garden", echo())]);
    const r = await s.runner.event("door.opened");
    expect(r[0]?.error).toContain("paused");
  });

  it("unloads removed packages with their service account", async () => {
    const s = setup();
    await s.runner.load([pkg("garden", echo())]);
    await s.runner.unload("garden");
    expect(s.removed).toEqual(["garden"]);
    expect(s.runner.states()).toEqual([]);
  });

  it("runs the old code until an update has its rights, and to the end of its call", async () => {
    let during: Promise<CallResult> | null = null;
    const input = { kind: "event" as const, json: "{}" };
    const engine = new LocalEngine();
    const unloaded: string[] = [];
    engine.unload = (id) => {
      unloaded.push(id);
      LocalEngine.prototype.unload.call(engine, id);
    };
    const runner: PackageRunner = new PackageRunner({
      app,
      accounts: {
        ensure: async (p) => {
          if (runner.states().length) during = runner.call("garden", input);
          return { id: `svc-${p.id}` };
        },
        remove: async () => {},
        paused: async () => false,
        call: async () => ({ status: 200, body: new Uint8Array() }),
      },
      store: memoryStore(),
      logger: memoryLogger(),
      limits: { seconds: 1 },
      engine,
    });
    await runner.load([pkg("garden", echo())]);
    await runner.load([{ ...pkg("garden", loop()), version: "1.1.0" }]);
    expect(await during).toMatchObject({ ok: true });
    expect(unloaded).toEqual(["garden@1.0.0#1"]);
    expect((await runner.call("garden", input)).error).toContain("time limit");
  });

  it("refuses actions of a package without actions", async () => {
    const s = setup();
    await s.runner.load([pkg("garden", echo())]);
    expect((await s.runner.action("garden", "water")).error).toContain("no actions");
  });
});

describe("package history and usage (#177)", () => {
  it("keeps duration, memory, limit and item per call, counts usage and survives a restart", async () => {
    const store = memoryStore();
    const accounts: ServiceAccounts = {
      ensure: async (p) => ({ id: `svc-${p.id}` }),
      remove: async () => {},
      paused: async () => false,
      call: async () => ({ status: 200, body: new Uint8Array() }),
    };
    const make = () =>
      new PackageRunner({ app, accounts, store, logger: memoryLogger(), limits: { seconds: 1 } });
    const runner = make();
    await runner.load([pkg("garden", echo()), pkg("slow", loop())]);
    await runner.event("door.opened", { item: "folder-17" });
    const garden = runner
      .states()
      .find((x) => x.id === "garden")!
      .history.at(-1)!;
    expect(garden).toMatchObject({
      kind: "call",
      call: "event",
      name: "door.opened",
      ok: true,
      item: "folder-17",
    });
    expect(typeof garden.ms).toBe("number");
    const slow = runner.usage("slow", 7)!;
    expect(slow).toMatchObject({ calls: 1, failures: 1, limitTime: 1, limitMemory: 0 });
    expect(slow.limits).toMatchObject({ memoryMB: 256, seconds: 1, parallel: 2 });
    expect(runner.usage("garden", 7)?.events).toEqual({ delivered: 1, open: 0 });
    await runner.flush();

    const again = make();
    await again.load([pkg("garden", echo())]);
    expect(again.states()[0]?.history.at(-1)?.item).toBe("folder-17");
    await again.unload("garden");
    expect(await store.get(historyKey("garden"))).toEqual([]);
  });

  it("drops lines older than the days to keep", async () => {
    const store = memoryStore();
    await store.set(historyKey("garden"), [
      { at: "2026-10-01T08:00:00.000Z", kind: "log", text: "old" },
      { at: "2026-12-10T08:00:00.000Z", kind: "log", text: "new" },
    ]);
    const runner = new PackageRunner({
      app,
      accounts: {
        ensure: async (p) => ({ id: p.id }),
        remove: async () => {},
        paused: async () => false,
        call: async () => ({ status: 200, body: new Uint8Array() }),
      },
      store,
      logger: memoryLogger(),
      now: () => "2026-12-12T08:00:00.000Z",
    });
    await runner.load([pkg("garden", echo())]);
    expect(runner.states()[0]?.history.map((h) => h.text)).toEqual(["new"]);
  });
});

describe("test on a sample file (#178)", () => {
  it("runs the event of code.test read-only, keeps one line and counts no call", async () => {
    const s = setup();
    const p = pkg("garden", echo());
    p.code.test = { event: "door.opened", fileTypes: ["application/pdf", "image/*"] };
    await s.runner.load([p, pkg("plain", echo())]);
    const r = await s.runner.tryOut(
      "garden",
      { name: "scan 1.pdf", type: "application/pdf", bytes: new Uint8Array([1, 2]) },
      { threshold: 3 },
    );
    expect(r.ok).toBe(true);
    expect(r.notes).toEqual([]);
    const state = s.runner.states().find((x) => x.id === "garden")!;
    expect(state.calls).toBe(0);
    expect(state.history.at(-1)).toMatchObject({ kind: "test", ok: true, call: "event" });
    expect(s.runner.usage("garden")?.calls).toBe(0);
    expect(
      (
        await s.runner.tryOut("garden", {
          name: "a.txt",
          type: "text/plain",
          bytes: new Uint8Array(),
        })
      ).error,
    ).toContain("does not fit");
    expect(
      (
        await s.runner.tryOut("plain", {
          name: "a.pdf",
          type: "application/pdf",
          bytes: new Uint8Array(),
        })
      ).error,
    ).toContain("no test");
  });
});

describe("connections that are refused again and again (#325)", () => {
  // event(p, l): net(p, l); return 0. The event's JSON is the request.
  const caller = () =>
    buildModule({
      imports: [memoryImport(), { module: "basis", name: "net", kind: "func", type: I(2) }],
      funcs: [
        { type: I(1), body: op.i32(1024), export: "buffer" },
        {
          type: I(2),
          body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
          export: "event",
        },
      ],
    });

  it("masks the secret settings of the connection in the raw requests of a traced call (#411)", async () => {
    const runner = new PackageRunner({
      app,
      accounts: {
        ensure: async (p) => ({ id: `svc-${p.id}` }),
        remove: async () => {},
        paused: async () => false,
        call: async () => ({ status: 200, body: new Uint8Array() }),
      },
      store: memoryStore(),
      logger: memoryLogger(),
      limits: { seconds: 2 },
      fetch: async () =>
        new Response('{"echo":"made-up-secret-42"}', {
          headers: { "Content-Type": "application/json" },
        }),
    });
    runner.useSettings(async () => ({ password: "made-up-secret-42", user: "anna" }));
    const p = pkg("nas", caller());
    await runner.load([
      {
        ...p,
        code: {
          ...p.code,
          network: ["https://nas.example.org/"],
          settings: [
            { key: "user", name: "User", type: "text" },
            { key: "password", name: "Password", type: "secret" },
          ],
        },
      },
    ]);
    const json = JSON.stringify({
      url: "https://nas.example.org/api?user=anna&pw=made-up-secret-42",
      headers: { "X-Login": "anna:made-up-secret-42" },
    });
    const steps: CallStep[] = [];
    await runner.call("nas", { kind: "event", json, trace: (s) => steps.push(s) });
    const net = steps[0] as Extract<CallStep, { kind: "net" }>;
    expect(net.raw).toHaveLength(1);
    expect(JSON.stringify(steps)).not.toContain("made-up-secret-42");
    expect(net.raw![0]!.request.url).toBe("https://nas.example.org/api?user=anna&pw=•••");
    expect(net.raw![0]!.request.headers["x-login"]).toBe("anna:•••");
    // Without a trace nothing is taken raw.
    const untraced = await runner.call("nas", { kind: "event", json });
    expect(untraced.ok).toBe(true);
  });

  it("logs each refusal and switches the connection off after the limit, until it is switched on", async () => {
    const store = memoryStore();
    const logger = memoryLogger();
    let status = 401;
    let fetched = 0;
    const runner = new PackageRunner({
      app,
      accounts: {
        ensure: async (p) => ({ id: `svc-${p.id}` }),
        remove: async () => {},
        paused: async () => false,
        call: async () => ({ status: 200, body: new Uint8Array() }),
      },
      store,
      logger,
      limits: { seconds: 2 },
      refusals: { limit: 3, minutes: 60 },
      fetch: async () => {
        fetched++;
        return new Response("no", { status });
      },
    });
    const p = pkg("nas", caller());
    await runner.load([{ ...p, code: { ...p.code, network: ["https://nas.example.org/"] } }]);
    const json = JSON.stringify({ url: "https://nas.example.org/api", method: "GET" });
    for (let i = 0; i < 2; i++) await runner.call("nas", { kind: "event", json });
    expect(runner.switchedOff("nas")).toEqual([]);
    expect(logger.lines.filter((l) => l.message === "Connection refused")).toHaveLength(2);
    await runner.call("nas", { kind: "event", json });
    expect(runner.switchedOff("nas")).toMatchObject([
      { count: 3, host: "nas.example.org", status: 401 },
    ]);
    expect(logger.lines.some((l) => l.message === "Connection switched off")).toBe(true);
    // Off: no call reaches the device any more, and it stays off after a restart.
    const before = fetched;
    const r = await runner.call("nas", { kind: "event", json });
    expect(r.error).toContain("switched off");
    expect(fetched).toBe(before);
    expect(await store.get(switchedOffKey("nas"))).toHaveLength(1);
    // Switched on again: calls go through; an answer that is not a refusal counts nothing.
    status = 200;
    await runner.switchOn("nas");
    expect(runner.switchedOff("nas")).toEqual([]);
    expect((await runner.call("nas", { kind: "event", json })).ok).toBe(true);
    expect(fetched).toBe(before + 1);
    // The steps of a call for the log of requests (#322): the line names the host, never the path; the raw
    // requests beside it (#411) are for the request log to keep only when it is set to.
    const steps: CallStep[] = [];
    await runner.call("nas", { kind: "event", json, trace: (s) => steps.push(s) });
    expect(steps).toMatchObject([
      { kind: "net", method: "GET", host: "nas.example.org", status: 200, count: 1 },
      { kind: "run", ok: true },
    ]);
    const { raw, ...line } = steps[0] as Extract<CallStep, { kind: "net" }>;
    expect(JSON.stringify(line)).not.toContain("/api");
    expect(raw).toMatchObject([
      { request: { method: "GET", url: "https://nas.example.org/api" }, answer: { status: 200 } },
    ]);
  });

  it("does not count a challenge the call then answers, as HTTP digest does", async () => {
    // event(p, l): net(p, l) twice, as a package that signs in after the 401 of a digest challenge.
    const twice = buildModule({
      imports: [memoryImport(), { module: "basis", name: "net", kind: "func", type: I(2) }],
      funcs: [
        { type: I(1), body: op.i32(1024), export: "buffer" },
        {
          type: I(2),
          body: [
            ...op.get(0),
            ...op.get(1),
            ...op.call(0),
            ...op.drop,
            ...op.get(0),
            ...op.get(1),
            ...op.call(0),
            ...op.drop,
            ...op.i32(0),
          ],
          export: "event",
        },
      ],
    });
    const logger = memoryLogger();
    let fetched = 0;
    const runner = new PackageRunner({
      app,
      accounts: {
        ensure: async (p) => ({ id: `svc-${p.id}` }),
        remove: async () => {},
        paused: async () => false,
        call: async () => ({ status: 200, body: new Uint8Array() }),
      },
      store: memoryStore(),
      logger,
      limits: { seconds: 2 },
      refusals: { limit: 2, minutes: 60 },
      fetch: async () => new Response("", { status: fetched++ % 2 === 0 ? 401 : 200 }),
    });
    const p = pkg("box", twice);
    await runner.load([{ ...p, code: { ...p.code, network: ["https://box.example.org/"] } }]);
    const json = JSON.stringify({ url: "https://box.example.org/upnp", method: "POST" });
    for (let i = 0; i < 3; i++) await runner.call("box", { kind: "event", json });
    expect(fetched).toBe(6);
    expect(runner.switchedOff("box")).toEqual([]);
    expect(logger.lines.filter((l) => l.message === "Connection refused")).toHaveLength(0);
  });
});

describe("choosing the entries of a setting from a list (#805)", () => {
  // action(p, l): result(p, l); return 0. The answer is the call itself.
  const answering = () =>
    buildModule({
      imports: [memoryImport(), { module: "basis", name: "result", kind: "func", type: I(2) }],
      funcs: [
        { type: I(1), body: op.i32(1024), export: "buffer" },
        { type: I(2), body: op.i32(0), export: "event" },
        {
          type: I(2),
          body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
          export: "action",
        },
      ],
    });
  const forge = (): RunnablePackage => {
    const p = pkg("forge", answering());
    p.code.settings = [
      { key: "token", name: "Token", type: "secret", required: true },
      { key: "days", name: "Days", type: "number", max: 7 },
      { key: "repos", name: "Repositories", type: "multiline", required: true, lookup: true },
    ];
    return p;
  };

  it("asks with the values of the form, counts no call and refuses other settings", async () => {
    const s = setup();
    await s.runner.load([forge()]);
    let sent = "";
    const call = s.runner.call.bind(s.runner);
    s.runner.call = (id, input) => {
      sent = input.json;
      return call(id, input);
    };
    // The module answers without entries: the form gets a reason instead of an empty list.
    const r = await s.runner.lookUp("forge", "repos", { token: "abc", days: 9, made: "up" });
    expect(r).toEqual({ ok: false, error: "the package gave no list", entries: [] });
    expect(JSON.parse(sent)).toEqual({
      action: "lookup",
      setting: "repos",
      settings: { token: "abc" },
    });
    await s.runner.lookUp("forge", "repos", { token: "" });
    expect(JSON.parse(sent)).toMatchObject({ settings: {} });
    const state = s.runner.states()[0]!;
    expect(state.calls).toBe(0);
    expect(state.history.at(-1)).toMatchObject({ kind: "test", ok: true });
    expect((await s.runner.lookUp("forge", "token")).error).toContain("no list for token");
    expect((await s.runner.lookUp("made_up", "repos")).ok).toBe(false);
  });

  it("does not ask through a disabled connection", async () => {
    const s = setup();
    await s.runner.load([{ ...forge(), disabled: true }]);
    expect((await s.runner.lookUp("forge", "repos")).error).toContain("disabled");
  });
});
