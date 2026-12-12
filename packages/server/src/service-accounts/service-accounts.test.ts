import { Accounts, type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { Rights } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { ServiceAccounts, isServiceActor, serviceAccountsSummary } from "./service-accounts.js";

const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account, fresh = true): Actor => ({
  account,
  via: "session",
  viaId: "s1",
  fresh,
});
const code = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof Refused ? e.code : String(e)),
  );

describe("service accounts", () => {
  let now: number;
  let store: Store;
  let log: AuditLog;
  let people: Accounts;
  let service: ServiceAccounts;
  let ada: Account;
  let bo: Account;
  let stopped: string[];
  let resumed: string[];

  beforeEach(async () => {
    now = 1000;
    store = memoryStore();
    log = new AuditLog(store, () => now);
    people = new Accounts(store, log, () => now);
    stopped = [];
    resumed = [];
    service = new ServiceAccounts({
      store,
      log,
      clock: () => now,
      onPause: (id) => void stopped.push(id),
      onResume: (id) => void resumed.push(id),
      farReaching: (rights) => rights.includes("everything.write"),
    });
    ada = await people.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await people.create(as(ada), { email: "bo@example.org", name: "Bo Demo" });
  });

  it("creates one per package with exactly the confirmed rights, and updates them", async () => {
    const a = await service.createForPackage(
      "org.example.notes",
      ["notes.write", "notes.read", "notes.read"],
      { name: "Notes", by: as(ada) },
    );
    expect(a).toMatchObject({
      id: "package:org.example.notes",
      owner: "package",
      ownerId: "org.example.notes",
      name: "Notes",
      rights: ["notes.read", "notes.write"],
      paused: false,
      lastActiveAt: null,
    });
    // The same again changes nothing and logs nothing.
    await service.createForPackage("org.example.notes", ["notes.read", "notes.write"], {
      name: "Notes",
    });
    const updated = await service.createForPackage(
      "org.example.notes",
      ["notes.read", "tags.read"],
      {
        name: "Notes",
      },
    );
    expect(updated.rights).toEqual(["notes.read", "tags.read"]);
    const entries = await log.read(ada, { action: "service-account." });
    expect(entries.map((e) => [e.action, e.actor, e.target, e.details])).toEqual([
      [
        "service-account.rights",
        null,
        a.id,
        {
          owner: "package",
          package: "org.example.notes",
          added: ["tags.read"],
          removed: ["notes.write"],
        },
      ],
      [
        "service-account.create",
        ada.id,
        a.id,
        { owner: "package", package: "org.example.notes", rights: ["notes.read", "notes.write"] },
      ],
    ]);
    expect(await code(service.createForPackage("../bad", []))).toBe("invalid");
    expect(await code(service.createForPackage("ok", ["bad right"]))).toBe("invalid");
  });

  it("is listed apart from people and can never sign in or become an admin", async () => {
    await service.createForPackage("org.example.notes", ["notes.read"], { name: "Notes" });
    const actor = await service.actorFor("org.example.notes");
    expect(isServiceActor(actor)).toBe(true);
    expect(actor).toMatchObject({
      via: "service",
      viaId: "org.example.notes",
      account: { id: "package:org.example.notes", role: "service", locked: true },
    });
    // Not among the people, so no password, no second factor, no role to change.
    expect((await people.list(as(ada))).map((p) => p.id)).toEqual([ada.id, bo.id]);
    expect(await store.accounts.get(actor.account!.id)).toBeNull();
    expect(await code(people.update(as(ada), actor.account!.id, { role: "admin" }))).toBe(
      "not-found",
    );
    // Not an admin, never fresh, and the rights of people give it nothing.
    expect(isAdmin(actor)).toBe(false);
    expect(() => requireFresh(actor)).toThrow(NotFresh);
    expect(await code(people.list(actor))).toBe("forbidden");
    expect(await code(service.list(actor))).toBe("forbidden");
    const rights = new Rights(store, log, () => now, {
      tools: [{ name: "notes.read", title: { en: "Read", de: "Lesen" }, kind: "read" }],
    });
    expect(
      await rights.authorize({ account: actor.account!, tool: "notes.read", through: null }),
    ).toBe("deny");
    expect(await code(service.actorFor("org.example.none"))).toBe("not-found");
  });

  it("allows only the confirmed rights, and notes the last activity", async () => {
    await service.createForPackage("org.example.notes", ["notes.read"]);
    const actor = await service.actorFor("org.example.notes");
    now = 5000;
    expect(await service.authorize(actor, "notes.read")).toBe("allow");
    expect(await service.authorize(actor, "notes.write")).toBe("deny");
    expect(await service.authorize(as(ada), "notes.read")).toBe("deny");
    expect((await service.find("package", "org.example.notes"))!.lastActiveAt).toBe(5000);
    now = 5010; // within a minute: not written again
    await service.authorize(actor, "notes.read");
    expect((await service.find("package", "org.example.notes"))!.lastActiveAt).toBe(5000);
  });

  it("lets an admin pause and resume one; paused it may do nothing", async () => {
    const a = await service.createForPackage("org.example.notes", ["notes.read"]);
    const actor = await service.actorFor("org.example.notes");
    expect(await code(service.pause(as(bo), a.id))).toBe("forbidden");
    now = 2000;
    const paused = await service.pause(as(ada, false), a.id);
    expect(paused).toMatchObject({ paused: true, pausedAt: 2000, pausedBy: ada.id });
    expect(stopped).toEqual(["org.example.notes"]);
    expect(await service.paused("org.example.notes")).toBe(true);
    expect(await service.authorize(actor, "notes.read")).toBe("deny");
    // Pausing twice is fine and calls nobody again.
    await service.pause(as(ada), a.id);
    expect(stopped).toHaveLength(1);
    // Resuming gives rights back: needs a fresh sign-in.
    expect(await code(service.resume(as(ada, false), a.id))).toBe("not-fresh");
    expect((await service.resume(as(ada), a.id)).paused).toBe(false);
    expect(resumed).toEqual(["org.example.notes"]);
    expect(await service.authorize(actor, "notes.read")).toBe("allow");
    expect((await log.read(ada, { target: a.id })).map((e) => e.action)).toEqual([
      "service-account.resume",
      "service-account.pause",
      "service-account.create",
    ]);
    expect(await code(service.pause(as(ada), "package:none"))).toBe("not-found");
  });

  it("goes with its package; the log keeps what it did and filters by it", async () => {
    await service.createForPackage("org.example.notes", ["notes.read"], { name: "Notes" });
    await service.createForPackage("org.example.tags", ["tags.read"], { name: "Tags" });
    for (const pkg of ["org.example.notes", "org.example.tags"]) {
      const actor = await service.actorFor(pkg);
      await log.record({
        actor: actor.account!.id,
        via: actor.via,
        viaId: actor.viaId,
        action: "note.create",
        target: "n1",
        result: "ok",
        details: {},
      });
    }
    expect(await service.removeForPackage("org.example.notes")).toBe(true);
    expect(await service.removeForPackage("org.example.notes")).toBe(false);
    expect(await service.find("package", "org.example.notes")).toBeNull();
    expect(await service.paused("org.example.notes")).toBe(true);
    const did = await log.read(ada, service.logQuery("package:org.example.notes"));
    expect(did.map((e) => [e.action, e.via, e.viaId])).toEqual([
      ["note.create", "service", "org.example.notes"],
    ]);
    expect((await log.read(ada, { via: "service" })).map((e) => e.viaId)).toEqual([
      "org.example.tags",
      "org.example.notes",
    ]);
    expect((await log.read(ada, { action: "service-account.remove" }))[0]!.target).toBe(
      "package:org.example.notes",
    );
  });

  it("keeps programs apart from packages and sums up the list", async () => {
    await service.createForProgram("https://cli.example.org/client.json", ["notes.read"], {
      name: "Alpha CLI",
    });
    await service.createForPackage("org.example.all", ["everything.write"], { name: "All" });
    const list = await service.list(as(ada));
    expect(list.map((a) => [a.id, a.farReaching])).toEqual([
      ["package:org.example.all", true],
      ["program:https://cli.example.org/client.json", false],
    ]);
    expect(serviceAccountsSummary(list)).toEqual({
      count: 2,
      packages: 1,
      programs: 1,
      paused: 0,
      farReaching: 1,
    });
    const actor = await service.actorForProgram("https://cli.example.org/client.json");
    expect(actor.viaId).toBe("https://cli.example.org/client.json");
    expect(await service.removeForProgram("https://cli.example.org/client.json")).toBe(true);
  });

  it("fits the runner port of @basis-app/packages", async () => {
    const calls: Array<[Actor, string]> = [];
    const runner = service.forRunner(async (actor, request) => {
      calls.push([actor, request.path]);
      return { status: 200, body: new TextEncoder().encode("{}") };
    });
    const account = await runner.ensure({ id: "org.example.notes", name: "Notes" }, ["notes.read"]);
    expect(account).toEqual({ id: "package:org.example.notes", name: "Notes" });
    expect(await runner.paused("org.example.notes")).toBe(false);
    expect((await runner.call(account, { method: "GET", path: "/api/notes" })).status).toBe(200);
    expect(calls[0]![0]).toMatchObject({ via: "service", viaId: "org.example.notes" });
    await service.pause(as(ada), account.id);
    expect((await runner.call(account, { method: "GET", path: "/api/notes" })).status).toBe(423);
    await runner.remove("org.example.notes");
    expect((await runner.call(account, { method: "GET", path: "/api/notes" })).status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it("needs a store that keeps service accounts", () => {
    const { serviceAccounts: _, ...bare } = memoryStore();
    expect(() => new ServiceAccounts({ store: bare as Store, log })).toThrow(/repo/);
  });
});
