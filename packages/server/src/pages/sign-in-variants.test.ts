import { Accounts, type Actor } from "../accounts/accounts.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { type SignInIdentifier, SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import type { Store } from "../store/types.js";
import { pageRoutes } from "./routes.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("sign-in page variants (#184)", () => {
  let store: Store;
  let flow: SignInFlow;
  let accounts: Accounts;
  let passwords: PasswordSignIn;
  let sessions: Sessions;

  beforeEach(async () => {
    const clock = () => Date.UTC(2026, 11, 1, 9);
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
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
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    await passwords.setPassword(system, ada.id, "demo-password-ada");
  });

  const routes = (identifier: SignInIdentifier, account?: string) => {
    const all = pageRoutes({
      site: "Demo",
      flow,
      sessions,
      signIn: { identifier, ...(account ? { account } : {}) },
    });
    return {
      page: async () => (await all(new Request(`${SITE}/signin`), info))!.text(),
      post: (form: Record<string, string>) =>
        all(
          new Request(`${SITE}/signin`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded", origin: SITE },
            body: new URLSearchParams({ next: "/", ...form }).toString(),
          }),
          info,
        ),
    };
  };

  it("asks for the e-mail address by default", async () => {
    const r = routes("email");
    expect(await r.page()).toMatch(/name="email"\s+type="email"/u);
    expect(
      (await r.post({ email: "ada@example.org", password: "demo-password-ada" }))!.status,
    ).toBe(303);
  });

  it("takes a user name or an e-mail address", async () => {
    const r = routes("username");
    const page = await r.page();
    expect(page).toContain("User name or e-mail address");
    expect(page).toMatch(/name="email"\s+type="text"/u);
    expect((await r.post({ email: "ada demo", password: "demo-password-ada" }))!.status).toBe(303);
    expect(
      (await r.post({ email: "ada@example.org", password: "demo-password-ada" }))!.status,
    ).toBe(303);
    const wrong = (await r.post({ email: "Ada Demo", password: "nope" }))!;
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain("The user name or the password is not right.");
    // A name two accounts share signs in nobody.
    await accounts.create(system, { email: "ada2@example.org", name: "Ada Demo" });
    expect((await r.post({ email: "Ada Demo", password: "demo-password-ada" }))!.status).toBe(401);
  });

  it("asks only for the password when there is one account", async () => {
    const r = routes("none");
    const page = await r.page();
    expect(page).not.toMatch(/name="email"/u);
    expect(page).toContain('name="username" value="ada@example.org" autocomplete="username"');
    expect((await r.post({ password: "demo-password-ada" }))!.status).toBe(303);
    const wrong = (await r.post({ password: "nope" }))!;
    expect(await wrong.text()).toContain("The password is not right.");
    // With more accounts and none named, nobody signs in with the password alone.
    const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo" });
    await passwords.setPassword(system, bo.id, "demo-password-bo");
    expect((await r.post({ password: "demo-password-ada" }))!.status).toBe(401);
    const named = routes("none", "bo@example.org");
    expect((await named.post({ password: "demo-password-bo" }))!.status).toBe(303);
  });
});
