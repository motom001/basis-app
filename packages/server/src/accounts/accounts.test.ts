import { Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { Accounts, type Actor } from "./accounts.js";

const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account, via: "session" | "connection" = "session"): Actor => ({
  account,
  via,
  viaId: "s1",
  fresh: true,
});
const code = async (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof Refused ? e.code : String(e)),
  );

describe("accounts", () => {
  let store: Store;
  let log: AuditLog;
  let accounts: Accounts;
  let ada: Account;
  let bo: Account;
  let ended: string[];

  beforeEach(async () => {
    store = memoryStore();
    log = new AuditLog(store, () => 1000);
    accounts = new Accounts(store, log, () => 1000);
    ended = [];
    accounts.onAccessEnded(async (id) => void ended.push(id));
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(as(ada), { email: "bo@example.org", name: "Bo Demo" });
  });

  it("creates accounts as person by default and logs it", async () => {
    expect(bo).toMatchObject({ role: "person", locked: false, lastSignInAt: null });
    const entries = await log.read(ada, { action: "account.create" });
    expect(entries.map((e) => [e.actor, e.target])).toEqual([
      [ada.id, bo.id],
      [null, ada.id],
    ]);
  });

  it("checks e-mail and name, and keeps e-mail addresses unique", async () => {
    expect(await code(accounts.create(as(ada), { email: "no-at-sign", name: "X" }))).toBe(
      "invalid",
    );
    expect(await code(accounts.create(as(ada), { email: "cy@example.org", name: "  " }))).toBe(
      "invalid",
    );
    expect(await code(accounts.create(as(ada), { email: "BO@example.org", name: "Bo Two" }))).toBe(
      "conflict",
    );
  });

  it("lets only admins in a session manage accounts", async () => {
    expect(await code(accounts.create(as(bo), { email: "cy@example.org", name: "Cy" }))).toBe(
      "forbidden",
    );
    expect(await code(accounts.list(as(bo)))).toBe("forbidden");
    expect(await code(accounts.lock(as(bo), ada.id))).toBe("forbidden");
    // An AI connection never carries admin rights, not even an admin's.
    expect(
      await code(accounts.create(as(ada, "connection"), { email: "cy@example.org", name: "Cy" })),
    ).toBe("forbidden");
    expect(await code(accounts.get(as(bo), ada.id))).toBe("forbidden");
    expect((await accounts.get(as(bo), bo.id)).id).toBe(bo.id);
  });

  it("lets a person change their own name and language, nothing else", async () => {
    expect(await accounts.update(as(bo), bo.id, { name: "Bo D.", locale: "de" })).toMatchObject({
      name: "Bo D.",
      locale: "de",
    });
    expect(await code(accounts.update(as(bo), bo.id, { role: "admin" }))).toBe("forbidden");
    expect(await code(accounts.update(as(bo), bo.id, { email: "x@example.org" }))).toBe(
      "forbidden",
    );
    expect(await code(accounts.update(as(bo), ada.id, { name: "Ada?" }))).toBe("forbidden");
  });

  it("never leaves the app without an active admin", async () => {
    expect(await code(accounts.update(as(ada), ada.id, { role: "person" }))).toBe("self");
    expect(await code(accounts.update(system, ada.id, { role: "person" }))).toBe("last-admin");
    expect(await code(accounts.lock(system, ada.id))).toBe("last-admin");
    expect(await code(accounts.delete(system, ada.id))).toBe("last-admin");
    bo = await accounts.update(as(ada), bo.id, { role: "admin" });
    expect(await code(accounts.lock(as(bo), ada.id))).toBe("ok");
    // Ada is locked now, so Bo is the last active admin.
    expect(await code(accounts.update(system, bo.id, { role: "person" }))).toBe("last-admin");
  });

  it("does not let anyone lock or delete themselves", async () => {
    await accounts.update(as(ada), bo.id, { role: "admin" });
    expect(await code(accounts.lock(as(ada), ada.id))).toBe("self");
    expect(await code(accounts.delete(as(ada), ada.id))).toBe("self");
  });

  it("ends access when an account is locked or deleted", async () => {
    await accounts.lock(as(ada), bo.id);
    expect((await accounts.get(as(ada), bo.id)).locked).toBe(true);
    await accounts.unlock(as(ada), bo.id);
    expect((await accounts.get(as(ada), bo.id)).locked).toBe(false);
    await accounts.delete(as(ada), bo.id);
    expect(ended).toEqual([bo.id, bo.id]);
    expect(await code(accounts.get(as(ada), bo.id))).toBe("not-found");
    const actions = (await log.read(ada, { target: bo.id })).map((e) => e.action);
    expect(actions).toEqual(["account.delete", "account.unlock", "account.lock", "account.create"]);
  });

  it("locks rather than deletes an account that was used, unless forced", async () => {
    await store.accounts.update(bo.id, { lastSignInAt: 900 }, 900);
    expect(await code(accounts.delete(as(ada), bo.id))).toBe("in-use");
    expect(await code(accounts.delete(as(ada), bo.id, { force: true }))).toBe("ok");
    const [entry] = await log.read(ada, { action: "account.delete" });
    expect(entry?.details).toEqual({ forced: true });
  });

  it("logs role changes with before and after", async () => {
    await accounts.update(as(ada), bo.id, { role: "admin" });
    const [entry] = await log.read(ada, { action: "account.update" });
    expect(entry?.details).toEqual({
      fields: ["role"],
      role: { before: "person", after: "admin" },
    });
  });
});
