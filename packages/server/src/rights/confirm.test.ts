import { describe, expect, it } from "vitest";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { Confirmations, PreviewRefused, TOOL_STEPS_MAX, ToolRunFailed } from "./confirm.js";
import { Rights } from "./rights.js";

/** Time and steps of a call for the log of requests (#322). Made-up tools and hosts only. */
const system: Actor = { account: null, via: "system", viaId: null };

async function setup() {
  let now = 1_000;
  const clock = () => now;
  const store = memoryStore();
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const rights = new Rights(store, log, clock, {});
  rights.register({ name: "shelf.list", title: { en: "Shelf", de: "Regal" }, kind: "read" });
  rights.register({ name: "shelf.clear", title: { en: "Clear", de: "Leeren" }, kind: "write" });
  const ada = await accounts.create(system, {
    email: "ada@example.org",
    name: "Ada",
    role: "admin",
  });
  const actor: Actor = { account: ada, via: "session", viaId: "s1" };
  return {
    confirmations: new Confirmations(store, log, clock, rights),
    log,
    ada,
    actor,
    tick: (ms: number) => (now += ms),
  };
}

describe("Confirmations keep time and steps (#322)", () => {
  it("logs how long a call took and what the package did for it", async () => {
    const { confirmations, log, ada, actor, tick } = await setup();
    const r = await confirmations.run({
      actor,
      tool: "shelf.list",
      through: null,
      args: {},
      preview: async () => "",
      run: async (trace) => {
        tick(250);
        trace({
          kind: "net",
          method: "GET",
          host: "shelf.home.example",
          status: 200,
          count: 1,
          sent: 100,
          received: 900,
        });
        trace({ kind: "run", ms: 240, ok: true });
        return "3 items";
      },
    });
    expect(r.status).toBe("done");
    const [line] = await log.read(ada, { action: "tool.call" });
    expect(line!.details).toMatchObject({ ms: 250 });
    expect((line!.details as { steps: unknown[] }).steps).toHaveLength(2);
    // A read keeps no answer.
    expect(line!.details).not.toHaveProperty("result");
  });

  it("logs a failure once, with its time and steps, and passes it on", async () => {
    const { confirmations, log, ada, actor, tick } = await setup();
    const failing = confirmations.run({
      actor,
      tool: "shelf.list",
      through: null,
      args: {},
      preview: async () => "",
      run: async (trace) => {
        tick(3000);
        for (let i = 0; i < TOOL_STEPS_MAX + 5; i++)
          trace({ kind: "run", ms: 1, ok: false, error: "time limit" });
        throw new TypeError("boom");
      },
    });
    await expect(failing).rejects.toBeInstanceOf(ToolRunFailed);
    const lines = await log.read(ada, { action: "tool.call" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ result: "failed", details: { ms: 3000, error: "TypeError" } });
    expect((lines[0]!.details as { steps: unknown[] }).steps).toHaveLength(TOOL_STEPS_MAX);
  });
});

describe("a preview that refuses the change", () => {
  it("ends the call with the reason: no token, nobody asked, one line in the log", async () => {
    const { confirmations, log, ada, actor } = await setup();
    let ran = false;
    const r = await confirmations.run<string, string | { text: string; failed?: true }>({
      actor,
      tool: "shelf.clear",
      through: null,
      args: {},
      kind: "write",
      preview: async () => {
        throw new PreviewRefused("The shelf is locked.");
      },
      run: async () => {
        ran = true;
        return "cleared";
      },
    });
    expect(r).toEqual({ status: "done", result: { text: "The shelf is locked.", failed: true } });
    expect(ran).toBe(false);
    const lines = await log.read(ada, { action: "tool.call" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      result: "failed",
      details: { reason: "preview", why: "The shelf is locked." },
    });
  });

  it("passes every other error on", async () => {
    const { confirmations, actor } = await setup();
    const r = confirmations.run({
      actor,
      tool: "shelf.clear",
      through: null,
      args: {},
      kind: "write",
      preview: async () => {
        throw new TypeError("boom");
      },
      run: async () => "cleared",
    });
    await expect(r).rejects.toBeInstanceOf(TypeError);
  });
});
