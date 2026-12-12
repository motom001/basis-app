// From Ablago (motom001/dms), server/test/verwaltungsmodus.test.ts (admin mode part, #819, #921).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Actor, isAdmin } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { AdminMode, AdminModeRefused } from "./admin-mode.js";

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 2, 2, 9, 0);

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-admin-mode-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

describe.each(stores)("%s store: admin mode", (_name, open) => {
  let now: number;
  let store: Store;
  let done: () => void;
  let log: AuditLog;
  let mode: AdminMode;
  let sam: Account;
  let alex: Account;
  let kim: Account;
  let actingFor: boolean;
  const session = (account: Account, id: string, fresh = false): Actor => ({
    account,
    via: "session",
    viaId: id,
    fresh,
  });
  const actions = async () =>
    (await store.log.query({ action: "admin-mode." })).map((e) => e.action).reverse();

  beforeEach(async () => {
    now = T0;
    ({ store, done } = open(() => now));
    log = new AuditLog(store, () => now);
    actingFor = false;
    mode = new AdminMode({
      short: store.short,
      accounts: store.accounts,
      log,
      clock: () => now,
      actingFor: () => actingFor,
      endOfDay: (t) => Math.floor(t / (24 * 60 * MIN) + 1) * 24 * 60 * MIN,
    });
    const make = (email: string, name: string, role: string) =>
      store.accounts.create({ id: email, email, name, role, locked: false, locale: null }, now);
    sam = await make("sam@example.org", "Sam", "admin");
    alex = await make("alex@example.org", "Alex", "admin");
    kim = await make("kim@example.org", "Kim", "person");
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  it("an admin outside the mode works with the rights of a person; system and rescue never change", async () => {
    const everyday = await mode.effective(session(sam, "s1", true));
    expect(everyday.account?.role).toBe("person");
    expect(isAdmin(everyday)).toBe(false);
    const system: Actor = { account: null, via: "system", viaId: null };
    const rescue: Actor = { account: null, via: "rescue", viaId: null };
    expect(await mode.effective(system)).toBe(system);
    expect(await mode.effective(rescue)).toBe(rescue);
    const person = session(kim, "s3", true);
    expect(await mode.effective(person)).toBe(person);
  });

  it("switching on needs a fresh sign-in; then admin rights until switched off", async () => {
    await expect(mode.switchOn(session(sam, "s1"))).rejects.toBeInstanceOf(NotFresh);
    await expect(mode.switchOn(session(kim, "s3", true))).rejects.toThrow("Not allowed");
    const status = await mode.switchOn(session(sam, "s1", true));
    expect(status).toMatchObject({ on: true, since: T0, until: T0 + 15 * MIN, minutesLeft: 15 });
    expect(isAdmin(await mode.effective(session(sam, "s1")))).toBe(true);
    // Another session of the same person is not in the mode.
    expect(isAdmin(await mode.effective(session(sam, "s2")))).toBe(false);
    await mode.switchOff(session(sam, "s1"));
    expect(isAdmin(await mode.effective(session(sam, "s1")))).toBe(false);
    expect(await actions()).toEqual(["admin-mode.on", "admin-mode.off"]);
  });

  it("ends after 15 minutes without activity; activity slides; status does not count", async () => {
    await mode.switchOn(session(sam, "s1", true));
    now += 10 * MIN;
    await mode.effective(session(sam, "s1"));
    now += 10 * MIN;
    expect((await mode.status(session(sam, "s1"))).minutesLeft).toBe(5);
    await mode.effective(session(sam, "s1"), { activity: false });
    now += 5 * MIN + 1;
    expect(await mode.isOn(session(sam, "s1"))).toBe(false);
    expect(await actions()).toEqual(["admin-mode.on", "admin-mode.expired"]);
    // Logged once only.
    expect(await mode.sweep()).toBe(0);
  });

  it("same day, same session: one click back in without a fresh sign-in; not the next day", async () => {
    await mode.switchOn(session(sam, "s1", true));
    await mode.switchOff(session(sam, "s1"));
    expect((await mode.status(session(sam, "s1"))).oneClick).toBe(true);
    await mode.switchOn(session(sam, "s1"));
    await mode.switchOff(session(sam, "s1"));
    // Another session has no marker.
    await expect(mode.switchOn(session(sam, "s2"))).rejects.toBeInstanceOf(NotFresh);
    now += 24 * 60 * MIN;
    await expect(mode.switchOn(session(sam, "s1"))).rejects.toBeInstanceOf(NotFresh);
    const on = await store.log.query({ action: "admin-mode.on" });
    expect(on.map((e) => e.details.how).reverse()).toEqual(["fresh", "again"]);
  });

  it("forget ends the mode and the day marker of every session of the account", async () => {
    await mode.switchOn(session(sam, "s1", true));
    await mode.forget(sam.id);
    expect(await mode.isOn(session(sam, "s1"))).toBe(false);
    await expect(mode.switchOn(session(sam, "s1"))).rejects.toBeInstanceOf(NotFresh);
    const off = await store.log.query({ action: "admin-mode.off" });
    expect(off[0]?.details.reason).toBe("access-changed");
  });

  it("ends when the admin right is gone", async () => {
    await mode.switchOn(session(sam, "s1", true));
    const demoted = { ...sam, role: "person" };
    expect(await mode.effective(session(demoted, "s1"))).toMatchObject({
      account: { role: "person" },
    });
    expect(await mode.isOn(session(sam, "s1"))).toBe(false);
    const off = await store.log.query({ action: "admin-mode.off" });
    expect(off[0]?.details.reason).toBe("no-right");
  });

  it("never while acting for someone else", async () => {
    actingFor = true;
    await expect(mode.switchOn(session(sam, "s1", true))).rejects.toBeInstanceOf(AdminModeRefused);
    expect((await mode.status(session(sam, "s1", true))).may).toBe(false);
    actingFor = false;
    await mode.switchOn(session(sam, "s1", true));
    actingFor = true;
    expect(isAdmin(await mode.effective(session(sam, "s1")))).toBe(false);
  });

  it("connections and API keys never switch the mode on", async () => {
    const connection: Actor = { account: sam, via: "connection", viaId: "g1" };
    await expect(mode.switchOn(connection)).rejects.toThrow("Not allowed");
    expect(await mode.effective(connection)).toBe(connection);
  });

  it("lists who else is administering: once per person, earliest start, never oneself", async () => {
    await mode.switchOn(session(alex, "a1", true));
    now += MIN;
    await mode.switchOn(session(alex, "a2", true));
    await mode.switchOn(session(sam, "s1", true));
    expect(await mode.others(session(sam, "s1"))).toEqual([
      { accountId: alex.id, name: "Alex", since: T0 },
    ]);
    expect(await mode.others(session(alex, "a1"))).toEqual([
      { accountId: sam.id, name: "Sam", since: T0 + MIN },
    ]);
    now += 15 * MIN + 1;
    expect(await mode.others(session(sam, "s1"))).toEqual([]);
    expect((await store.log.query({ action: "admin-mode.expired" })).length).toBe(3);
  });

  it("leaves a trail of requests in the mode; repeated reads once a minute", async () => {
    const request = (method: string, path: string) =>
      new Request(`https://example.org${path}?q=secret`, { method });
    await mode.effective(session(sam, "s1"), { request: request("GET", "/api/x") });
    await mode.switchOn(session(sam, "s1", true));
    await mode.effective(session(sam, "s1"), { request: request("GET", "/api/x") });
    await mode.effective(session(sam, "s1"), { request: request("GET", "/api/x") });
    await mode.effective(session(sam, "s1"), { request: request("POST", "/api/x") });
    await mode.effective(session(sam, "s1"), { request: request("POST", "/api/x") });
    const trail = await store.log.query({ action: "admin-mode.request" });
    expect(trail.map((e) => e.details).reverse()).toEqual([
      { method: "GET", path: "/api/x" },
      { method: "POST", path: "/api/x" },
      { method: "POST", path: "/api/x" },
    ]);
    expect(trail.every((e) => e.actor === sam.id && e.viaId === "s1")).toBe(true);
  });
});
