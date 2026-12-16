import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { accountRoutes } from "../account/routes.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { OAuthServer } from "../oauth/server.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { PasswordLinks } from "../signin/links.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { SignInAs } from "../signin/sign-in-as.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { pageRoutes, sessionOf } from "./routes.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("sign in as another person: pages and routes (#347)", () => {
  let now: number;
  let store: Store;
  let log: AuditLog;
  let handle: (req: Request) => Promise<Response | null>;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const passwords = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    const secondFactor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    const flow = new SignInFlow(
      store,
      log,
      clock,
      passwords,
      secondFactor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    const oauth = new OAuthServer(store, log, { issuer: SITE, clock, pairing: "open" });
    const links = new PasswordLinks({ store, log, clock, passwords, publicUrl: SITE });
    const signInAs = new SignInAs({ store, log, clock, sessions });
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo", locale: "de" });
    await passwords.setPassword(system, ada.id, "demo-password-ada");
    await passwords.setPassword(system, bo.id, "demo-password-bo");
    const pages = pageRoutes({
      site: "Demo",
      flow,
      sessions,
      oauth,
      links,
      signInAs,
      home: "/start",
      account: { accounts, passwords, secondFactor },
    });
    const api = accountRoutes({
      store,
      accounts,
      passwords,
      sessions,
      secondFactor,
      oauth,
      links,
      signInAs,
      authenticate: async (req) => (await sessionOf(sessions, req, info))?.actor ?? null,
    });
    const all = chain(pages, async (req) => (await api(req)) ?? null);
    handle = (req) => all(req, info);
  });

  const get = (path: string, cookie?: string) =>
    handle(new Request(SITE + path, { headers: cookie ? { cookie } : {} }));
  const post = (path: string, form: Record<string, string>, cookie?: string) =>
    handle(
      new Request(SITE + path, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
          ...(cookie ? { cookie } : {}),
        },
        body: new URLSearchParams(form).toString(),
      }),
    );
  const cookies = (res: Response) =>
    Object.fromEntries(
      res.headers.getSetCookie().map((c) => {
        const [pair = ""] = c.split(";");
        const at = pair.indexOf("=");
        return [pair.slice(0, at), pair.slice(at + 1)];
      }),
    );
  const signIn = async (email: string, password: string) => {
    const res = (await post("/signin", { email, password, next: "/start" }))!;
    expect(res.status).toBe(303);
    return { res, token: cookies(res)["__Host-bas_session"]! };
  };
  const start = async () => {
    const { token: admin } = await signIn("ada@example.org", "demo-password-ada");
    const res = (await post(
      "/signin/as",
      { account: bo.id, next: "/admin/accounts" },
      `__Host-bas_session=${admin}`,
    ))!;
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/start");
    const set = cookies(res);
    expect(set["__Host-bas_session"]).toMatch(/^bas_as_/u);
    // The admin's own cookie waits in the second one.
    expect(set["__Host-bas_session_back"]).toBe(admin);
    const both = `__Host-bas_session=${set["__Host-bas_session"]}; __Host-bas_session_back=${admin}`;
    return { admin, both };
  };

  it("offers it in the account list for people, never for admins", async () => {
    const { token } = await signIn("ada@example.org", "demo-password-ada");
    const page = await (await get("/admin/accounts", `__Host-bas_session=${token}`))!.text();
    expect(page).toContain('action="/signin/as"');
    expect(page).toContain("Sign in as Bo Demo");
    expect(page).not.toContain("Sign in as Ada Demo");
  });

  it("shows the bar on every page and refuses what is sensitive", async () => {
    const { both } = await start();
    const account = (await get("/account", both))!;
    const html = await account.text();
    expect(html).toContain('<div class="bas-as" role="status">');
    expect(html).toContain("Angemeldet als Bo Demo");
    expect(html).toContain('action="/signin/back"');
    const apps = await (await get("/account/apps", both))!.text();
    expect(apps).toContain("Angemeldet als Bo Demo");
    expect(apps).toContain("Nicht, solange du als eine andere Person angemeldet bist.");
    const fresh = (await post("/signin/fresh", { password: "demo-password-bo" }, both))!;
    expect(fresh.status).toBe(403);
    expect(await fresh.text()).toContain("Angemeldet als Bo Demo");
    const password = (await post(
      "/account",
      {
        action: "password",
        current: "demo-password-bo",
        password: "a brand new demo password",
        repeat: "a brand new demo password",
      },
      both,
    ))!;
    expect(await password.text()).toContain("Nicht, solange du als eine andere Person");
  });

  it("names the admin in the JSON of the account, and refuses the admin routes", async () => {
    const { both } = await start();
    const me = (await (await get("/api/account", both))!.json()) as Record<string, unknown>;
    expect(me.signedInAs).toEqual({ by: "Ada Demo", since: now, until: now + 60 * 60 * 1000 });
    expect(me.signInAsNotices).toEqual([]);
    const list = (await get("/api/accounts", both))!;
    expect(list.status).toBe(403);
    expect(await list.json()).toMatchObject({ code: "signed-in-as" });
    const password = (await handle(
      new Request(`${SITE}/api/account/password`, {
        method: "POST",
        headers: { cookie: both, "content-type": "application/json" },
        body: JSON.stringify({
          current: "demo-password-bo",
          password: "a brand new demo password",
        }),
      }),
    ))!;
    expect(password.status).toBe(403);
    expect(await password.json()).toMatchObject({ code: "signed-in-as" });
  });

  it("goes back to the admin's own session", async () => {
    const { admin, both } = await start();
    const res = (await post("/signin/back", {}, both))!;
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/admin/accounts");
    const set = cookies(res);
    expect(set["__Host-bas_session"]).toBe(admin);
    expect(set["__Host-bas_session_back"]).toBe("");
    const page = await (await get("/account", `__Host-bas_session=${admin}`))!.text();
    expect(page).not.toContain("bas-as");
    // The session signed in as Bo is gone.
    expect((await get("/account", both))!.status).toBe(303);
    const [end] = await log.read(ada, { action: "signin.as.end" });
    expect(end).toMatchObject({ actor: ada.id, target: bo.id });
  });

  it("signs the admin out too when signing out of such a session", async () => {
    const { admin, both } = await start();
    const res = (await post("/signout", {}, both))!;
    expect(cookies(res)["__Host-bas_session_back"]).toBe("");
    expect((await get("/account", `__Host-bas_session=${admin}`))!.status).toBe(303);
  });

  it("needs a fresh sign-in and a full admin", async () => {
    const { token } = await signIn("ada@example.org", "demo-password-ada");
    now += 11 * 60_000;
    const stale = (await post(
      "/signin/as",
      { account: bo.id, next: "/admin/accounts" },
      `__Host-bas_session=${token}`,
    ))!;
    expect(stale.headers.get("location")).toBe("/signin/fresh?next=%2Fadmin%2Faccounts");
    const { token: person } = await signIn("bo@example.org", "demo-password-bo");
    const refused = (await post(
      "/signin/as",
      { account: ada.id },
      `__Host-bas_session=${person}`,
    ))!;
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("Als diese Person anmelden hat nicht geklappt.");
  });

  it("tells the person at the next sign-in, until they confirm it", async () => {
    const { both } = await start();
    // The admin cannot clear the notice.
    await post("/account/notices", { next: "/start" }, both);
    const { res, token } = await signIn("bo@example.org", "demo-password-bo");
    expect(res.headers.get("location")).toBe("/account/notices?next=%2Fstart");
    const page = await (await get(
      "/account/notices?next=%2Fstart",
      `__Host-bas_session=${token}`,
    ))!.text();
    expect(page).toContain("Ein Admin war als du angemeldet");
    expect(page).toMatch(/Ada Demo war am .+ als du angemeldet\./u);
    const me = (await (await get("/api/account", `__Host-bas_session=${token}`))!.json()) as {
      signedInAs: unknown;
      signInAsNotices: unknown[];
    };
    expect(me.signedInAs).toBeNull();
    expect(me.signInAsNotices).toHaveLength(1);
    await post("/account/notices", { next: "/start" }, `__Host-bas_session=${token}`);
    const again = await signIn("bo@example.org", "demo-password-bo");
    expect(again.res.headers.get("location")).toBe("/start");
  });
});
