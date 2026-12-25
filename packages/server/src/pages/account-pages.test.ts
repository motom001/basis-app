import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { PasswordLinks } from "../signin/links.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { deviceName } from "./account-pages.js";
import { brandCss } from "./html.js";
import { pageRoutes } from "./routes.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("account pages (#28)", () => {
  let now: number;
  let store: Store;
  let handle: (req: Request) => Promise<Response | null>;
  let factor: SecondFactor;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const passwords = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    const flow = new SignInFlow(
      store,
      log,
      clock,
      passwords,
      factor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    const links = new PasswordLinks({ store, log, clock, passwords, publicUrl: SITE });
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo", locale: "de" });
    await passwords.setPassword(system, ada.id, "demo-password-ada");
    await passwords.setPassword(system, bo.id, "demo-password-bo");
    const all = pageRoutes({
      site: "Demo",
      flow,
      sessions,
      links,
      account: { accounts, passwords, secondFactor: factor },
      brand: { accent: "#7a3e9d" },
    });
    handle = (req) => all(req, info);
  });

  const get = (path: string, cookie?: string) =>
    handle(new Request(SITE + path, { headers: cookie ? { cookie } : {} }));
  const post = (path: string, form: Record<string, string>, cookie?: string, agent = FIREFOX) =>
    handle(
      new Request(SITE + path, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
          "user-agent": agent,
          ...(cookie ? { cookie } : {}),
        },
        body: new URLSearchParams(form).toString(),
      }),
    );
  const signIn = async (email: string, password: string, agent = FIREFOX) => {
    const res = (await post("/signin", { email, password, next: "/account" }, undefined, agent))!;
    expect(res.status).toBe(303);
    return res.headers.get("set-cookie")!.split(";")[0]!;
  };
  const body = async (res: Response | null) => {
    expect(res).not.toBeNull();
    return res!.text();
  };

  it("serves the brand colours and links them from every page", async () => {
    const css = await (await get("/_basis/brand.css"))!.text();
    expect(css).toContain("--ba-accent: #7a3e9d");
    expect(css).toContain("--ba-accent-ink: #ffffff");
    expect(await body(await get("/signin"))).toContain('href="/_basis/brand.css"');
    // Dark mode only where the app gives a colour for it.
    expect(css).not.toContain("prefers-color-scheme");
    expect(brandCss({ accent: "#2f6f4f", accentDark: "#6cc39b", accentDarkInk: "#111111" })).toBe(
      ":root { --ba-accent: #2f6f4f; --ba-accent-ink: #ffffff; }\n" +
        '@media (prefers-color-scheme: dark) { :root:not([data-ba-scheme="light"]) { --ba-accent: #6cc39b; --ba-accent-ink: #111111; } }\n',
    );
    expect(() => brandCss({ accentDark: "blue" })).toThrow(TypeError);
    expect(() => brandCss({ accent: "red; } body { display: none" })).toThrow(TypeError);
  });

  it("asks for sign-in first", async () => {
    const res = (await get("/account"))!;
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/signin?next=%2Faccount");
  });

  it("shows profile, second factor and devices in the account's language", async () => {
    const cookie = await signIn("bo@example.org", "demo-password-bo");
    const page = await body(await get("/account", cookie));
    expect(page).toContain('<html lang="de">');
    expect(page).toContain("Mein Konto");
    expect(page).toContain('value="Bo Demo"');
    expect(page).toContain("Zweiten Faktor einrichten");
    expect(page).toContain("Firefox · Windows");
    expect(page).toContain("Dieses Gerät");
    expect(page).not.toContain("/admin/accounts");
  });

  it("saves name and language, and answers in the new language", async () => {
    const cookie = await signIn("bo@example.org", "demo-password-bo");
    const res = (await post(
      "/account",
      { action: "profile", name: "Bo B.", locale: "en" },
      cookie,
    ))!;
    const page = await res.text();
    expect(page).toContain('<html lang="en">');
    expect(page).toContain("Saved.");
    expect((await store.accounts.get(bo.id))!.name).toBe("Bo B.");
  });

  it("changes the password and signs out the other devices", async () => {
    const phone = await signIn("bo@example.org", "demo-password-bo", SAFARI);
    const cookie = await signIn("bo@example.org", "demo-password-bo");
    const list = await body(await get("/account", cookie));
    expect(list).toContain("Safari · iOS");
    const mismatch = (await post(
      "/account",
      { action: "password", current: "demo-password-bo", password: "a-new-long-pass", repeat: "x" },
      cookie,
    ))!;
    expect(mismatch.status).toBe(400);
    const wrong = (await post(
      "/account",
      {
        action: "password",
        current: "nope",
        password: "a-new-long-pass",
        repeat: "a-new-long-pass",
      },
      cookie,
    ))!;
    expect(wrong.status).toBe(400);
    const done = (await post(
      "/account",
      {
        action: "password",
        current: "demo-password-bo",
        password: "a-new-long-pass",
        repeat: "a-new-long-pass",
      },
      cookie,
    ))!;
    expect(done.status).toBe(200);
    expect(await done.text()).toContain("abgemeldet");
    expect((await get("/account", phone))!.status).toBe(303);
    expect((await get("/account", cookie))!.status).toBe(200);
  });

  it("signs out one other device", async () => {
    const phone = await signIn("bo@example.org", "demo-password-bo", SAFARI);
    const cookie = await signIn("bo@example.org", "demo-password-bo");
    const sessions = await store.sessions.listByAccount(bo.id);
    const other = sessions.find((s) => s.userAgent.includes("iPhone"))!;
    await post("/account", { action: "end-session", id: other.id }, cookie);
    expect((await get("/account", phone))!.status).toBe(303);
    // Someone else's session is not touched.
    const adaCookie = await signIn("ada@example.org", "demo-password-ada");
    const adaSession = (await store.sessions.listByAccount(ada.id))[0]!;
    await post("/account", { action: "end-session", id: adaSession.id }, cookie);
    expect((await get("/account", adaCookie))!.status).toBe(200);
  });

  it("sets up the second factor after a fresh sign-in and shows the recovery codes once", async () => {
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    now += 11 * 60 * 1000; // no longer fresh
    const later = (await post("/account/second-factor", { action: "begin" }, cookie))!;
    expect(later.status).toBe(303);
    expect(later.headers.get("location")).toBe("/signin/fresh?next=%2Faccount%2Fsecond-factor");
    await post(
      "/signin/fresh",
      { password: "demo-password-ada", next: "/account/second-factor" },
      cookie,
    );

    const setup = await body(await post("/account/second-factor", { action: "begin" }, cookie));
    expect(setup).toContain('<img class="bas-qr" src="data:image/svg+xml;base64,');
    expect(setup).toContain('alt="QR code for the authenticator app"');
    const key = /<code class="bas-key">([A-Z2-7 ]+)<\/code>/u.exec(setup)![1]!;

    const wrong = (await post(
      "/account/second-factor",
      { action: "confirm", code: "000000" },
      cookie,
    ))!;
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).toContain("Start again");

    const code = totp(fromBase32(key.replace(/ /gu, "")), stepAt(now));
    const codes = await body(
      await post(
        "/account/second-factor",
        { action: "confirm", code: `${code.slice(0, 3)} ${code.slice(3)}` },
        cookie,
      ),
    );
    expect(codes).toContain("Your recovery codes");
    expect(codes.match(/<li>/gu)).toHaveLength(10);
    expect(await factor.enabled(ada.id)).toBe(true);
    expect(await body(await get("/account/second-factor", cookie))).toContain("10 recovery codes");
  });

  it("shows the account list to admins only", async () => {
    const boCookie = await signIn("bo@example.org", "demo-password-bo");
    expect((await get("/admin/accounts", boCookie))!.status).toBe(403);
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    const page = await body(await get("/admin/accounts", cookie));
    expect(page).toContain("bas-box--wide");
    expect(page).toContain("Bo Demo");
    expect(page).toContain("you");
  });

  it("creates an account with an invitation link to pass on", async () => {
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    const page = await body(
      await post(
        "/admin/accounts",
        { action: "create", name: "Cy Demo", email: "cy@example.org", role: "person" },
        cookie,
      ),
    );
    expect(page).toContain("The account for Cy Demo is created.");
    expect(page).toMatch(/value="https:\/\/demo\.example\/password\/bas_pl_[\w-]+"/u);
    expect(page).toContain("no password yet");
    expect(page).toContain("link open until");
  });

  it("locks, unlocks, shows a QR link and asks for a fresh sign-in before a reset", async () => {
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    const locked = await body(await post("/admin/accounts", { action: "lock", id: bo.id }, cookie));
    expect(locked).toContain("Bo Demo is locked");
    expect((await store.accounts.get(bo.id))!.locked).toBe(true);
    await post("/admin/accounts", { action: "unlock", id: bo.id }, cookie);
    expect((await store.accounts.get(bo.id))!.locked).toBe(false);

    const qr = await body(
      await post("/admin/accounts", { action: "link", id: bo.id, qr: "1" }, cookie),
    );
    expect(qr).toContain('alt="QR code of the password link"');

    now += 11 * 60 * 1000;
    const reset = (await post("/admin/accounts", { action: "reset", id: bo.id }, cookie))!;
    expect(reset.status).toBe(303);
    expect(reset.headers.get("location")).toBe("/signin/fresh?next=%2Fadmin%2Faccounts");
  });

  it("names devices briefly", () => {
    expect(deviceName(FIREFOX)).toBe("Firefox · Windows");
    expect(deviceName(SAFARI)).toBe("Safari · iOS");
    expect(deviceName("curl/8.0")).toBe("curl/8.0");
  });
});
