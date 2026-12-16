import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor, SignedInAs, isAdmin, requireFresh } from "../accounts/accounts.js";
import { AdminAreas } from "../accounts/admin-areas.js";
import { AdminMode } from "../admin-mode/admin-mode.js";
import { ApiKeys } from "../api-keys/api-keys.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import { OAuthServer } from "../oauth/server.js";
import { Passkeys } from "../passkeys/passkeys.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Session, Store } from "../store/types.js";
import { SignInGuard } from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { SIGN_IN_AS_KIND, SIGN_IN_AS_PREFIX, Sessions } from "./sessions.js";
import { SignInAs } from "./sign-in-as.js";
import { PasswordSignIn } from "./signin.js";

const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "test" };
const HOUR = 60 * 60 * 1000;

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe.each(stores)("%s store: sign in as another person (#347)", (_name, open) => {
  let now: number;
  let store: Store;
  let done: () => void;
  let log: AuditLog;
  let accounts: Accounts;
  let sessions: Sessions;
  let passwords: PasswordSignIn;
  let factor: SecondFactor;
  let areas: AdminAreas;
  let signInAs: SignInAs;
  let ada: Account;
  let cy: Account;
  let bo: Account;
  let adaSession: Session;

  const actorOf = (account: Account, session: Session, fresh = true): Actor => ({
    account,
    via: "session",
    viaId: session.id,
    fresh,
  });
  /** The actor of a session as `sessionOf` makes it. */
  const actorFor = async (token: string): Promise<Actor | null> => {
    const found = await sessions.authenticate(token);
    if (!found) return null;
    return {
      account: found.account,
      via: "session",
      viaId: found.session.id,
      ...(found.signedInBy
        ? { fresh: false, signedInBy: found.signedInBy }
        : { fresh: sessions.isFresh(found.session) }),
    };
  };

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    ({ store, done } = open(clock));
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    sessions = new Sessions(store, log, clock);
    passwords = new PasswordSignIn(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    areas = new AdminAreas(store, log, clock);
    signInAs = new SignInAs({ store, log, clock, sessions, adminAreas: areas });
    accounts.onAccessEnded((id) => sessions.endAccount(id));
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    cy = await accounts.create(system, { email: "cy@example.org", name: "Cy", role: "admin" });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    adaSession = (await sessions.start(ada, context)).session;
  });
  afterEach(() => done());

  const start = () => signInAs.start(actorOf(ada, adaSession), bo.id, context, "/workbench/users");

  it("starts a session of the person beside the admin's own, logged and with a notice", async () => {
    const { token, session } = await start();
    expect(token.startsWith(SIGN_IN_AS_PREFIX)).toBe(true);
    expect(session.accountId).toBe(bo.id);
    expect(session.freshUntil).toBeNull();
    expect(session.expiresAt).toBe(now + HOUR);
    const found = await sessions.authenticate(token);
    expect(found?.account.id).toBe(bo.id);
    expect(found?.signedInBy).toEqual({ id: ada.id, name: "Ada" });
    // The admin's own session stays.
    expect(await store.sessions.get(adaSession.id)).not.toBeNull();
    const [entry] = await log.read(ada, { action: "signin.as" });
    expect(entry).toMatchObject({ actor: ada.id, target: bo.id, viaId: adaSession.id });
    expect(await signInAs.unseen(bo.id)).toEqual([{ at: now, by: "Ada", seen: false }]);
  });

  it("is refused without a fresh sign-in, for admins, oneself, locked accounts and partial admins", async () => {
    await expect(
      signInAs.start(actorOf(ada, adaSession, false), bo.id, context),
    ).rejects.toBeInstanceOf(NotFresh);
    await expect(signInAs.start(actorOf(ada, adaSession), cy.id, context)).rejects.toMatchObject({
      message: "sign-in-as-admin",
    });
    await expect(signInAs.start(actorOf(ada, adaSession), ada.id, context)).rejects.toMatchObject({
      code: "self",
    });
    await expect(signInAs.start(actorOf(ada, adaSession), "nobody", context)).rejects.toMatchObject(
      { code: "not-found" },
    );
    const cySession = (await sessions.start(cy, context)).session;
    await areas.set(actorOf(ada, adaSession), cy.id, ["backup"]);
    await expect(signInAs.start(actorOf(cy, cySession), bo.id, context)).rejects.toMatchObject({
      message: "full-admin",
    });
    await accounts.lock(actorOf(ada, adaSession), bo.id);
    await expect(signInAs.start(actorOf(ada, adaSession), bo.id, context)).rejects.toBeInstanceOf(
      Refused,
    );
  });

  it("can never start through an AI connection, an API key or a person", async () => {
    for (const via of ["connection", "api"] as const) {
      await expect(
        signInAs.start({ account: ada, via, viaId: "x", fresh: true }, bo.id, context),
      ).rejects.toBeInstanceOf(Forbidden);
    }
    const boSession = (await sessions.start(bo, context)).session;
    await expect(signInAs.start(actorOf(bo, boSession), ada.id, context)).rejects.toBeInstanceOf(
      Forbidden,
    );
  });

  it("cannot be chained: a session signed in as someone has no admin rights", async () => {
    const { token } = await start();
    const actor = (await actorFor(token))!;
    expect(isAdmin(actor)).toBe(false);
    expect(() => requireFresh(actor)).toThrow(SignedInAs);
    const dee = await accounts.create(system, { email: "dee@example.org", name: "Dee" });
    await expect(signInAs.start(actor, dee.id, context)).rejects.toBeInstanceOf(Forbidden);
    await expect(accounts.list(actor)).rejects.toBeInstanceOf(Forbidden);
    const session = (await sessions.authenticate(token))!.session;
    await expect(sessions.markFresh(session)).rejects.toBeInstanceOf(SignedInAs);
  });

  it("refuses everything sensitive with a plain reason", async () => {
    const { token } = await start();
    const actor = (await actorFor(token))!;
    const clock = () => now;
    await passwords.setPassword(system, bo.id, "demo-password-bo");
    await expect(
      passwords.setPassword(actor, bo.id, "a new demo password", "demo-password-bo"),
    ).rejects.toBeInstanceOf(SignedInAs);
    await expect(
      passwords.changeOwnEmail(actor, "bo2@example.org", "demo-password-bo"),
    ).rejects.toBeInstanceOf(SignedInAs);
    await expect(factor.begin(actor)).rejects.toBeInstanceOf(SignedInAs);
    await expect(factor.confirm(actor, "123456")).rejects.toBeInstanceOf(SignedInAs);
    await expect(factor.renewRecoveryCodes(actor)).rejects.toBeInstanceOf(SignedInAs);
    await expect(factor.remove(actor, bo.id)).rejects.toBeInstanceOf(SignedInAs);
    const keys = new ApiKeys({ store, clock });
    await expect(keys.list(actor)).rejects.toBeInstanceOf(SignedInAs);
    await expect(keys.create(actor, { name: "Scanner", level: "read" })).rejects.toBeInstanceOf(
      SignedInAs,
    );
    const passkeys = new Passkeys({
      store,
      log,
      clock,
      name: "Demo",
      secondFactor: factor,
      guard: new SignInGuard(store, log, clock),
      sessions,
    });
    await expect(passkeys.list(actor, bo.id, "https://demo.example")).rejects.toBeInstanceOf(
      SignedInAs,
    );
    await expect(passkeys.beginRegistration(actor, "https://demo.example")).rejects.toBeInstanceOf(
      SignedInAs,
    );
    const oauth = new OAuthServer(store, log, { issuer: "https://demo.example", clock });
    await expect(oauth.connections(actor)).rejects.toBeInstanceOf(SignedInAs);
    await expect(oauth.disconnect(actor, "grant")).rejects.toBeInstanceOf(SignedInAs);
    await expect(oauth.request(actor, "request")).rejects.toBeInstanceOf(SignedInAs);
    const mode = new AdminMode({ short: store.short, accounts: store.accounts, log, clock });
    expect((await mode.status(actor)).may).toBe(false);
    await expect(mode.switchOn(actor)).rejects.toBeInstanceOf(Forbidden);
    await expect(areas.set(actor, cy.id, null)).rejects.toBeInstanceOf(Forbidden);
  });

  it("names both people in every log entry of such a session", async () => {
    const { token } = await start();
    const actor = (await actorFor(token))!;
    await accounts.update(actor, bo.id, { name: "Bo Demo" });
    const [entry] = await log.read(ada, { action: "account.update" });
    expect(entry).toMatchObject({ actor: bo.id, details: { signedInBy: ada.id } });
    // Ordinary sessions stay as they were.
    await accounts.update(actorOf(ada, adaSession), ada.id, { name: "Ada Demo" });
    const [own] = await log.read(ada, { action: "account.update" });
    expect(own!.details).not.toHaveProperty("signedInBy");
  });

  it("ends after an hour, when the admin's session ends, or the admin is locked or deleted", async () => {
    let { token } = await start();
    now += HOUR;
    expect(await sessions.authenticate(token)).toBeNull();

    now += 1000;
    ({ token } = await start());
    await sessions.end(actorOf(ada, adaSession), adaSession.id);
    expect(await sessions.authenticate(token)).toBeNull();

    adaSession = (await sessions.start(ada, context)).session;
    ({ token } = await start());
    const cySession = (await sessions.start(cy, context)).session;
    await accounts.lock(actorOf(cy, cySession), ada.id);
    expect(await sessions.authenticate(token)).toBeNull();
    expect(await store.short.list(SIGN_IN_AS_KIND)).toEqual([]);
  });

  it("ends when the admin loses full administration or the person becomes an admin", async () => {
    const cySession = (await sessions.start(cy, context)).session;
    let { token } = await start();
    await areas.set(actorOf(cy, cySession), ada.id, ["backup"]);
    expect(await sessions.authenticate(token)).toBeNull();
    await areas.set(actorOf(cy, cySession), ada.id, null);

    ({ token } = await start());
    await accounts.update(actorOf(cy, cySession), bo.id, { role: "admin" });
    expect(await sessions.authenticate(token)).toBeNull();
  });

  it("fails closed when the record of such a session is gone", async () => {
    const { token, session } = await start();
    await store.short.delete(SIGN_IN_AS_KIND, session.id);
    expect(await sessions.authenticate(token)).toBeNull();
    expect(await store.sessions.get(session.id)).toBeNull();
  });

  it("goes back to the admin's own session and logs the end", async () => {
    const { session } = await start();
    now += 5 * 60_000;
    const back = await signInAs.back(session);
    expect(back).toEqual({
      adminSession: expect.objectContaining({ id: adaSession.id }),
      back: "/workbench/users",
    });
    expect(await store.sessions.get(session.id)).toBeNull();
    const [entry] = await log.read(ada, { action: "signin.as.end" });
    expect(entry).toMatchObject({ actor: ada.id, target: bo.id, details: { minutes: 5 } });
    // An ordinary session has nothing to go back to.
    expect(await signInAs.back(adaSession)).toBeNull();
  });

  it("keeps the notice until the person has seen it, never cleared by the admin", async () => {
    const { token } = await start();
    const actor = (await actorFor(token))!;
    await signInAs.markSeen(actor, bo.id);
    expect(await signInAs.unseen(bo.id)).toHaveLength(1);
    const boSession = (await sessions.start(bo, context)).session;
    await signInAs.markSeen(actorOf(bo, boSession), bo.id);
    expect(await signInAs.unseen(bo.id)).toEqual([]);
    expect(await signInAs.notices(bo.id)).toEqual([{ at: now, by: "Ada", seen: true }]);
  });
});
