import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { ServiceAccounts } from "../ports.js";
import { PackageRunner, type RunnablePackage } from "./manager.js";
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

  it("refuses actions of a package without actions", async () => {
    const s = setup();
    await s.runner.load([pkg("garden", echo())]);
    expect((await s.runner.action("garden", "water")).error).toContain("no actions");
  });
});
