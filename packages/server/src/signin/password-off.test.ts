import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountRoutes } from "../account/routes.js";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AdminMode } from "../admin-mode/admin-mode.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { cookieName } from "../pages/respond.js";
import { pageRoutes } from "../pages/routes.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { type SignInIdentifier, SignInFlow } from "./flow.js";
import { SignInGuard } from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { PasswordOff, cleanHint, hintRevealsPassword } from "./password-off.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { PasswordSignIn, WeakPassword } from "./signin.js";

/** Made-up people only. Every test runs on both stores. */
const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const context = { address: info.address, userAgent: "Test" };
const system: Actor = { account: null, via: "system", viaId: null };
const PASSWORD = "demo-password-ada";

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-password-off-"));
      const store = sqliteStore({ path: join(dir, "t.db"), clock });
      return { store, done: () => rmSync(dir, { recursive: true, force: true }) };
    },
  ],
];

describe("password hint helpers", () => {
  it("finds the password in a hint without case, spaces and punctuation", () => {
    expect(hintRevealsPassword("It is Demo Password, Ada!", PASSWORD)).toBe(true);
    expect(hintRevealsPassword("the dog's name and the year", PASSWORD)).toBe(false);
    expect(hintRevealsPassword("signs: !!??", "!!??")).toBe(true);
    expect(hintRevealsPassword("anything", "")).toBe(false);
  });

  it("keeps one short line and refuses a long one", () => {
    expect(cleanHint("  the  dog's\nname ")).toBe("the dog's name");
    expect(cleanHint(undefined)).toBe("");
    expect(() => cleanHint("x".repeat(121))).toThrow(Refused);
    expect(() => cleanHint(42)).toThrow(Refused);
  });
});

describe.each(stores)("%s store: password off and hint (#348)", (_name, open) => {
  let now: number;
  let store: Store;
  let done: () => void;
  let log: AuditLog;
  let accounts: Accounts;
  let passwords: PasswordSignIn;
  let sessions: Sessions;
  let flow: SignInFlow;
  let off: PasswordOff;
  let ada: Account;
  let me: Actor;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    ({ store, done } = open(clock));
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    passwords = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    flow = new SignInFlow(
      store,
      log,
      clock,
      passwords,
      new SecondFactor(store, log, clock, Buffer.alloc(32), "Demo"),
      sessions,
      new SignInGuard(store, log, clock),
    );
    off = new PasswordOff({ store, log, clock });
    flow.passwordOff = off;
    accounts.beforeNewActive((actor) => off.refuseWhileOff(actor));
    passwords.onNewPassword((id, p) => off.afterNewPassword(id, p));
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    await passwords.setPassword(system, ada.id, PASSWORD);
    const { session } = await sessions.start(ada, context);
    me = { account: ada, via: "session", viaId: session.id, fresh: true };
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  const actions = async (prefix: string) =>
    (await store.log.query({ action: prefix })).map((e) => e.action);

  const pages = (identifier: SignInIdentifier = "email") =>
    pageRoutes({ site: "Demo", flow, sessions, signIn: { identifier } });
  const post = (path: string, form: Record<string, string>, cookie?: string) =>
    new Request(`${SITE}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: SITE,
        ...(cookie ? { cookie } : {}),
      },
      body: new URLSearchParams({ next: "/", ...form }).toString(),
    });

  describe("switching off", () => {
    it("needs an admin, a fresh sign-in and the warning read", async () => {
      const person: Actor = { ...me, account: { ...ada, role: "person" } } as Actor;
      await expect(off.switchOff(person, { understood: true })).rejects.toThrow(Refused);
      await expect(
        off.switchOff({ ...me, fresh: false } as Actor, { understood: true }),
      ).rejects.toThrow(NotFresh);
      await expect(off.switchOff(me, {})).rejects.toMatchObject({ message: "understood" });
      await expect(
        off.switchOff({ account: ada, via: "api", viaId: "k1" }, { understood: true }),
      ).rejects.toThrow(Refused);
      expect(await off.isOff()).toBe(false);
    });

    it("works only while the actor is the only active account", async () => {
      const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
      expect((await off.status(me)).may).toBe(false);
      await expect(off.switchOff(me, { understood: true })).rejects.toMatchObject({
        message: "one-account",
      });
      // A locked account does not count.
      await store.accounts.update(bo.id, { locked: true }, now);
      expect((await off.status(me)).may).toBe(true);
      const status = await off.switchOff(me, { understood: true });
      expect(status).toMatchObject({ off: true, accounts: 1, since: now });
      expect(await actions("signin.password-off")).toEqual(["signin.password-off"]);
    });

    it("refuses a second account while it is off, created or unlocked", async () => {
      const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
      await accounts.lock(system, bo.id);
      await off.switchOff(me, { understood: true });
      await expect(
        accounts.create(me, { email: "cy@example.org", name: "Cy Demo" }),
      ).rejects.toMatchObject({ code: "conflict", message: "password-off" });
      await expect(accounts.unlock(me, bo.id)).rejects.toMatchObject({ message: "password-off" });
      expect(await off.isOff()).toBe(true);
    });

    it("never stops the emergency access, whose admin switches the password on", async () => {
      await off.switchOff(me, { understood: true });
      const rescueAdmin = await accounts.create(
        { account: null, via: "rescue", viaId: null },
        { email: "rescue@example.org", name: "Emergency admin", role: "admin" },
      );
      expect(rescueAdmin.role).toBe("admin");
      expect(await off.isOff()).toBe(false);
    });

    it("counts as on again at once when a second account comes in another way", async () => {
      await off.switchOff(me, { understood: true });
      // The emergency access or a provider writes to the store directly.
      await store.accounts.create(
        {
          id: "r1",
          email: "rescue@example.org",
          name: "Rescue",
          role: "admin",
          locked: false,
          locale: null,
        },
        now,
      );
      expect(await off.isOff()).toBe(false);
      const [entry] = await store.log.query({ action: "signin.password-on" });
      expect(entry).toMatchObject({ via: "system", details: { reason: "accounts", accounts: 2 } });
      // And it stays on when the account goes again.
      await store.accounts.delete("r1");
      expect(await off.isOff()).toBe(false);
    });
  });

  describe("while it is off", () => {
    beforeEach(async () => {
      await off.switchOff(me, { understood: true });
    });

    it("the sign-in page signs in the one account without a password", async () => {
      const routes = pages();
      const page = await (await routes(new Request(`${SITE}/signin`), info))!.text();
      expect(page).toContain("Continue as Ada Demo");
      expect(page).not.toContain('type="password"');
      const res = (await routes(post("/signin", {}), info))!;
      expect(res.status).toBe(303);
      expect(res.headers.get("set-cookie")).toMatch(/session/u);
      const [entry] = await store.log.query({ action: "signin.password" });
      expect(entry).toMatchObject({ result: "ok", details: { how: "password-off" } });
    });

    it("keeps sign-in protection", async () => {
      const guard = new SignInGuard(store, log, () => now);
      for (let i = 0; i < 200; i++) {
        const attempt = await guard.attempt(ada.email, info.address).catch(() => null);
        if (!attempt) break;
        await guard.failure(ada.email, info.address, true, attempt);
      }
      const res = (await pages()(post("/signin", {}), info))!;
      expect(res.status).toBe(429);
    });

    it("still asks for the second factor when one is set up", async () => {
      const factor = new SecondFactor(store, log, () => now, Buffer.alloc(32), "Demo");
      vi.spyOn(factor, "enabled").mockResolvedValue(true);
      const withFactor = new SignInFlow(
        store,
        log,
        () => now,
        passwords,
        factor,
        sessions,
        new SignInGuard(store, log, () => now),
      );
      withFactor.passwordOff = off;
      expect((await withFactor.withoutPassword(context)).status).toBe("second-factor");
    });

    it("confirms it is you with one click", async () => {
      const { token, session } = await sessions.start(ada, context);
      await store.sessions.touch(session.id, now, null);
      const cookie = `${cookieName(info)}=${token}`;
      const routes = pages();
      const page = await (await routes(
        new Request(`${SITE}/signin/fresh?next=/x`, { headers: { cookie } }),
        info,
      ))!.text();
      expect(page).not.toContain('type="password"');
      const res = (await routes(post("/signin/fresh", { next: "/x" }, cookie), info))!;
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("/x");
      expect(sessions.isFresh((await store.sessions.get(session.id))!)).toBe(true);
      const [entry] = await store.log.query({ action: "signin.fresh" });
      expect(entry).toMatchObject({ details: { how: "password-off" } });
    });

    it("starts the admin mode without a fresh sign-in", async () => {
      const mode = new AdminMode({
        short: store.short,
        accounts: store.accounts,
        log,
        clock: () => now,
        passwordOff: off,
      });
      const tired = { ...me, fresh: false } as Actor;
      expect((await mode.status(tired)).oneClick).toBe(true);
      expect((await mode.switchOn(tired)).on).toBe(true);
      const [entry] = await store.log.query({ action: "admin-mode.on" });
      expect(entry).toMatchObject({ details: { how: "password-off" } });
    });

    it("switching on asks for a new password and ends every other session", async () => {
      const other = await sessions.start(ada, context);
      await expect(off.switchOn(me, { password: "short" })).rejects.toThrow(WeakPassword);
      await expect(
        off.switchOn(me, { password: "a new demo password", hint: "A New Demo Password" }),
      ).rejects.toMatchObject({ message: "hint-reveals" });
      expect(await off.isOff()).toBe(true);
      const status = await off.switchOn(me, {
        password: "a new demo password",
        hint: "the song of the summer",
      });
      expect(status.off).toBe(false);
      expect(await store.sessions.get(other.session.id)).toBeNull();
      expect(await store.sessions.get(me.viaId!)).not.toBeNull();
      expect(await passwords.isCurrent(ada.id, "a new demo password")).toBe(true);
      expect(await off.hint(ada.id)).toBe("the song of the summer");
      const [entry] = await store.log.query({ action: "signin.password-on" });
      expect(entry).toMatchObject({ actor: ada.id, details: { ended: 1, hint: true } });
      // On again: the sign-in page asks for the password.
      const page = await (await pages()(new Request(`${SITE}/signin`), info))!.text();
      expect(page).toContain('type="password"');
    });

    it("refuses a sign-in without password once it is on again", async () => {
      await off.switchOn(me, { password: "a new demo password" });
      expect((await flow.withoutPassword(context)).status).toBe("refused");
      expect(
        await flow.confirmWithoutPassword((await store.sessions.get(me.viaId!))!, context),
      ).toBe(false);
    });
  });

  describe("the password hint", () => {
    it("needs the current password and must not give it away", async () => {
      const check = (id: string, p: string) => passwords.isCurrent(id, p);
      await expect(
        off.setHint(me, { hint: "a dog", current: "wrong" }, check),
      ).rejects.toMatchObject({ message: "current" });
      await expect(
        off.setHint(me, { hint: "demo password ada", current: PASSWORD }, check),
      ).rejects.toMatchObject({ message: "hint-reveals" });
      expect(await off.setHint(me, { hint: " the dog's name ", current: PASSWORD }, check)).toBe(
        "the dog's name",
      );
      expect(await off.hint(ada.id)).toBe("the dog's name");
      expect(await off.setHint(me, { hint: "", current: PASSWORD }, check)).toBe("");
      expect(await off.hint(ada.id)).toBe("");
      expect(await actions("password.hint")).toHaveLength(2);
    });

    it("is never set by an admin signed in as the person (#347)", async () => {
      const as = { ...me, signedInBy: { id: "admin-x", name: "Kim Demo" } } as Actor;
      await expect(
        off.setHint(as, { hint: "x", current: PASSWORD }, (id, p) => passwords.isCurrent(id, p)),
      ).rejects.toMatchObject({ message: "signed-in-as" });
      // No admin rights at all in such a session.
      await expect(off.switchOff(as, { understood: true })).rejects.toThrow(Forbidden);
    });

    it("is shown after a wrong password only with the password alone", async () => {
      await off.setHint(me, { hint: "the dog's name", current: PASSWORD }, (id, p) =>
        passwords.isCurrent(id, p),
      );
      const none = await (await pages("none")(
        post("/signin", { password: "wrong" }),
        info,
      ))!.text();
      expect(none).toContain("Your password hint: the dog&#39;s name");
      const email = await (await pages("email")(
        post("/signin", { email: ada.email, password: "wrong" }),
        info,
      ))!.text();
      expect(email).not.toContain("password hint");
      const first = await (await pages("none")(new Request(`${SITE}/signin`), info))!.text();
      expect(first).not.toContain("password hint");
    });

    it("goes when a new password is in it", async () => {
      await off.setHint(me, { hint: "the summer song of 2026, blue", current: PASSWORD }, (id, p) =>
        passwords.isCurrent(id, p),
      );
      await passwords.setPassword(system, ada.id, "Summer song of 2026");
      expect(await off.hint(ada.id)).toBe("");
    });
  });

  describe("routes", () => {
    const routes = () =>
      accountRoutes({
        store,
        accounts,
        passwords,
        sessions,
        secondFactor: new SecondFactor(store, log, () => now, Buffer.alloc(32), "Demo"),
        passwordOff: off,
        authenticate: async () => me,
      });
    const put = (path: string, body: unknown) =>
      new Request(`${SITE}${path}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    it("switch off and on, and set the hint", async () => {
      const r = routes();
      expect(
        await (await r(new Request(`${SITE}/api/account/password-off`)))!.json(),
      ).toMatchObject({
        off: false,
        may: true,
      });
      const refused = (await r(put("/api/account/password-off", { off: true })))!;
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ code: "invalid" });
      const switched = (await r(
        put("/api/account/password-off", { off: true, understood: true }),
      ))!;
      expect(await switched.json()).toMatchObject({ off: true });
      const account = await (await r(new Request(`${SITE}/api/account`)))!.json();
      expect(account).toMatchObject({ passwordOff: true, passwordHint: "" });
      const created = (await r(
        new Request(`${SITE}/api/accounts`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "bo@example.org", name: "Bo Demo" }),
        }),
      ))!;
      expect(created.status).toBe(409);
      expect(await created.json()).toMatchObject({ code: "conflict" });
      const weak = (await r(put("/api/account/password-off", { off: false, password: "x" })))!;
      expect(weak.status).toBe(400);
      const on = (await r(
        put("/api/account/password-off", { off: false, password: "a new demo password" }),
      ))!;
      expect(await on.json()).toMatchObject({ off: false });
      const hint = (await r(
        put("/api/account/password-hint", { hint: "the dog", current: "a new demo password" }),
      ))!;
      expect(await hint.json()).toEqual({ hint: "the dog" });
      const wrong = (await r(put("/api/account/password-hint", { hint: "x", current: "no" })))!;
      expect(wrong.status).toBe(403);
    });
  });
});
