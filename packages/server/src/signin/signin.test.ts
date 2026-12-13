import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { setTestParameters } from "./password-hash.js";
import { Sessions, shortenAddress } from "./sessions.js";
import type { WeakPassword } from "./signin.js";
import { PasswordSignIn } from "./signin.js";

const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account, via: "session" | "connection" = "session"): Actor => ({
  account,
  via,
  viaId: "s0",
});
const here = { address: "192.0.2.17", userAgent: "Demo browser" };
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db") }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe.each(stores)("%s store: sign-in and sessions", (_name, open) => {
  let store: Store;
  let done: () => void;
  let now: number;
  let log: AuditLog;
  let accounts: Accounts;
  let signIn: PasswordSignIn;
  let sessions: Sessions;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    ({ store, done } = open());
    now = 1_000_000;
    const clock = () => now;
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    signIn = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    accounts.onAccessEnded((id) => sessions.endAccount(id));
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    await signIn.setPassword(system, ada.id, "demo-password-ada");
    await signIn.setPassword(system, bo.id, "demo-password-bo");
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  describe("password", () => {
    it("accepts the right password and refuses everything else the same way", async () => {
      expect(await signIn.check("ADA@example.org", "demo-password-ada", here)).toMatchObject({
        ok: true,
      });
      expect(await signIn.check("ada@example.org", "wrong-password", here)).toEqual({ ok: false });
      expect(await signIn.check("nobody@example.org", "demo-password-ada", here)).toEqual({
        ok: false,
      });
      await accounts.lock(as(ada), bo.id);
      expect(await signIn.check("bo@example.org", "demo-password-bo", here)).toEqual({ ok: false });
      const reasons = (await log.read(ada, { action: "signin.password" })).map(
        (e) => e.details.reason ?? "ok",
      );
      expect(reasons).toEqual(["locked", "unknown", "wrong", "ok"]);
    });

    it("never logs the password and shortens the address", async () => {
      await signIn.check("ada@example.org", "wrong-password", here);
      const [entry] = await log.read(ada, { action: "signin.password" });
      expect(JSON.stringify(entry)).not.toContain("wrong-password");
      expect(entry?.details.address).toBe("192.0.2.0/24");
    });

    it("rehashes a weaker hash after a correct sign-in", async () => {
      const before = (await store.passwords.get(ada.id))!.hash;
      setTestParameters({ m: 128, t: 1, p: 1 });
      try {
        await signIn.check("ada@example.org", "demo-password-ada", here);
        const after = (await store.passwords.get(ada.id))!.hash;
        expect(after).not.toBe(before);
        expect(after).toContain("m=128,");
      } finally {
        setTestParameters({ m: 64, t: 1, p: 1 });
      }
    });

    it("lets a person change their own password with the current one only", async () => {
      const code = (p: Promise<unknown>) =>
        p.then(
          () => "ok",
          (e: Refused) => e.code,
        );
      expect(await code(signIn.setPassword(as(bo), bo.id, "new-demo-password", "wrong"))).toBe(
        "forbidden",
      );
      expect(
        await code(signIn.setPassword(as(bo), bo.id, "new-demo-password", "demo-password-bo")),
      ).toBe("ok");
      expect(await signIn.check("bo@example.org", "new-demo-password", here)).toMatchObject({
        ok: true,
      });
      // Admins send a password link instead (#41); AI connections never.
      expect(await code(signIn.setPassword(as(ada), bo.id, "admin-chosen-pw"))).toBe("forbidden");
      expect(
        await code(
          signIn.setPassword(as(bo, "connection"), bo.id, "x-demo-password", "new-demo-password"),
        ),
      ).toBe("forbidden");
    });

    it("refuses weak passwords", async () => {
      const problem = (pw: string) =>
        signIn.setPassword(system, bo.id, pw).then(
          () => "ok",
          (e: WeakPassword) => e.problem,
        );
      expect(await problem("short")).toBe("too-short");
      expect(await problem("Password123")).toBe("common");
      expect(await problem("aaaaaaaaaaaa")).toBe("common");
      expect(await problem("BO@example.org")).toBe("is-email");
      expect(await problem("x".repeat(257))).toBe("too-long");
      expect(await problem("lantern-orbit-velvet")).toBe("ok");
    });

    it("lets a person change their own e-mail address with the password", async () => {
      const code = (p: Promise<unknown>) =>
        p.then(
          () => "ok",
          (e: Refused) => e.code,
        );
      expect(await code(signIn.changeOwnEmail(as(bo), "bo2@example.org", "wrong"))).toBe(
        "forbidden",
      );
      expect(await code(signIn.changeOwnEmail(as(bo), "ada@example.org", "demo-password-bo"))).toBe(
        "conflict",
      );
      expect(await code(signIn.changeOwnEmail(as(bo), "bo2@example.org", "demo-password-bo"))).toBe(
        "ok",
      );
      expect((await store.accounts.get(bo.id))?.email).toBe("bo2@example.org");
    });
  });

  describe("sessions", () => {
    it("starts a session, finds it by its token and marks the account as used", async () => {
      const { token, session } = await sessions.start(bo, here);
      expect(token).toMatch(/^bas_s_/);
      expect(session.tokenHash).not.toContain(token);
      expect(session.address).toBe("192.0.2.0/24");
      expect((await sessions.authenticate(token))?.account.id).toBe(bo.id);
      expect(await sessions.authenticate("bas_s_unknown")).toBeNull();
      expect(await sessions.authenticate(undefined)).toBeNull();
      expect((await store.accounts.get(bo.id))?.lastSignInAt).toBe(now);
    });

    it("ends after the idle time and after the maximum age", async () => {
      const { token } = await sessions.start(bo, here);
      now += 6 * DAY;
      expect(await sessions.authenticate(token)).not.toBeNull();
      now += 6 * DAY;
      expect(await sessions.authenticate(token)).not.toBeNull();
      now += 8 * DAY; // 8 days idle
      expect(await sessions.authenticate(token)).toBeNull();

      const second = await sessions.start(bo, here);
      for (let i = 0; i < 6; i++) {
        now += 5 * DAY;
        await sessions.authenticate(second.token);
      }
      expect(await sessions.authenticate(second.token)).toBeNull(); // 30 days old
    });

    it("is fresh for ten minutes after sign-in, and again after confirming", async () => {
      const { session } = await sessions.start(bo, here);
      expect(sessions.isFresh(session)).toBe(true);
      now += 11 * MIN;
      expect(sessions.isFresh(session)).toBe(false);
      await sessions.markFresh(session);
      expect(sessions.isFresh((await store.sessions.get(session.id))!)).toBe(true);
    });

    it("lets a person list and end their own sessions, and an admin any", async () => {
      const phone = await sessions.start(bo, {
        address: "2001:db8:abcd:12::1",
        userAgent: "Phone",
      });
      const laptop = await sessions.start(bo, here);
      expect((await sessions.list(as(bo), bo.id)).map((s) => s.address).sort()).toEqual([
        "192.0.2.0/24",
        "2001:db8:abcd::/48",
      ]);
      await expect(sessions.list(as(bo), ada.id)).rejects.toThrow(Refused);
      await sessions.end(as(bo), phone.session.id);
      expect(await sessions.authenticate(phone.token)).toBeNull();
      await sessions.start(bo, here);
      expect(await sessions.endAll(as(bo), bo.id, laptop.session.id)).toBe(1);
      expect(await sessions.authenticate(laptop.token)).not.toBeNull();
      expect(await sessions.endAll(as(ada), bo.id)).toBe(1);
      expect(await sessions.authenticate(laptop.token)).toBeNull();
    });

    it("ends all sessions when the account is locked, and refuses them while it is", async () => {
      const { token } = await sessions.start(bo, here);
      await accounts.lock(as(ada), bo.id);
      expect(await sessions.authenticate(token)).toBeNull();
      expect(await store.sessions.listByAccount(bo.id)).toEqual([]);
    });

    it("cleans up ended sessions", async () => {
      await sessions.start(bo, here);
      now += 8 * DAY;
      await sessions.start(ada, here);
      expect(await sessions.cleanUp()).toBe(1);
    });
  });
});

describe("shortenAddress", () => {
  it("cuts IPv4 to /24 and IPv6 to /48", () => {
    expect(shortenAddress("198.51.100.23")).toBe("198.51.100.0/24");
    expect(shortenAddress("::ffff:198.51.100.23")).toBe("198.51.100.0/24");
    expect(shortenAddress("2001:0db8:00ab:1:2:3:4:5")).toBe("2001:db8:ab::/48");
    expect(shortenAddress("::1")).toBe("0:0:0::/48");
    expect(shortenAddress("")).toBe("unknown");
  });
});
