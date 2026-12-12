import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account } from "../store/types.js";
import { serviceAccountRoutes } from "./routes.js";
import { ServiceAccounts } from "./service-accounts.js";

const system: Actor = { account: null, via: "system", viaId: null };

describe("service account routes", () => {
  let handle: (request: Request) => Promise<Response | undefined>;
  let who: Actor | null;
  let ada: Account;
  let bo: Account;
  let service: ServiceAccounts;
  let log: AuditLog;

  beforeEach(async () => {
    const store = memoryStore();
    log = new AuditLog(store, () => 1000);
    const people = new Accounts(store, log, () => 1000);
    ada = await people.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await people.create(system, { email: "bo@example.org", name: "Bo Demo" });
    service = new ServiceAccounts({ store, log, clock: () => 1000 });
    await service.createForPackage("org.example.notes", ["notes.read"], { name: "Notes" });
    handle = serviceAccountRoutes({ accounts: service, log, authenticate: async () => who });
    who = { account: ada, via: "session", viaId: "s1", fresh: false };
  });

  const call = async (method: string, path: string, locale = "en") => {
    const res = await handle(
      new Request(`http://example.org${path}`, { method, headers: { "accept-language": locale } }),
    );
    return res
      ? { status: res.status, body: (res.status === 405 ? null : await res.json()) as any }
      : null;
  };
  const id = encodeURIComponent("package:org.example.notes");

  it("lists, shows, pauses and resumes for admins", async () => {
    const list = await call("GET", "/api/service-accounts");
    expect(list!.status).toBe(200);
    expect(list!.body.summary).toMatchObject({ count: 1, packages: 1 });
    expect(list!.body.accounts[0]).toMatchObject({
      id: "package:org.example.notes",
      name: "Notes",
    });
    expect((await call("GET", `/api/service-accounts/${id}`))!.body.rights).toEqual(["notes.read"]);
    expect((await call("POST", `/api/service-accounts/${id}/pause`))!.body.paused).toBe(true);
    const notFresh = await call("POST", `/api/service-accounts/${id}/resume`, "de");
    expect(notFresh).toEqual({
      status: 403,
      body: { error: "Bitte bestätige zuerst dein Passwort.", fresh: true },
    });
    who = { account: ada, via: "session", viaId: "s1", fresh: true };
    expect((await call("POST", `/api/service-accounts/${id}/resume`))!.body.paused).toBe(false);
    const actor = await service.actorFor("org.example.notes");
    await log.record({
      actor: actor.account!.id,
      via: actor.via,
      viaId: actor.viaId,
      action: "note.create",
      target: "n1",
      result: "ok",
      details: {},
    });
    const did = await call("GET", `/api/service-accounts/${id}/log?limit=1`);
    expect(did!.body.entries.map((e: { action: string }) => e.action)).toEqual(["note.create"]);
  });

  it("refuses others and leaves foreign paths alone", async () => {
    expect(await call("GET", "/api/other")).toBeNull();
    expect(await call("GET", `/api/service-accounts/${id}/other`)).toBeNull();
    expect((await call("GET", `/api/service-accounts/${id}/pause`))!.status).toBe(405);
    who = null;
    expect((await call("GET", "/api/service-accounts"))!.status).toBe(401);
    who = { account: bo, via: "session", viaId: "s2", fresh: true };
    expect(await call("GET", "/api/service-accounts", "de")).toEqual({
      status: 403,
      body: { error: "Das dürfen nur Administratoren." },
    });
    who = { account: ada, via: "session", viaId: "s1", fresh: true };
    expect((await call("GET", "/api/service-accounts/package%3Anone"))!.status).toBe(404);
    expect((await call("GET", `/api/service-accounts/${id}/log?limit=x`))!.status).toBe(400);
  });
});
