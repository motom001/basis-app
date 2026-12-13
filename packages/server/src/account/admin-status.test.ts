import { Accounts, type Actor } from "../accounts/accounts.js";
import { Absences, absenceApplies } from "../accounts/absence.js";
import { AdminAreas, cleanAreas } from "../accounts/admin-areas.js";
import { AuditLog } from "../log/audit.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { accountRoutes } from "./routes.js";

const SITE = "https://demo.example";
const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "Demo browser" };
const MIN = 60_000;

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("account status, admin areas and absence (#174)", () => {
  let now: number;
  let store: Store;
  let sessions: Sessions;
  let areas: AdminAreas;
  let absences: Absences;
  let ada: Account; // full administration
  let cy: Account; // admin for some areas
  let bo: Account; // person
  let dee: Account; // person
  let handle: (path: string, init?: RequestInit & { as?: string }) => Promise<Response>;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const passwords = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    areas = new AdminAreas(store, log, clock);
    absences = new Absences(store, log, clock);
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    cy = await accounts.create(system, { email: "cy@example.org", name: "Cy", role: "admin" });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    dee = await accounts.create(system, { email: "dee@example.org", name: "Dee" });
    await areas.set(system, cy.id, ["accounts", "backup"]);
    const authenticate = async (request: Request): Promise<Actor | null> => {
      const found = await sessions.authenticate(request.headers.get("x-token") ?? undefined);
      if (!found) return null;
      return {
        account: found.account,
        via: "session",
        viaId: found.session.id,
        fresh: sessions.isFresh(found.session),
      };
    };
    const routes = accountRoutes({
      store,
      accounts,
      passwords,
      sessions,
      secondFactor: new SecondFactor(store, log, clock, Buffer.alloc(32), "Demo"),
      adminAreas: areas,
      absences,
      clock,
      authenticate,
    });
    handle = async (path, init = {}) => {
      const { as, ...rest } = init;
      const headers = new Headers(rest.headers);
      if (as) headers.set("x-token", as);
      if (rest.body) headers.set("content-type", "application/json");
      return (await routes(new Request(SITE + path, { ...rest, headers })))!;
    };
  });

  const signIn = async (account: Account) => (await sessions.start(account, context)).token;
  const send = (method: string, body: unknown = {}) => ({ method, body: JSON.stringify(body) });
  const rows = async (as: string) =>
    (
      (await (await handle("/api/accounts", { as })).json()) as {
        accounts: Record<string, unknown>[];
      }
    ).accounts;

  it("shows last activity, active now, admin areas and absence in the list", async () => {
    const admin = await signIn(ada);
    await signIn(bo);
    now += 20 * MIN;
    await signIn(dee);
    const list = await rows(admin);
    const by = (id: string) => list.find((r) => r.id === id)!;
    expect(by(bo.id)).toMatchObject({
      lastActiveAt: now - 20 * MIN,
      activeNow: false,
      adminAreas: [],
    });
    expect(by(dee.id)).toMatchObject({ lastActiveAt: now, activeNow: true });
    expect(by(cy.id)).toMatchObject({
      lastActiveAt: null,
      activeNow: false,
      adminAreas: ["accounts", "backup"],
    });
    expect(by(ada.id)).toMatchObject({ adminAreas: null, absence: { on: false, deputyId: null } });
    const sessionsOfDee = (await (
      await handle(`/api/accounts/${dee.id}/sessions`, { as: admin })
    ).json()) as { sessions: { activeNow: boolean; current: boolean }[] };
    expect(sessionsOfDee.sessions).toEqual([
      expect.objectContaining({ activeNow: true, current: false }),
    ]);
  });

  it("signs out one device of an account", async () => {
    const admin = await signIn(ada);
    const phone = await signIn(bo);
    const laptop = await signIn(bo);
    const list = await store.sessions.listByAccount(bo.id);
    const target = (await sessions.authenticate(phone))!.session.id;
    expect(list).toHaveLength(2);
    // Someone else's session id under this account is not found.
    const adaSession = (await store.sessions.listByAccount(ada.id))[0]!.id;
    expect(
      (
        await handle(`/api/accounts/${bo.id}/sessions/${adaSession}`, {
          method: "DELETE",
          as: admin,
        })
      ).status,
    ).toBe(404);
    expect(
      (await handle(`/api/accounts/${bo.id}/sessions/${target}`, { method: "DELETE", as: admin }))
        .status,
    ).toBe(204);
    expect(await sessions.authenticate(phone)).toBeNull();
    expect(await sessions.authenticate(laptop)).not.toBeNull();
  });

  it("gives admin areas only with full administration and a fresh sign-in", async () => {
    const full = await signIn(ada);
    const part = await signIn(cy);
    // Part admins manage people, but not admin rights or other admins.
    expect(
      (await handle(`/api/accounts/${bo.id}`, { ...send("PATCH", { name: "Bo B." }), as: part }))
        .status,
    ).toBe(200);
    const promote = await handle(`/api/accounts/${bo.id}`, {
      ...send("PATCH", { role: "admin" }),
      as: part,
    });
    expect(promote.status).toBe(403);
    expect(await promote.json()).toMatchObject({ code: "forbidden" });
    expect(
      (await handle(`/api/accounts/${ada.id}/lock`, { ...send("POST"), as: part })).status,
    ).toBe(403);
    expect(
      (
        await handle("/api/accounts", {
          ...send("POST", { email: "x@example.org", name: "X", role: "admin" }),
          as: part,
        })
      ).status,
    ).toBe(403);

    const made = await handle(`/api/accounts/${bo.id}`, {
      ...send("PATCH", { role: "admin", adminAreas: ["log", "accounts", "log"] }),
      as: full,
    });
    expect(made.status).toBe(200);
    expect(await made.json()).toMatchObject({
      account: { role: "admin", adminAreas: ["accounts", "log"] },
    });
    expect(
      await areas.managedAreas({
        account: (await store.accounts.get(bo.id))!,
        via: "session",
        viaId: "s",
      }),
    ).toEqual(["accounts", "log"]);
    expect(
      await areas.managedAreas({
        account: (await store.accounts.get(bo.id))!,
        via: "api",
        viaId: "k",
      }),
    ).toBe(false);

    const back = await handle(`/api/accounts/${bo.id}`, {
      ...send("PATCH", { adminAreas: null }),
      as: full,
    });
    expect(await back.json()).toMatchObject({ account: { adminAreas: null } });

    now += 11 * MIN; // no longer fresh
    const stale = await handle(`/api/accounts/${cy.id}`, {
      ...send("PATCH", { adminAreas: [] }),
      as: full,
    });
    expect(await stale.json()).toMatchObject({ code: "not-fresh" });
    expect(() => cleanAreas(["Bad Area"])).toThrow();
    expect(cleanAreas(null)).toBeNull();
  });

  it("keeps an absence with a deputy and follows the chain", async () => {
    const me = await signIn(bo);
    const set = await handle("/api/account/absence", {
      ...send("PUT", { on: true, from: "2026-12-01", to: "2026-12-05", deputyId: dee.id }),
      as: me,
    });
    expect(await set.json()).toEqual({
      absence: { on: true, from: "2026-12-01", to: "2026-12-05", deputyId: dee.id },
    });
    const wrong = await handle("/api/account/absence", {
      ...send("PUT", { on: true, from: "2026-12-05", to: "2026-12-01" }),
      as: me,
    });
    expect(await wrong.json()).toMatchObject({
      code: "invalid",
      error: "The absence does not fit: check the days and the deputy.",
    });
    expect(
      (
        await handle("/api/account/absence", {
          ...send("PUT", { on: true, deputyId: bo.id }),
          as: me,
        })
      ).status,
    ).toBe(400);

    expect(await absences.deputyFor(bo.id, "2026-12-03")).toBe(dee.id);
    expect(await absences.deputyFor(bo.id, "2026-12-06")).toBeNull();
    // Dee is away too and passes on to Cy; Cy back to Bo would be a circle.
    await absences.set(system, dee.id, { on: true, deputyId: cy.id });
    await absences.set(system, cy.id, { on: true, deputyId: bo.id });
    expect(await absences.deputyFor(bo.id, "2026-12-03")).toBe(cy.id);

    const admin = await signIn(ada);
    const patched = await handle(`/api/accounts/${bo.id}`, {
      ...send("PATCH", { absence: { on: false, deputyId: dee.id } }),
      as: admin,
    });
    expect(await patched.json()).toMatchObject({
      account: { absence: { on: false, deputyId: dee.id } },
    });
    expect(absenceApplies({ on: true, from: null, to: null, deputyId: null }, "2030-01-01")).toBe(
      true,
    );
    // A person cannot set someone else's absence.
    await expect(
      absences.set({ account: bo, via: "session", viaId: "s" }, dee.id, { on: false }),
    ).rejects.toThrow();
  });
});
