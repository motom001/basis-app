import { type Actor, Accounts } from "../accounts/accounts.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { pageRoutes } from "../pages/routes.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import type { MaintenanceAnswer } from "./routes.js";
import { createMaintenance } from "./service.js";

const ORIGIN = "http://demo.invalid";
const PASSWORD = "a made-up password 42";
const info: RequestInfo = { address: "192.0.2.7", origin: ORIGIN, https: false };
const system: Actor = { account: null, via: "system", viaId: null };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

async function setup() {
  let now = Date.parse("2026-10-29T10:00:00Z");
  const clock = () => now;
  const store = memoryStore();
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const passwords = new PasswordSignIn(store, log, clock);
  const sessions = new Sessions(store, log, clock);
  const secondFactor = new SecondFactor(store, log, clock, Buffer.alloc(32, 1), "Demo");
  const guard = new SignInGuard(store, log, clock);
  const flow = new SignInFlow(store, log, clock, passwords, secondFactor, sessions, guard);
  for (const [email, name, role] of [
    ["sam@example.org", "Sam", "admin"],
    ["lea@example.org", "Lea", "member"],
  ] as const) {
    const made = await accounts.create(system, { email, name, role });
    await passwords.setPassword(system, made.id, PASSWORD);
  }
  const create = () =>
    createMaintenance({
      store,
      sessions,
      log,
      clock,
      site: "Demo",
      timeZone: async () => "Europe/Berlin",
    });
  const service = create();
  const handler = chain(
    service.gate,
    pageRoutes({ site: "Demo", flow, sessions, notice: service.notice }),
    service.routes,
    async () => new Response("the app"),
  );
  const call = (path: string, cookie = "", init: RequestInit = {}) =>
    handler(
      new Request(`${ORIGIN}${path}`, {
        ...init,
        headers: { cookie, origin: ORIGIN, accept: "text/html", ...init.headers },
      }),
      info,
    ) as Promise<Response>;
  const signIn = async (who: string) => {
    const answer = await call("/signin", "", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: `${who}@example.org`, password: PASSWORD }).toString(),
    });
    expect(answer.status).toBe(303);
    return answer.headers.get("set-cookie")?.split(";")[0] ?? "";
  };
  const post = (path: string, cookie: string, body: unknown = {}) =>
    call(`/api/maintenance/${path}`, cookie, { method: "POST", body: JSON.stringify(body) });
  return {
    store,
    service,
    create,
    call,
    signIn,
    post,
    later: (minutes: number) => {
      now += minutes * 60_000;
    },
  };
}

describe("maintenance mode in one call (#728)", () => {
  it("does nothing while it is off, and answers the public status", async () => {
    const { call, signIn } = await setup();
    expect(await (await call("/", await signIn("lea"))).text()).toBe("the app");
    expect(await (await call("/signin")).text()).not.toContain("Maintenance");
    expect(await (await call("/api/status")).json()).toMatchObject({ maintenance: "off" });
  });

  it("keeps who is signed in until it begins, and lets nobody new in but admins", async () => {
    const { call, signIn, post, later, store } = await setup();
    const sam = await signIn("sam");
    const before = await signIn("lea");
    later(1);
    expect((await post("on", sam, { leadMinutes: 30, text: "Move <b>house</b>" })).status).toBe(
      200,
    );
    expect(await (await call("/", before)).text()).toBe("the app");

    const page = await (await call("/signin")).text();
    expect(page).toContain("Maintenance of Demo begins on 29/10/2026, 11:31");
    expect(page).toContain("Move &lt;b&gt;house&lt;/b&gt;");

    later(1);
    const late = await signIn("lea");
    const refused = await call("/", late);
    expect(refused.status).toBe(503);
    expect(refused.headers.get("retry-after")).toBeTruthy();
    expect(await refused.text()).toContain("New sign-ins are only possible for people");
    // Signed out again: the next page is the sign-in page's business, not an endless refusal.
    expect(await (await call("/", late)).text()).toBe("the app");
    expect((await store.log.query({ action: "signin.maintenance", limit: 5 })).length).toBe(1);
    expect(await (await call("/", await signIn("sam"))).text()).toBe("the app");
  });

  it("signs everyone else out when it is active, and turns programs away", async () => {
    const { call, signIn, post } = await setup();
    const sam = await signIn("sam");
    const lea = await signIn("lea");
    const answer = (await (await post("on", sam, { lockNow: true })).json()) as MaintenanceAnswer;
    expect(answer).toMatchObject({ stage: "active", by: "sam@example.org" });
    expect(answer.sessions?.map((s) => s.name)).toEqual(["Sam"]);
    expect((await post("off", lea)).status).toBe(401);
    expect((await call("/mcp", sam)).status).toBe(503);
    const api = await call("/api/things", await signIn("lea"), {
      headers: { accept: "application/json" },
    });
    expect(api.status).toBe(503);
    expect(await api.json()).toMatchObject({ maintenance: "active" });
    expect(await (await call("/_basis/pages.css", await signIn("lea"))).text()).toContain(
      ".bas-page",
    );
    expect((await post("off", sam)).status).toBe(200);
    expect(await (await call("/", await signIn("lea"))).text()).toBe("the app");
  });

  it("holds after a restart from the first request", async () => {
    const { service, create, signIn, post } = await setup();
    await post("on", await signIn("sam"), { leadMinutes: 0 });
    const again = create();
    expect(again.notice("de")).toBeNull();
    await again.start();
    expect(again.notice("de")).toContain("wird gerade gewartet");
    again.maintenance.stop();
    service.maintenance.stop();
  });
});
