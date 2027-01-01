import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AdminAreas } from "../accounts/admin-areas.js";
import { accountRoutes } from "../account/routes.js";
import { chain, type Handler, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { memorySettings, Passkeys } from "../passkeys/passkeys.js";
import { passkeyRoutes } from "../passkeys/routes.js";
import { PENDING_COOKIE } from "../oidc/routes.js";
import { pageRoutes, sessionOf } from "../pages/routes.js";
import { memoryStore } from "../store/memory.js";
import type { Account } from "../store/types.js";
import { SignInFlow } from "./flow.js";
import { SignInGuard } from "./guard.js";
import { setTestParameters } from "./password-hash.js";
import { SecondFactor } from "./second-factor.js";
import { Sessions } from "./sessions.js";
import { SignInAs } from "./sign-in-as.js";
import { PasswordSignIn } from "./signin.js";
import { fromBase32, stepAt, totp } from "./totp.js";

/** An app that does nothing for the requirement itself: it only asks `sessionOf`. */

const SITE = "https://app.example.org";
const PASSWORD = "a made-up password 42";
const system: Actor = { account: null, via: "system", viaId: null };
const ADMIN = "ada@example.org";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const context = { address: info.address, userAgent: "test" };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

async function world(publicUrl: string | null = SITE) {
  let now = 1_800_000_000_000;
  const clock = () => now;
  const store = memoryStore();
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const passwords = new PasswordSignIn(store, log, clock);
  const sessions = new Sessions(store, log, clock);
  const secondFactor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
  const guard = new SignInGuard(store, log, clock);
  const flow = new SignInFlow(store, log, clock, passwords, secondFactor, sessions, guard);
  const passkeys = new Passkeys({
    store,
    log,
    clock,
    name: "Demo",
    publicUrl: () => publicUrl,
    settings: memorySettings(),
    secondFactor,
    guard,
    sessions,
  }).attach(flow);
  const adminAreas = new AdminAreas(store, log, clock);
  const signInAs = new SignInAs({ store, log, clock, sessions, adminAreas });
  const add = async (name: string, role: "admin" | "person") => {
    const account = await accounts.create(system, { email: `${name}@example.org`, name, role });
    await passwords.setPassword(system, account.id, PASSWORD);
    return account;
  };
  const ada = await add("ada", "admin");
  const lea = await add("lea", "admin");
  const bo = await add("bo", "person");
  const full: Actor = { account: ada, via: "session", viaId: "s", fresh: true };
  await adminAreas.set(full, lea.id, ["log"]);

  const account = accountRoutes({
    store,
    accounts,
    passwords,
    sessions,
    secondFactor,
    guard,
    adminAreas,
    clock,
    authenticate: async (request) => (await sessionOf(sessions, request, info))?.actor ?? null,
  });
  const app: Handler = async (request) => {
    if (!new URL(request.url).pathname.startsWith("/data")) return null;
    const me = await sessionOf(sessions, request, info);
    return new Response(me?.account.name ?? "", { status: me ? 200 : 401 });
  };
  const handle = chain(
    passkeyRoutes({ passkeys, flow, sessions, site: "Demo" }),
    pageRoutes({
      site: "Demo",
      flow,
      sessions,
      passkeys: true,
      signInAs,
      account: { accounts, passwords, secondFactor },
    }),
    async (request, at) => (await account(request, at)) ?? null,
    app,
  );
  let cookie = "";
  const call = async (path: string, method = "GET", body?: unknown, json = false) => {
    const response = await handle(
      new Request(`${SITE}${path}`, {
        method,
        headers: {
          cookie,
          origin: SITE,
          ...(method === "GET"
            ? {}
            : { "content-type": json ? "application/json" : "application/x-www-form-urlencoded" }),
        },
        ...(method === "GET"
          ? {}
          : {
              body: json
                ? JSON.stringify(body ?? {})
                : new URLSearchParams((body ?? {}) as Record<string, string>).toString(),
            }),
      }),
      info,
    );
    if (!response) throw new Error(`Nobody answered ${path}`);
    return response;
  };
  const signIn = async (email = ADMIN) => {
    now += 1000;
    cookie = "";
    const response = await call("/signin", "POST", { email, password: PASSWORD, next: "/data" });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    now += 1000;
    return response;
  };
  const addPasskey = (who: Account, rpId = "app.example.org") =>
    store.passkeys.add(
      {
        id: randomBytes(8).toString("hex"),
        accountId: who.id,
        credentialId: randomBytes(8).toString("hex"),
        publicKey: "",
        counter: 0,
        name: "Phone",
        rpId,
        transports: [],
        multiDevice: false,
        createdAt: now,
        lastUsedAt: null,
      },
      20,
    );
  return {
    ...{ ada, lea, bo, full, sessions, secondFactor, passkeys, flow, call, signIn, addPasskey },
    wait: (ms: number) => void (now += ms),
    now: clock,
    setCookie: (value: string) => void (cookie = value),
    status: async (path: string, method?: string, body?: unknown, json?: boolean) =>
      (await call(path, method, body, json)).status,
    to: async (path: string, method?: string, body?: unknown) =>
      (await call(path, method, body)).headers.get("location"),
  };
}

const REQUIRED = "/signin/required?next=%2Fdata";

describe("a required second factor or passkey", () => {
  it.each(["passkeys", "secondFactor"] as const)(
    "closes the app from the next sign-in on until it is there (%s)",
    async (what) => {
      const w = await world();
      await w.signIn();
      await w[what].setRequirement(w.full, { admin: true });
      // Signed in before: goes on, and the page can show a notice.
      expect(await w.status("/data")).toBe(200);
      const needs = what === "passkeys" ? "passkey" : "second-factor";
      expect(await (await w.call("/api/account")).json()).toMatchObject({ setUp: needs });
      expect(await (await w.call(REQUIRED)).text()).toContain("Later");

      await w.signIn();
      expect(await w.status("/data")).toBe(401);
      expect(await w.to("/signin?next=%2Fdata")).toBe(REQUIRED);
      for (const path of [
        "/api/account",
        "/api/account/sessions",
        "/api/account/second-factor/requirement",
        "/api/accounts",
      ])
        expect(await w.status(path), path).toBe(401);
      for (const path of [
        "/api/passkeys/requirement",
        "/api/passkeys/requirement/",
        `/api/passkeys/accounts/${w.bo.id}`,
      ])
        expect(await w.status(path), path).toBe(403);
      for (const path of ["/account", "/admin/accounts", "/account/apps", "/oauth/consent"])
        expect(await w.to(path), path).toBe(`/signin/required?next=${encodeURIComponent(path)}`);
      // Nobody gets around it by signing in as another person.
      expect(await w.to("/signin/as", "POST", { account: w.bo.id })).toMatch(
        /^\/signin\/required/u,
      );
      // What setting it up needs, and out again.
      const page = await (await w.call(REQUIRED)).text();
      expect(page).toContain("/account/passkeys?next=");
      expect(page).not.toContain("Later");
      expect(page.includes("/signin/second-factor?next=")).toBe(what === "secondFactor");
      for (const path of [
        "/account/passkeys",
        "/api/passkeys",
        "/signin/second-factor",
        "/signin/fresh",
      ])
        expect(await w.status(path), path).toBe(200);

      await w.addPasskey(w.ada);
      expect(await w.to(REQUIRED)).toBe("/data");
      expect(await w.status("/data")).toBe(200);
      expect(await w.to("/signout", "POST")).toBe("/signin");
    },
  );

  it("sets up the authenticator app on the way, without script", async () => {
    const w = await world();
    await w.secondFactor.setRequirement(w.full, { person: true });
    await w.signIn("bo@example.org");
    const path = "/signin/second-factor?next=%2Fdata";
    const start = await (await w.call(path, "POST", { action: "begin" })).text();
    const key = /<code class="bas-key">([^<]+)</u.exec(start)![1]!.replaceAll(" ", "");
    const code = totp(fromBase32(key), stepAt(w.now()));
    const codes = await (await w.call(path, "POST", { action: "confirm", code })).text();
    expect(codes).toContain(`href="${REQUIRED}"`);
    expect(await w.to(REQUIRED)).toBe("/data");
    expect(await w.status("/data")).toBe(200);
  });

  it("is switched off on that page only by who looks after the sign-in protection", async () => {
    const w = await world();
    await w.passkeys.setRequirement(w.full, { admin: true, person: true });
    await w.secondFactor.setRequirement(w.full, { admin: true });
    await w.signIn("lea@example.org");
    expect(await (await w.call(REQUIRED)).text()).not.toContain("Switch the requirement off");
    expect(await w.status("/signin/required", "POST", { action: "release" })).toBe(403);
    await w.signIn("bo@example.org");
    expect(await w.status("/signin/required", "POST", { action: "release" })).toBe(403);
    expect(await w.passkeys.requirement()).toEqual({ admin: true, person: true });

    await w.signIn();
    expect(await (await w.call(REQUIRED)).text()).toContain("Switch the requirement off");
    w.wait(11 * 60_000);
    expect(await w.to("/signin/required", "POST", { action: "release", next: "/data" })).toMatch(
      /^\/signin\/fresh\?next=/u,
    );
    await w.signIn();
    await w.call("/signin/required", "POST", { action: "release", next: "/data" });
    expect(await w.passkeys.requirement()).toEqual({ admin: false, person: true });
    expect(await w.secondFactor.requirement()).toEqual({ admin: false, person: false });
    expect(await w.status("/data")).toBe(200);
  });

  it("counts a passkey only for a fixed https address", async () => {
    const w = await world(null);
    await w.secondFactor.setRequirement(w.full, { admin: true });
    await w.addPasskey(w.ada);
    await w.signIn();
    expect(await w.status("/data")).toBe(401);
    const page = await (await w.call(REQUIRED)).text();
    expect(page).not.toContain("/account/passkeys");
    expect(page).toContain("/signin/second-factor");
  });

  it("is changed only with the right to the sign-in protection", async () => {
    const w = await world();
    for (const path of ["/api/passkeys/requirement", "/api/account/second-factor/requirement"]) {
      await w.signIn("lea@example.org");
      expect(await w.status(path)).toBe(403);
      expect(await w.status(path, "PUT", { person: true }, true)).toBe(403);
      await w.signIn();
      expect(await (await w.call(path)).json()).toMatchObject({ own: false });
      expect(await w.status(path, "PUT", { person: true }, true)).toBe(200);
    }
  });

  it("asks for a second factor after a provider too", async () => {
    const w = await world();
    expect(await w.sessions.rules?.secondStep(w.bo)).toBeNull();
    const bo: Actor = { account: w.bo, via: "session", viaId: "s", fresh: true };
    const { secret } = await w.secondFactor.begin(bo);
    const key = fromBase32(secret.replaceAll(" ", ""));
    await w.secondFactor.confirm(bo, totp(key, stepAt(w.now())));
    const pending = (await w.sessions.rules?.secondStep(w.bo)) ?? "";
    w.setCookie(`${PENDING_COOKIE}=${pending}`);
    const form = await (await w.call("/signin/code?next=%2Fdata")).text();
    expect(form).toContain(`value="${pending}"`);
    w.wait(30_000);
    const code = totp(key, stepAt(w.now()));
    const done = await w.call("/signin/code", "POST", { pending, code, next: "/data" });
    expect(done.headers.get("location")).toBe("/data");
    expect(done.headers.get("set-cookie")).toContain("__Host-bas_session=bas_s_");
    w.setCookie("");
    expect(await w.to("/signin/code")).toBe("/signin");
  });

  it("does not hold an admin who is signed in as a person", async () => {
    const w = await world();
    await w.secondFactor.setRequirement(w.full, { person: true });
    const own = await w.sessions.start(w.ada, context);
    w.setCookie(`__Host-bas_session=${own.token}`);
    const as = await w.call("/signin/as", "POST", { account: w.bo.id });
    w.setCookie(as.headers.get("set-cookie")!.split(";")[0]!);
    expect(await (await w.call("/data")).text()).toBe("bo");
    expect(await w.to("/signin/second-factor")).toBe("/");
  });
});
