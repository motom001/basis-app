import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { LogRetention } from "../log/retention.js";
import { logRoutes } from "../log/routes.js";
import { OAuthServer } from "../oauth/server.js";
import { PasswordLinks } from "../signin/links.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { accountRoutes } from "./routes.js";

const SITE = "https://demo.example";
const system: Actor = { account: null, via: "system", viaId: null };
const context = { address: "198.51.100.7", userAgent: "Demo browser" };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("account and log routes (#28, #27)", () => {
  let now: number;
  let store: Store;
  let accounts: Accounts;
  let password: PasswordSignIn;
  let sessions: Sessions;
  let factor: SecondFactor;
  let retention: LogRetention;
  let ada: Account;
  let bo: Account;
  /** The actor of each token, as `sessionOf` would build it. */
  let handle: (path: string, init?: RequestInit & { as?: string }) => Promise<Response>;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    password = new PasswordSignIn(store, log, clock);
    sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    retention = new LogRetention(store, log, clock);
    const oauth = new OAuthServer(store, log, { issuer: SITE, clock });
    const links = new PasswordLinks({ store, log, clock, passwords: password, publicUrl: SITE });
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    await password.setPassword(system, ada.id, "demo-password-ada");
    await password.setPassword(system, bo.id, "demo-password-bo");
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
      passwords: password,
      sessions,
      secondFactor: factor,
      oauth,
      links,
      authenticate,
    });
    const logs = logRoutes({ log, retention, authenticate });
    handle = async (path, init = {}) => {
      const { as, ...rest } = init;
      const headers = new Headers(rest.headers);
      if (as) headers.set("x-token", as);
      if (rest.body) headers.set("content-type", "application/json");
      const req = new Request(SITE + path, { ...rest, headers });
      return (await routes(req)) ?? (await logs(req)) ?? new Response(null, { status: 599 });
    };
  });

  const signIn = async (account: Account) => (await sessions.start(account, context)).token;
  const send = (method: string, body: unknown = {}) => ({ method, body: JSON.stringify(body) });

  it("needs a session and JSON for changes", async () => {
    const out = await handle("/api/account");
    expect(out.status).toBe(401);
    // The marker the browser follows to the sign-in page (#183).
    expect(out.headers.get("x-sign-in")).toBe("/signin");
    const bo1 = await signIn(bo);
    const form = await handle("/api/account", {
      method: "PATCH",
      as: bo1,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(form.status).toBe(415);
    expect((await handle("/api/elsewhere", { as: bo1 })).status).toBe(599);
  });

  it("lets a person change their profile, e-mail and password; other sessions end", async () => {
    const one = await signIn(bo);
    const two = await signIn(bo);
    const me = (await (await handle("/api/account", { as: one })).json()) as Record<
      string,
      unknown
    >;
    expect(me).toMatchObject({ hasPassword: true, secondFactor: { enabled: false }, fresh: true });

    const renamed = await handle("/api/account", {
      ...send("PATCH", { name: "Bo Two", locale: "de" }),
      as: one,
    });
    expect(((await renamed.json()) as { account: Account }).account.name).toBe("Bo Two");

    const wrong = await handle("/api/account/email", {
      ...send("POST", { email: "bo2@example.org", password: "nope" }),
      as: one,
    });
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toEqual({
      code: "forbidden",
      error: "Das aktuelle Passwort stimmt nicht.",
    });
    const taken = await handle("/api/account/email", {
      ...send("POST", { email: "ada@example.org", password: "demo-password-bo" }),
      as: one,
    });
    expect(taken.status).toBe(409);

    const weak = await handle("/api/account/password", {
      ...send("POST", { current: "demo-password-bo", password: "short" }),
      as: one,
    });
    expect(await weak.json()).toMatchObject({ code: "password-too-short" });
    const changed = await handle("/api/account/password", {
      ...send("POST", { current: "demo-password-bo", password: "bo has a new password" }),
      as: one,
    });
    expect(await changed.json()).toEqual({ ended: 1 });
    expect((await handle("/api/account", { as: two })).status).toBe(401);
  });

  it("lists and ends sessions without showing token hashes", async () => {
    const one = await signIn(bo);
    const two = await signIn(bo);
    const list = (await (await handle("/api/account/sessions", { as: one })).json()) as {
      sessions: { id: string; current: boolean; userAgent: string }[];
    };
    expect(list.sessions).toHaveLength(2);
    expect(JSON.stringify(list)).not.toContain("tokenHash");
    const other = list.sessions.find((s) => !s.current)!;
    expect(other.userAgent).toBe("Demo browser");
    expect(
      (await handle(`/api/account/sessions/${other.id}`, { method: "DELETE", as: one })).status,
    ).toBe(204);
    expect((await handle("/api/account", { as: two })).status).toBe(401);
    // Someone else's session is "not found".
    const adaSession = (await sessions.start(ada, context)).session.id;
    expect(
      (await handle(`/api/account/sessions/${adaSession}`, { method: "DELETE", as: one })).status,
    ).toBe(404);
  });

  it("sets up the second factor with a fresh sign-in", async () => {
    const one = await signIn(bo);
    const begun = (await (
      await handle("/api/account/second-factor", { ...send("POST"), as: one })
    ).json()) as {
      secret: string;
      qrSvg: string;
    };
    expect(begun.qrSvg).toContain("<svg");
    const bad = await handle("/api/account/second-factor/confirm", {
      ...send("POST", { code: "000000" }),
      as: one,
    });
    expect(await bad.json()).toMatchObject({ code: "invalid", error: "This code is not right." });
    const ok = await handle("/api/account/second-factor/confirm", {
      ...send("POST", { code: totp(fromBase32(begun.secret), stepAt(now)) }),
      as: one,
    });
    expect(((await ok.json()) as { recoveryCodes: string[] }).recoveryCodes).toHaveLength(10);
    now += 11 * 60_000;
    const stale = await handle("/api/account/second-factor", { method: "DELETE", as: one });
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ code: "not-fresh" });
  });

  it("lets admins require a second factor per role, with a fresh sign-in (#300)", async () => {
    const path = "/api/account/second-factor/requirement";
    const boToken = await signIn(bo);
    expect((await handle(path, { as: boToken })).status).toBe(403);
    const adaToken = await signIn(ada);
    expect(await (await handle(path, { as: adaToken })).json()).toEqual({
      requirement: { admin: false, person: false },
      own: false,
    });
    const on = await handle(path, { as: adaToken, ...send("PUT", { admin: true }) });
    expect(await on.json()).toEqual({ requirement: { admin: true, person: false } });
    expect((await handle(path, { as: boToken, ...send("PUT", { person: true }) })).status).toBe(
      403,
    );
    now += 60 * 60 * 1000; // the sign-in is no longer fresh
    const stale = await handle(path, { as: adaToken, ...send("PUT", { person: true }) });
    expect(stale.status).toBe(403);
    expect(((await stale.json()) as { code: string }).code).toBe("not-fresh");
    expect(await factor.requirement()).toEqual({ admin: true, person: false });
  });

  it("keeps one's own picture and gives it to nobody else (#578)", async () => {
    const as = await signIn(bo);
    const about = async () =>
      ((await (await handle("/api/account", { as })).json()) as { picture: string | null }).picture;
    // The smallest PNG: one see-through pixel.
    const pixel =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    expect(await about()).toBeNull();
    expect((await handle("/api/account/picture", { as })).status).toBe(404);
    const saved = await handle("/api/account/picture", { ...send("PUT", { picture: pixel }), as });
    expect(saved.status).toBe(200);
    const address = (await about())!;
    expect(address).toMatch(/^\/api\/account\/picture\?v=/u);
    const image = await handle(address, { as });
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await image.arrayBuffer()).toString("base64")).toBe(pixel);
    expect((await handle(address)).status).toBe(401);
    expect((await handle(address, { as: await signIn(ada) })).status).toBe(404);

    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64");
    const refused = await handle("/api/account/picture", { ...send("PUT", { picture: svg }), as });
    expect(refused.status).toBe(400);
    const large = { picture: Buffer.alloc(600 * 1024).toString("base64") };
    expect((await handle("/api/account/picture", { ...send("PUT", large), as })).status).toBe(400);
    expect(await about()).toBe(address);

    expect((await handle("/api/account/picture", { method: "DELETE", as })).status).toBe(204);
    expect(await about()).toBeNull();
    // It goes with the account.
    await handle("/api/account/picture", { ...send("PUT", { picture: pixel }), as });
    await accounts.delete(system, bo.id, { force: true });
    expect(await store.settings.get(`account.picture.${bo.id}`)).toBeNull();
  });

  it("lets admins manage accounts, and nobody else", async () => {
    const admin = await signIn(ada);
    const person = await signIn(bo);
    expect((await handle("/api/accounts", { as: person })).status).toBe(403);
    const created = await handle("/api/accounts", {
      ...send("POST", { email: "cy@example.org", name: "Cy" }),
      as: admin,
    });
    expect(created.status).toBe(201);
    const { account, link } = (await created.json()) as {
      account: { id: string; hasPassword: boolean };
      link: { sent: boolean; purpose: string; link: string };
    };
    expect(account.hasPassword).toBe(false);
    expect(link).toMatchObject({ sent: false, purpose: "invite" });
    const list = (await (await handle("/api/accounts", { as: admin })).json()) as {
      accounts: { email: string; openLink: unknown }[];
    };
    expect(list.accounts.map((a) => a.email)).toEqual(
      expect.arrayContaining(["ada@example.org", "bo@example.org", "cy@example.org"]),
    );
    expect(list.accounts.find((a) => a.email === "cy@example.org")!.openLink).not.toBeNull();

    expect(
      await (await handle(`/api/accounts/${ada.id}/lock`, { ...send("POST"), as: admin })).json(),
    ).toMatchObject({
      code: "self",
    });
    const locked = await handle(`/api/accounts/${bo.id}/lock`, { ...send("POST"), as: admin });
    expect(((await locked.json()) as { account: Account }).account.locked).toBe(true);
    expect((await handle("/api/account", { as: person })).status).toBe(401);
    await handle(`/api/accounts/${bo.id}/unlock`, { ...send("POST"), as: admin });
    const promote = await handle(`/api/accounts/${bo.id}`, {
      ...send("PATCH", { role: "admin" }),
      as: admin,
    });
    expect(((await promote.json()) as { account: Account }).account.role).toBe("admin");
    expect(
      (await handle(`/api/accounts/${account.id}`, { method: "DELETE", as: admin })).status,
    ).toBe(204);
  });

  it("shows the log: everything to admins, own entries to everyone else; retention with a fresh sign-in", async () => {
    const admin = await signIn(ada);
    const person = await signIn(bo);
    await handle("/api/account", { ...send("PATCH", { name: "Bo Two" }), as: person });
    const mine = (await (await handle("/api/log", { as: person })).json()) as {
      entries: { actor: string }[];
      mine: boolean;
    };
    expect(mine.mine).toBe(true);
    expect(mine.entries.every((e) => e.actor === bo.id)).toBe(true);
    const all = (await (
      await handle("/api/log?action=account.&limit=5", { as: admin })
    ).json()) as {
      entries: { action: string }[];
    };
    expect(all.entries.length).toBeGreaterThan(1);
    expect(all.entries.every((e) => e.action.startsWith("account."))).toBe(true);
    expect((await handle("/api/log/verify", { as: person })).status).toBe(403);
    expect(await (await handle("/api/log/verify", { as: admin })).json()).toEqual({
      ok: true,
      brokenAt: null,
    });

    expect(
      await (await handle("/api/log/retention", { ...send("PUT", { days: 5 }), as: admin })).json(),
    ).toMatchObject({
      code: "invalid",
    });
    expect(
      await (
        await handle("/api/log/retention", { ...send("PUT", { days: 30 }), as: admin })
      ).json(),
    ).toEqual({
      days: 30,
    });
    now += 31 * 24 * 3600_000;
    const removed = await retention.run();
    expect(removed).toBeGreaterThan(0);
    const later = await signIn(ada);
    const left = (await (await handle("/api/log?action=log.", { as: later })).json()) as {
      entries: { action: string; details: { removed?: number } }[];
    };
    expect(left.entries[0]).toMatchObject({ action: "log.trim", details: { removed } });
    now += 11 * 60_000;
    expect(
      await (
        await handle("/api/log/retention", { ...send("PUT", { days: null }), as: later })
      ).json(),
    ).toMatchObject({
      code: "not-fresh",
    });
  });
});
