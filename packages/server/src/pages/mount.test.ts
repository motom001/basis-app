import { Accounts, type Actor } from "../accounts/accounts.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import { normalBase, pageRoutes } from "./routes.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };
const MIN = 60_000;

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("server pages under a path (#160)", () => {
  let now: number;
  let handle: (req: Request) => Promise<Response | null>;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    const store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const passwords = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    const secondFactor = new SecondFactor(store, log, clock, Buffer.alloc(32), "Demo");
    const flow = new SignInFlow(
      store,
      log,
      clock,
      passwords,
      secondFactor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada",
      role: "admin",
    });
    await passwords.setPassword(system, ada.id, "demo-password-ada");
    const all = pageRoutes({
      site: "Demo",
      flow,
      sessions,
      home: "/app",
      base: "/auth/",
      account: { accounts, passwords, secondFactor },
      brand: { accent: "#2f6f4f" },
    });
    handle = (req) => all(req, info);
  });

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

  it("answers only under the base, with every link and form under it", async () => {
    expect(await handle(new Request(`${SITE}/signin`))).toBeNull();
    expect(await handle(new Request(`${SITE}/account`))).toBeNull();
    const page = await (await handle(new Request(`${SITE}/auth/signin`)))!.text();
    expect(page).toContain('action="/auth/signin"');
    expect(page).toContain('href="/auth/_basis/ui/tokens.css"');
    expect(page).toContain('href="/auth/_basis/brand.css"');
    expect((await handle(new Request(`${SITE}/auth/_basis/pages.css`)))!.status).toBe(200);
    expect((await handle(new Request(`${SITE}/auth/_basis/brand.css`)))!.status).toBe(200);
  });

  it("keeps next and home as paths of the whole site", async () => {
    const away = (await handle(new Request(`${SITE}/auth/account`)))!;
    expect(away.headers.get("location")).toBe("/auth/signin?next=%2Fauth%2Faccount");
    const signedIn = (await post("/auth/signin", {
      email: "ada@example.org",
      password: "demo-password-ada",
      next: "/app/list",
    }))!;
    expect(signedIn.headers.get("location")).toBe("/app/list");
    const cookie = signedIn.headers.get("set-cookie")!;
    expect(cookie).toContain("Path=/;");
    const session = cookie.split(";")[0]!;
    const account = await (await handle(
      new Request(`${SITE}/auth/account`, { headers: { cookie: session } }),
    ))!.text();
    expect(account).toContain('action="/auth/account"');
    expect(account).toContain('href="/auth/account/second-factor"');
    expect(account).toContain('href="/auth/admin/accounts"');
    expect(account).toContain('action="/auth/signout"');
    now += 11 * MIN;
    const stale = (await post("/auth/account/second-factor", { action: "begin" }, session))!;
    expect(stale.headers.get("location")).toBe(
      "/auth/signin/fresh?next=%2Fauth%2Faccount%2Fsecond-factor",
    );
    const out = (await post("/auth/signout", {}, session))!;
    expect(out.headers.get("location")).toBe("/auth/signin");
  });

  it("accepts only plain paths as base", () => {
    expect(normalBase("/auth/")).toBe("/auth");
    expect(normalBase(undefined)).toBe("");
    expect(() => normalBase("auth")).toThrow();
    expect(() => normalBase("/a b")).toThrow();
  });

  it("answers a page that asks in a window of its own, as JSON (#866)", async () => {
    const signIn = (await post("/auth/signin", {
      email: "ada@example.org",
      password: "demo-password-ada",
    }))!;
    const cookie = signIn.headers.get("set-cookie")!.split(";")[0]!;
    const ask = (body?: unknown, headers: Record<string, string> = { cookie }) =>
      handle(
        new Request(`${SITE}/auth/signin/fresh`, {
          method: body ? "POST" : "GET",
          headers: {
            accept: "application/json",
            origin: SITE,
            ...(body ? { "content-type": "application/json" } : {}),
            ...headers,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      ).then(async (r) => ({ status: r!.status, body: (await r!.json()) as unknown }));

    expect(await ask()).toMatchObject({ status: 200, body: { fresh: true } });
    now += 11 * MIN;
    expect(await ask()).toMatchObject({
      status: 200,
      body: {
        fresh: false,
        user: "ada@example.org",
        password: true,
        code: false,
        click: false,
        passkey: false,
        provider: null,
      },
    });
    expect(await ask({ password: "wrong" })).toMatchObject({
      status: 401,
      body: { error: "refused", message: "The password or the code is not right." },
    });
    expect(await ask()).toMatchObject({ body: { fresh: false } });
    expect(
      await ask({ password: "demo-password-ada" }, { cookie, origin: "https://x.example" }),
    ).toMatchObject({ status: 403, body: { error: "foreign" } });
    expect(await ask({ password: "demo-password-ada" })).toEqual({
      status: 200,
      body: { fresh: true },
    });
    expect(await ask()).toMatchObject({ body: { fresh: true } });
    expect(await ask(undefined, {})).toMatchObject({ status: 401, body: { error: "signed-out" } });

    // A browser that opens the address still gets the page, and the small window its last one.
    const page = (path: string, c = cookie) =>
      handle(new Request(SITE + path, { headers: { cookie: c, accept: "text/html,*/*" } }));
    expect((await page("/auth/signin/fresh"))!.headers.get("content-type")).toContain("text/html");
    expect(await (await page("/auth/signin/fresh/done"))!.text()).toContain("close this window");
    expect((await page("/auth/signin/fresh/done", ""))!.status).toBe(303);
  });
});
