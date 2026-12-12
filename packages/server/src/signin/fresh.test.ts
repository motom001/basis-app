import { randomBytes } from "node:crypto";
import { Accounts, type Actor, requireFresh } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Session, Store } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import { Blocked, SignInGuard } from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { PasswordSignIn } from "./signin.js";
import { fromBase32, stepAt, totp } from "./totp.js";

const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "test" };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("fresh sign-in before sensitive actions (#42)", () => {
  let now: number;
  let store: Store;
  let accounts: Accounts;
  let password: PasswordSignIn;
  let sessions: Sessions;
  let factor: SecondFactor;
  let flow: SignInFlow;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    password = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      factor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    await password.setPassword(system, ada.id, "demo-password-ada");
    await password.setPassword(system, bo.id, "demo-password-bo");
  });

  const actorOf = (account: Account, session: Session): Actor => ({
    account,
    via: "session",
    viaId: session.id,
    fresh: sessions.isFresh(session),
  });
  const reload = async (s: Session) => (await store.sessions.get(s.id))!;

  it("lets the app and a fresh session through, nothing else", () => {
    expect(() => requireFresh(system)).not.toThrow();
    expect(() => requireFresh({ account: null, via: "rescue", viaId: null })).not.toThrow();
    expect(() =>
      requireFresh({ account: ada, via: "session", viaId: "s", fresh: true }),
    ).not.toThrow();
    expect(() => requireFresh({ account: ada, via: "session", viaId: "s" })).toThrow(NotFresh);
    expect(() =>
      requireFresh({ account: ada, via: "connection", viaId: "g", fresh: true }),
    ).toThrow(NotFresh);
  });

  it("counts a sign-in as fresh for ten minutes", async () => {
    const { session } = await sessions.start(ada, context);
    expect(sessions.isFresh(session)).toBe(true);
    now += 10 * 60_000;
    expect(sessions.isFresh(session)).toBe(false);
    await expect(factor.begin(actorOf(ada, session))).rejects.toBeInstanceOf(NotFresh);
    await expect(
      accounts.update(actorOf(ada, session), bo.id, { role: "admin" }),
    ).rejects.toBeInstanceOf(NotFresh);
    await expect(
      accounts.create(actorOf(ada, session), {
        email: "cy@example.org",
        name: "Cy",
        role: "admin",
      }),
    ).rejects.toBeInstanceOf(NotFresh);
    await expect(
      factor.setRequirement(actorOf(ada, session), { admin: true }),
    ).rejects.toBeInstanceOf(NotFresh);
    // Ordinary changes do not ask.
    await accounts.update(actorOf(ada, session), bo.id, { name: "Bo Two" });
    await accounts.create(actorOf(ada, session), { email: "cy@example.org", name: "Cy" });
  });

  it("confirms with the password again and counts wrong attempts", async () => {
    const { session } = await sessions.start(bo, context);
    now += 11 * 60_000;
    expect(await flow.confirmFresh(session, "wrong password", "", context)).toBe(false);
    expect(sessions.isFresh(await reload(session))).toBe(false);
    expect(await flow.confirmFresh(session, "demo-password-bo", "", context)).toBe(true);
    expect(sessions.isFresh(await reload(session))).toBe(true);
    const entries = await store.log.query({ action: "signin.fresh" });
    expect(entries.map((e) => e.result)).toEqual(["ok", "refused"]);

    for (let i = 0; i < 20; i++) {
      try {
        await flow.confirmFresh(session, "wrong password", "", context);
      } catch (error) {
        expect(error).toBeInstanceOf(Blocked);
        return;
      }
    }
    throw new Error("never blocked");
  });

  it("asks for the code too when a second factor is set up", async () => {
    const { session } = await sessions.start(bo, context);
    const setup = await factor.begin(actorOf(bo, session));
    const secret = fromBase32(setup.secret);
    await factor.confirm(actorOf(bo, session), totp(secret, stepAt(now)));
    now += 11 * 60_000;
    expect(await flow.needsCode(bo.id)).toBe(true);
    expect(await flow.confirmFresh(session, "demo-password-bo", "", context)).toBe(false);
    expect(
      await flow.confirmFresh(session, "demo-password-bo", totp(secret, stepAt(now)), context),
    ).toBe(true);
  });

  it("ends the fresh state of the other sessions after a change", async () => {
    const one = (await sessions.start(bo, context)).session;
    const two = (await sessions.start(bo, context)).session;

    await password.setPassword(
      actorOf(bo, one),
      bo.id,
      "bo has a new password",
      "demo-password-bo",
    );
    expect(sessions.isFresh(await reload(one))).toBe(true);
    expect(sessions.isFresh(await reload(two))).toBe(false);

    await sessions.markFresh(two);
    await factor.begin(actorOf(bo, two));
    const setup = await factor.begin(actorOf(bo, two));
    await factor.confirm(actorOf(bo, two), totp(fromBase32(setup.secret), stepAt(now)));
    expect(sessions.isFresh(await reload(one))).toBe(false);
    expect(sessions.isFresh(await reload(two))).toBe(true);

    await sessions.markFresh(one);
    const admin = (await sessions.start(ada, context)).session;
    await accounts.update(actorOf(ada, admin), bo.id, { role: "admin" });
    expect(sessions.isFresh(await reload(one))).toBe(false);
    expect(sessions.isFresh(await reload(two))).toBe(false);
    expect(sessions.isFresh(await reload(admin))).toBe(true);
  });
});
