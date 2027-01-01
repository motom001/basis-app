import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { Confirmations } from "../rights/confirm.js";
import { Rights } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Store } from "../store/types.js";
import { AuditLog } from "./audit.js";
import {
  MASK,
  maskSecrets,
  memoryRequestDetails,
  type RequestDetailsRepo,
  RequestLog,
} from "./requests.js";

/** What the request log keeps (#338). Made-up tools, hosts and values only. */
const system: Actor = { account: null, via: "system", viaId: null };
const HOUR = 60 * 60 * 1000;

async function setup(store: Store = memoryStore()) {
  let now = 1_000_000;
  const clock = () => now;
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const rights = new Rights(store, log, clock, {});
  rights.register({ name: "shelf.list", title: { en: "Shelf", de: "Regal" }, kind: "read" });
  const ada = await accounts.create(system, {
    email: "ada@example.org",
    name: "Ada",
    role: "admin",
  });
  const actor: Actor = { account: ada, via: "session", viaId: "s1", fresh: true };
  const requests = new RequestLog(store, log, clock);
  const confirmations = new Confirmations(store, log, clock, rights, requests);
  const call = (args: unknown = { shelf: "top" }, answer: unknown = { items: 3 }) =>
    confirmations.run({
      actor,
      tool: "shelf.list",
      through: null,
      args,
      preview: async () => "",
      run: async (trace) => {
        trace({
          kind: "net",
          method: "GET",
          host: "shelf.home.example",
          status: 200,
          count: 1,
          sent: 10,
          received: 90,
          // The runner masked already (#411); the request log masks once more and keeps it only when set to.
          raw: [
            {
              at: "2026-12-18T10:00:00.000Z",
              ms: 12,
              request: {
                method: "GET",
                url: "https://shelf.home.example/api/items?shelf=top&token=leaked",
                headers: { accept: "application/json", authorization: "Bearer leaked" },
              },
              answer: {
                status: 200,
                headers: { "content-type": "application/json" },
                body: {
                  bytes: 2100,
                  text: JSON.stringify({ items: "y".repeat(2000), session: "leaked" }),
                },
              },
            },
          ],
        });
        return answer as string;
      },
    });
  const lines = () => log.read(ada, { action: "tool.call" });
  return {
    store,
    log,
    ada,
    actor,
    requests,
    call,
    lines,
    tick: (ms: number) => (now += ms),
    now: () => now,
  };
}

/** Long, letters and digits: looks like a real key. */
const KEY_LIKE = "demo1".repeat(5);

describe("maskSecrets", () => {
  it("masks values under secret-looking names, deep, and leaves the rest", () => {
    expect(
      maskSecrets({
        host: "nas.home.example",
        password: "made-up",
        nested: [{ apiKey: "x", token: "y", count: 2 }],
        auth: { Authorization: "Bearer z" },
        key: KEY_LIKE,
        keyboard: "stays",
        empty: { secret: "" },
      }),
    ).toEqual({
      host: "nas.home.example",
      password: MASK,
      nested: [{ apiKey: MASK, token: MASK, count: 2 }],
      auth: { Authorization: MASK },
      key: MASK,
      keyboard: "stays",
      empty: { secret: "" },
    });
    expect(maskSecrets("plain")).toBe("plain");
  });

  it("reads key and value as a pair: the key is a field name and decides about the value", () => {
    expect(
      maskSecrets([
        { key: "color", label: "Color", value: "blue" },
        { key: "api_key", label: "Access", value: "made-up" },
        { name: "password", value: "made-up" },
        { key: "f3", label: "Passwort", value: ["made-up"] },
        { key: KEY_LIKE, value: "x" },
        { key: "size", value: { token: "made-up", cm: 3 } },
        { key: "k", label: "no pair" },
      ]),
    ).toEqual([
      { key: "color", label: "Color", value: "blue" },
      { key: "api_key", label: "Access", value: MASK },
      { name: "password", value: MASK },
      { key: "f3", label: "Passwort", value: MASK },
      { key: MASK, value: "x" },
      { key: "size", value: { token: MASK, cm: 3 } },
      { key: "k", label: "no pair" },
    ]);
  });
});

describe("RequestLog (#338)", () => {
  it("hands out details of an earlier version by today's rule, whole or cut", async () => {
    const { requests, store } = await setup();
    const repo = store.requests ?? (requests as unknown as { memory: RequestDetailsRepo }).memory;
    await repo.put(1, 1, {
      input: { name: "password", value: "made-up" },
      answer: { fields: [{ key: MASK, label: "Color", value: "blue" }] },
    });
    await repo.put(2, 1, {
      answer: `{"a":[{"key":"${MASK}","value":"one"},{"name":"size","value":"3"},{"name":"token","value":"tw…`,
      cut: ["answer"],
    });
    const found = await requests.details([1, 2]);
    expect(found.get(1)).toEqual({
      input: { name: "password", value: MASK },
      answer: { fields: [{ key: MASK, label: "Color", value: "blue" }] },
    });
    expect(found.get(2)!.answer).toBe(
      `{"a":[{"key":"${MASK}","value":"one"},{"name":"size","value":"3"},{"name":"token","value":"${MASK}"`,
    );
  });

  it("keeps the steps beside the line by default, not in it", async () => {
    const { call, lines, requests } = await setup();
    await call();
    const [line] = await lines();
    expect(line!.details).not.toHaveProperty("steps");
    const [joined] = await requests.join([line!]);
    expect((joined!.details as { steps: unknown[] }).steps).toHaveLength(1);
    // Raw parts are off by default, the raw requests too (#411): nothing of them is kept.
    expect(joined!.details).not.toHaveProperty("raw");
    expect(JSON.stringify(joined!.details)).not.toContain("/api/items");
    expect(JSON.stringify(await requests.details([line!.seq]))).not.toContain("leaked");
  });

  it("keeps the raw requests to the device when asked, masked once more and cut (#411)", async () => {
    const { call, lines, requests, actor } = await setup();
    await requests.save(actor, { requests: true, entryKB: 1 });
    await call();
    const [joined] = await requests.join(await lines());
    const [step] = (joined!.details as { steps: Array<{ raw: Array<Record<string, any>> }> }).steps;
    const [raw] = step!.raw;
    expect(raw!.request).toEqual({
      method: "GET",
      url: `https://shelf.home.example/api/items?shelf=top&token=${MASK}`,
      headers: { accept: "application/json", authorization: `Bearer ${MASK}` },
    });
    expect(raw!.answer.status).toBe(200);
    expect(raw!.answer.body.bytes).toBe(2100);
    expect(raw!.answer.body.cut).toBe(true);
    expect(raw!.answer.body.text.length).toBeLessThanOrEqual(1025);
    expect(JSON.stringify(joined)).not.toContain("leaked");
    // Without the steps there is nothing to hang them on.
    await requests.save(actor, { steps: false });
    await call();
    const [later] = await requests.join((await lines()).slice(0, 1));
    expect(later!.details).not.toHaveProperty("steps");
  });

  it("keeps raw input and answer when asked, masked and cut", async () => {
    const { call, lines, requests, actor } = await setup();
    await requests.save(actor, { input: true, answer: true, entryKB: 1 });
    await call({ shelf: "top", password: "made-up" }, "x".repeat(3000));
    const [joined] = await requests.join(await lines());
    const raw = (joined!.details as { raw: Record<string, unknown> }).raw;
    expect(raw.input).toEqual({ shelf: "top", password: MASK });
    expect(typeof raw.answer).toBe("string");
    expect((raw.answer as string).length).toBeLessThanOrEqual(1025);
    expect(raw.cut).toEqual(["answer"]);
  });

  it("can leave out reads that went through, never refusals", async () => {
    const { call, lines, requests, actor, ada } = await setup();
    await requests.save(actor, { reads: false });
    await call();
    expect(await lines()).toHaveLength(0);
    // A refusal is always logged.
    await requests.record({
      kind: "read",
      line: {
        actor: ada.id,
        via: "connection",
        viaId: "c1",
        action: "tool.call",
        target: "shelf.list",
        result: "refused",
        details: { reason: "rights" },
      },
    });
    expect((await lines()).map((l) => l.result)).toEqual(["refused"]);
  });

  it("keeps details only for the chosen packages and callers", async () => {
    const { call, lines, requests, actor } = await setup();
    await requests.save(actor, { packages: ["lamp"] });
    await call();
    let [joined] = await requests.join(await lines());
    expect(joined!.details).not.toHaveProperty("steps");
    await requests.save(actor, { packages: ["shelf"], callers: [actor.account!.id] });
    await call();
    [joined] = await requests.join(await lines());
    expect(joined!.details).toHaveProperty("steps");
  });

  it("keeps everything in the debug mode, then falls back by itself", async () => {
    const { call, lines, requests, actor, tick, now } = await setup();
    await requests.save(actor, { reads: false, steps: false, debugUntil: now() + 30 * 60_000 });
    await call();
    const [joined] = await requests.join(await lines());
    expect(joined!.details).toHaveProperty("steps");
    expect((joined!.details as { raw: unknown }).raw).toMatchObject({ input: { shelf: "top" } });
    expect((joined!.details as { steps: Array<{ raw?: unknown[] }> }).steps[0]!.raw).toHaveLength(
      1,
    );
    tick(31 * 60_000);
    await requests.run();
    expect((await requests.settings()).debugUntil).toBeNull();
    await call();
    expect(await lines()).toHaveLength(1);
  });

  it("asks for a fresh sign-in to keep more, not to keep less", async () => {
    const { requests, actor } = await setup();
    const stale = { ...actor, fresh: false };
    await expect(requests.save(stale, { input: true })).rejects.toBeInstanceOf(NotFresh);
    await expect(requests.save(stale, { requests: true })).rejects.toBeInstanceOf(NotFresh);
    await expect(requests.save(stale, { steps: false, keepHours: 1 })).resolves.toMatchObject({
      steps: false,
    });
  });

  it("refuses settings out of range and is logged when changed", async () => {
    const { requests, actor, log, ada } = await setup();
    await expect(requests.save(actor, { keepHours: 0 })).rejects.toThrow();
    await expect(requests.save(actor, { storage: "cloud" as "disk" })).rejects.toThrow();
    await requests.save(actor, { maxMB: 10 });
    const [line] = await log.read(ada, { action: "log.requests" });
    expect(line!.details).toEqual({ maxMB: 10 });
  });

  it("removes details older than the time to keep, and empties on request", async () => {
    const { call, requests, actor, tick } = await setup();
    await requests.save(actor, { keepHours: 1 });
    await call();
    tick(2 * HOUR);
    await call();
    expect(await requests.run()).toBe(1);
    expect((await requests.usage()).count).toBe(1);
    expect(await requests.empty(actor)).toBe(1);
    expect((await requests.usage()).count).toBe(0);
  });
});

describe.each<[string, () => { repo: RequestDetailsRepo; done: () => void }]>([
  ["memory", () => ({ repo: memoryRequestDetails(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "requests-"));
      const store = sqliteStore({ path: join(dir, "t.db") });
      return {
        repo: store.requests!,
        done: () => {
          void store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
])("%s details", (_name, open) => {
  it("trims the oldest beyond the size, keeps the newest", async () => {
    const { repo, done } = open();
    try {
      const body = { answer: "x".repeat(100) };
      for (let seq = 1; seq <= 10; seq++) await repo.put(seq, seq, body);
      const one = (await repo.usage()).bytes / 10;
      expect(await repo.trim(0, one * 3)).toBe(7);
      expect([...(await repo.get([1, 8, 9, 10])).keys()].sort()).toEqual([10, 8, 9].sort());
      expect(await repo.trim(10, one * 3)).toBe(2);
      expect(await repo.clear()).toBe(1);
    } finally {
      done();
    }
  });
});

describe("details of an earlier version", () => {
  it("are written anew without network keys, once, and nothing of them stays in the file", async () => {
    const radio = "0a".repeat(16);
    const dir = mkdtempSync(join(tmpdir(), "requests-"));
    const store = sqliteStore({ path: join(dir, "t.db") });
    const files = () =>
      readdirSync(dir)
        .map((f) => readFileSync(join(dir, f), "latin1"))
        .join("");
    try {
      const { requests, now } = await setup(store);
      const body = { bytes: 90, text: JSON.stringify({ networkKeys: { S0: radio } }) };
      const raw = [{ request: { method: "GET", url: "http://h.example/", headers: {} } }];
      await store.requests!.put(1, now(), {
        steps: [{ kind: "net", raw: [{ ...raw[0], answer: { status: 200, headers: {}, body } }] }],
        answer: { text: `inclusion: no\nnetworkKeys: \n  S0: ${radio}\n` },
      });
      await store.requests!.put(2, now(), { answer: { text: "door: open" } });
      expect(files()).toContain(radio);
      expect(await requests.clean()).toBe(1);
      expect(files()).not.toContain(radio);
      const kept = await store.requests!.get([1, 2]);
      expect(JSON.stringify(kept.get(1))).toContain("inclusion: no");
      expect(kept.get(2)).toEqual({ answer: { text: "door: open" } });
      expect(await requests.clean()).toBe(0);
    } finally {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("storage", () => {
  it("says why details are gone: a restart when they were in memory, or their age", async () => {
    const store = memoryStore();
    const a = await setup(store);
    await a.requests.save(a.actor, { storage: "memory", keepHours: 2 });
    a.tick(1000);
    await a.call();
    const line = (await a.lines())[0]!;
    expect((await a.requests.join([line]))[0]!.details.gone).toBeUndefined();
    a.tick(1000);
    const restarted = new RequestLog(store, a.log, a.now);
    expect((await restarted.join([line]))[0]!.details.gone).toBe("restart");
    a.tick(3 * HOUR);
    await restarted.run();
    expect((await restarted.join([line]))[0]!.details.gone).toBe("age");
    // Nothing was to be kept: nothing is gone.
    await restarted.save(a.actor, { steps: false });
    expect((await restarted.join([line]))[0]!.details.gone).toBeUndefined();
  });

  it("keeps in the line why a call failed, short and masked, whatever else is kept", async () => {
    const { ada, actor, log, requests, store, now } = await setup();
    await requests.save(actor, { steps: false });
    const rights = new Rights(store, log, now, {});
    rights.register({ name: "shelf.list", title: { en: "Shelf", de: "Regal" }, kind: "read" });
    const confirmations = new Confirmations(store, log, now, rights, requests);
    const run = (run: () => Promise<{ text: string; failed?: true }>) =>
      confirmations.run({
        actor,
        tool: "shelf.list",
        through: null,
        args: {},
        preview: async () => "",
        run,
        failed: (r) => r.failed === true,
      });
    const why = async () => (await log.read(ada, { action: "tool.call" }))[0]!.details.why;
    await run(async () => ({ text: "The shelf\nis out of reach.", failed: true }));
    expect(await why()).toBe("The shelf is out of reach.");
    await run(async () => ({ text: `password: made-up-secret ${"x ".repeat(400)}`, failed: true }));
    expect(await why()).not.toContain("made-up-secret");
    expect(String(await why()).length).toBeLessThanOrEqual(301);
    await expect(
      run(async () => {
        throw Object.assign(new Error("tool failed"), { reason: "time limit of 3 s" });
      }),
    ).rejects.toThrow();
    expect(await why()).toBe("time limit of 3 s");
    await run(async () => ({ text: "3 books" }));
    expect(await why()).toBeUndefined();
  });

  it("in memory writes nothing to the disk; switching to memory empties the disk", async () => {
    const dir = mkdtempSync(join(tmpdir(), "requests-"));
    const store = sqliteStore({ path: join(dir, "t.db") });
    try {
      const { call, requests, actor } = await setup(store);
      await call();
      expect((await store.requests!.usage()).count).toBe(1);
      await requests.save(actor, { storage: "memory" });
      expect((await store.requests!.usage()).count).toBe(0);
      await call();
      expect((await store.requests!.usage()).count).toBe(0);
      expect((await requests.usage()).count).toBe(1);
    } finally {
      await store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
