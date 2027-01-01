import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import type { PushMessage, PushResult, PushSendOptions, WebPush } from "../push/push.js";
import { Confirmations } from "../rights/confirm.js";
import type { Right } from "../rights/grants.js";
import { Rights } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { APPROVAL_MS, Approvals, DENIED_MS, WAITING_MAX } from "./approvals.js";
import { approvalRoutes } from "./routes.js";

/** The app itself asks the person (#561). Made-up shelf data only. */
const system: Actor = { account: null, via: "system", viaId: null };
const title = { en: "Change", de: "Ändern" };

describe("the app asks the person itself (#561)", () => {
  let now: number;
  let store: Store;
  let log: AuditLog;
  let rights: Rights;
  let approvals: Approvals;
  let confirmations: Confirmations;
  let ada: Account;
  let lea: Account;
  let ran: string[];
  let pushed: PushMessage[];
  let pushResult: PushResult;
  let stillWanted: () => Promise<boolean>;
  let assistant: Actor & { account: Account };
  let person: Actor & { account: Account };

  beforeEach(async () => {
    now = 1_000_000;
    const clock = () => now;
    store = memoryStore({ clock });
    log = new AuditLog(store, clock);
    rights = new Rights(store, log, clock, {
      groups: [{ name: "shelf", title: { en: "Shelf", de: "Regal" } }],
    });
    const tool = (name: string, needs: Right[]) =>
      rights.register({ name, title, kind: "write", rights: needs });
    tool("shelf.add", ["C"]);
    tool("shelf.move", ["U"]);
    tool("shelf.clear", ["D"]);
    tool("attic.add", ["C"]);
    const accounts = new Accounts(store, log, clock);
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea" });
    // What the tools say they need counts from the first change of rights on.
    const admin: Actor = { account: ada, via: "session", viaId: "s2", fresh: true };
    await rights.setForPerson(admin, lea.id, "shelf", "confirm");
    pushed = [];
    pushResult = { sent: 1, failed: 0 };
    const push = {
      send: async (_id: string, m: PushMessage, o: PushSendOptions) => {
        pushed.push(m);
        stillWanted = o.stillWanted!;
        return pushResult;
      },
    } as unknown as WebPush;
    approvals = new Approvals({
      store,
      log,
      clock,
      push,
      url: "https://home.example.org/approvals",
      holdMs: 30,
      pollMs: 2,
    });
    confirmations = new Confirmations(store, log, clock, rights, undefined, approvals);
    ran = [];
    assistant = { account: lea, via: "connection", viaId: "g1" };
    person = { account: lea, via: "session", viaId: "s1" };
  });

  const call = (
    tool = "shelf.add",
    args: Record<string, unknown> = { item: "Salt" },
    actor = assistant,
  ) =>
    confirmations.run({
      actor,
      tool,
      through: { scopes: ["mcp:write"], connection: actor.viaId! },
      args,
      app: "Claude",
      token: "bas_cf_made-up",
      kind: "write",
      preview: async () => `Would do ${tool}`,
      run: async () => {
        ran.push(tool);
        return "done";
      },
    });
  const answer = async (allow: boolean, releaseMinutes?: number) => {
    const [first] = await approvals.waiting(person);
    await approvals.answer(person, first!.id, {
      allow,
      ...(releaseMinutes ? { releaseMinutes } : {}),
    });
  };

  it("runs nothing without an answer, whatever the assistant sends, and asks once", async () => {
    for (let i = 0; i < 3; i++) expect((await call()).status).toBe("waiting");
    expect(ran).toEqual([]);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ title: "Claude asks: allow this?", body: "Shelf: Change" });
    const waiting = await approvals.waiting(person);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({
      app: "Claude",
      preview: "Would do shelf.add",
      deletes: false,
      until: now + APPROVAL_MS,
    });
    expect(waiting[0]!.input).toContain("Salt");
    expect(waiting[0]).not.toHaveProperty("viaId");
  });

  it("writes down whether the notification went out, and stops once it was answered", async () => {
    pushResult = { sent: 1, failed: 1, reasons: ["410"] };
    await call();
    await vi.waitFor(async () =>
      expect((await log.read(ada, { action: "approval.notify" }))[0]).toMatchObject({
        actor: lea.id,
        via: "system",
        result: "failed",
        details: { app: "Claude", sent: 1, failed: 1, reasons: ["410"] },
      }),
    );
    expect(await stillWanted()).toBe(true);
    const [waiting] = await approvals.waiting(person);
    await approvals.answer(person, waiting!.id, { allow: false });
    expect(await stillWanted()).toBe(false);
  });

  it("runs a held call as soon as the person allows it, exactly once", async () => {
    const slow = new Approvals({ store, log, clock: () => now, url: "x", holdMs: 5000, pollMs: 2 });
    confirmations = new Confirmations(store, log, () => now, rights, undefined, slow);
    const held = call();
    while (!(await approvals.waiting(person)).length) await new Promise((r) => setTimeout(r, 2));
    await answer(true);
    expect((await held).status).toBe("done");
    expect(ran).toEqual(["shelf.add"]);
    expect(await approvals.waiting(person)).toEqual([]);
    const lines = await log.read(ada, { action: "tool.call" });
    expect(lines.map((l) => l.result)).toEqual(["confirmed", "previewed"]);
    expect((await log.read(ada, { action: "approval.allow" }))[0]).toMatchObject({
      actor: lea.id,
      target: "shelf.add",
    });
    // One yes, one call: the next one asks again.
    confirmations = new Confirmations(store, log, () => now, rights, undefined, approvals);
    expect((await call()).status).toBe("waiting");
    expect(ran).toHaveLength(1);
  });

  it("lets only one of two equal calls run", async () => {
    const slow = new Approvals({ store, log, clock: () => now, url: "x", holdMs: 300, pollMs: 2 });
    confirmations = new Confirmations(store, log, () => now, rights, undefined, slow);
    const both = [call(), call()];
    while (!(await approvals.waiting(person)).length) await new Promise((r) => setTimeout(r, 2));
    await new Promise((r) => setTimeout(r, 20));
    await answer(true);
    expect((await Promise.all(both)).map((r) => r.status).sort()).toEqual(["done", "waiting"]);
    expect(ran).toEqual(["shelf.add"]);
  });

  it("allows the call that comes after the answer, but not another input or connection", async () => {
    await call();
    await answer(true);
    expect((await call("shelf.add", { item: "Rice" })).status).toBe("waiting");
    expect((await call("shelf.add", { item: "Salt" }, { ...assistant, viaId: "g2" })).status).toBe(
      "waiting",
    );
    expect(ran).toEqual([]);
    expect((await call()).status).toBe("done");
  });

  it("refuses after a no, does not ask again at once, and forgets the no after a while", async () => {
    await call();
    await answer(false);
    expect(await call()).toEqual({ status: "denied", reason: "person" });
    expect(pushed).toHaveLength(1);
    now += DENIED_MS + 1;
    expect((await call()).status).toBe("waiting");
    expect(ran).toEqual([]);
  });

  it("ends a request nobody answered", async () => {
    await call();
    const [open] = await approvals.waiting(person);
    now += APPROVAL_MS + 1;
    expect(await approvals.waiting(person)).toEqual([]);
    await expect(approvals.answer(person, open!.id, { allow: true })).rejects.toThrow();
  });

  it("releases one system for one connection for a short time; deleting still asks", async () => {
    await call("shelf.move");
    await call("shelf.clear");
    await call();
    await answer(true, 15);
    // What waited for the same system goes along, deleting does not.
    expect((await approvals.waiting(person)).map((w) => w.tool)).toEqual(["shelf.clear"]);
    for (const item of ["Rice", "Tea"])
      expect((await call("shelf.add", { item })).status).toBe("done");
    expect((await call("shelf.clear")).status).toBe("waiting");
    expect((await call("attic.add")).status).toBe("waiting");
    expect((await call("shelf.add", { item: "Oil" }, { ...assistant, viaId: "g2" })).status).toBe(
      "waiting",
    );
    const [release] = await approvals.releases(person);
    expect(release).toMatchObject({ app: "Claude", scope: "shelf", until: now + 15 * 60_000 });
    await approvals.endRelease(person, release!.id);
    expect((await call("shelf.add", { item: "Flour" })).status).toBe("waiting");
  });

  it("asks for each reading, and no release covers it (#592)", async () => {
    rights.register({ name: "shelf.list", title, kind: "read" });
    const admin: Actor = { account: ada, via: "session", viaId: "s2", fresh: true };
    const column = { kind: "person", id: lea.id } as const;
    await rights.setGrant(admin, { column, row: "shelf", rights: ["R"], grant: "ask" });
    const read = (item: string) =>
      confirmations.run({
        actor: assistant,
        tool: "shelf.list",
        through: { scopes: ["mcp:write"], connection: "g1" },
        args: { item },
        kind: "read",
        preview: async () => "Only reads.",
        run: async () => ran.push("shelf.list"),
      });
    expect((await read("Salt")).status).toBe("waiting");
    expect(ran).toEqual([]);
    expect((await approvals.waiting(person))[0]).toMatchObject({ reads: true, deletes: false });
    await expect(answer(true, 15)).rejects.toThrow();
    // A release of the system is about changes: what waits to read goes on waiting.
    await call();
    const change = (await approvals.waiting(person)).find((w) => w.tool === "shelf.add")!;
    await approvals.answer(person, change.id, { allow: true, releaseMinutes: 15 });
    expect((await approvals.waiting(person)).map((w) => w.tool)).toEqual(["shelf.list"]);
    expect((await read("Rice")).status).toBe("waiting");
    const salt = (await approvals.waiting(person)).find((w) => w.input.includes("Salt"))!;
    await approvals.answer(person, salt.id, { allow: true });
    expect((await read("Salt")).status).toBe("done");
    expect(ran).toEqual(["shelf.list"]);
    expect((await read("Salt")).status).toBe("waiting");
  });

  it("ends a release by itself and offers none for deleting or for other times", async () => {
    await call();
    await expect(answer(true, 600)).rejects.toThrow();
    await answer(true, 15);
    now += 15 * 60_000 + 1;
    expect((await call("shelf.add", { item: "Rice" })).status).toBe("waiting");
    await approvals.endAccount(lea.id);
    await call("shelf.clear");
    await expect(answer(true, 15)).rejects.toThrow();
  });

  it("takes an answer from nobody but the person at the browser", async () => {
    await call();
    const [open] = await approvals.waiting(person);
    const others: Actor[] = [
      assistant,
      { account: lea, via: "api", viaId: "k1" },
      { ...person, signedInBy: { id: ada.id, name: "Ada" } },
      { account: ada, via: "session", viaId: "s2" },
    ];
    for (const other of others)
      await expect(approvals.answer(other, open!.id, { allow: true })).rejects.toThrow();
    expect(await approvals.waiting({ account: ada, via: "session", viaId: "s2" })).toEqual([]);
    expect((await call()).status).toBe("waiting");
  });

  it("does not run when the right was taken away in the meantime", async () => {
    await call();
    await answer(true);
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s2", fresh: true },
      lea.id,
      "shelf.add",
      "none",
    );
    expect(await call()).toEqual({ status: "denied", reason: "rights" });
    expect(ran).toEqual([]);
  });

  it("keeps a limit on open requests", async () => {
    for (let i = 0; i < WAITING_MAX; i++) await call("shelf.add", { i });
    await expect(call("shelf.add", { i: "more" })).rejects.toMatchObject({ code: "blocked" });
  });

  it("keeps the code for the person's own calls, which no assistant makes", async () => {
    const r = await confirmations.run({
      actor: person,
      tool: "shelf.add",
      through: null,
      args: {},
      preview: async () => "p",
      run: async () => "done",
    });
    expect(r.status).toBe("preview");
  });

  it("answers over the routes, only for a session and only to JSON", async () => {
    await call();
    let who: Actor | null = person;
    const routes = approvalRoutes({ approvals, authenticate: async () => who });
    const send = (path: string, method = "GET", body?: unknown) =>
      routes(
        new Request(`https://home.example.org${path}`, {
          method,
          ...(body
            ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } }
            : {}),
        }),
      );
    const list = (await (await send("/api/approvals"))!.json()) as { waiting: { id: string }[] };
    const path = `/api/approvals/${list.waiting[0]!.id}`;
    expect((await send(path, "POST"))!.status).toBe(400);
    expect((await send(path, "POST", { allow: "yes" }))!.status).toBe(400);
    who = assistant;
    expect((await send(path, "POST", { allow: true }))!.status).toBe(401);
    who = person;
    expect((await send(path, "POST", { allow: true }))!.status).toBe(204);
    expect((await send(path, "POST", { allow: true }))!.status).toBe(404);
    expect(await send("/api/other")).toBeUndefined();
    expect((await call()).status).toBe("done");
  });
});
