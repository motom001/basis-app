import { createHash, randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { chain, type RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { oauthRoutes } from "../oauth/http.js";
import { CLAUDE_CALLBACK } from "../oauth/redirects.js";
import { OAuthServer } from "../oauth/server.js";
import { type FetchPort, Oidc, memorySettings, serverKeySecrets } from "../oidc/oidc.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { setTestParameters } from "../signin/password-hash.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { fromBase32, stepAt, totp } from "../signin/totp.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { escape, html } from "./html.js";
import { pageRoutes } from "./routes.js";
import { pickLocale, text } from "./texts.js";

const SITE = "https://demo.example";
const info: RequestInfo = { address: "198.51.100.7", origin: SITE, https: true };
const system: Actor = { account: null, via: "system", viaId: null };

beforeAll(() => setTestParameters({ m: 64, t: 1, p: 1 }));
afterAll(() => setTestParameters(null));

describe("page helpers", () => {
  it("escapes everything that is not marked safe", () => {
    expect(escape(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
    const inner = html`<i>ok</i>`;
    // prettier-ignore
    const outer = html`<p>${"<b>"}</p>${inner}`;
    expect(outer.value).toBe("<p>&lt;b&gt;</p><i>ok</i>");
  });
  it("picks the account's language, then the browser's", () => {
    expect(pickLocale("de", "en")).toBe("de");
    expect(pickLocale(null, "fr-FR, de-AT;q=0.8, en;q=0.5")).toBe("de");
    expect(pickLocale(null, "fr")).toBe("en");
    expect(text("de", "consent.lead", { app: "Claude", site: "Demo", name: "Ada" })).toBe(
      "Claude möchte Demo in deinem Namen nutzen, angemeldet als Ada.",
    );
  });
});

describe("sign-in, consent and connected apps pages", () => {
  let now: number;
  let store: Store;
  let handle: (req: Request) => Promise<Response | null>;
  let factor: SecondFactor;
  let oauth: OAuthServer;
  /** The same pages with pairing for new AI assistants in its default mode (#299). */
  let withPairing: () => void;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const password = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    factor = new SecondFactor(store, log, clock, randomBytes(32), "Demo");
    const flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      factor,
      sessions,
      new SignInGuard(store, log, clock),
    );
    oauth = new OAuthServer(store, log, { issuer: SITE, clock, pairing: "open" });
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo", locale: "de" });
    await password.setPassword(system, ada.id, "demo-password-ada");
    await password.setPassword(system, bo.id, "demo-password-bo");
    const all = chain(oauthRoutes(oauth), pageRoutes({ site: "Demo", flow, sessions, oauth }));
    handle = (req) => all(req, info);
    withPairing = () => {
      oauth = new OAuthServer(store, log, { issuer: SITE, clock });
      const paired = chain(oauthRoutes(oauth), pageRoutes({ site: "Demo", flow, sessions, oauth }));
      handle = (req) => paired(req, info);
    };
  });

  const get = (path: string, cookie?: string) =>
    handle(new Request(SITE + path, { headers: cookie ? { cookie } : {} }));
  const post = (
    path: string,
    form: Record<string, string | string[]>,
    cookie?: string,
    origin = SITE,
  ) => {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(form)) for (const x of [v].flat()) body.append(k, x);
    return handle(
      new Request(SITE + path, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin,
          ...(cookie ? { cookie } : {}),
        },
        body: body.toString(),
      }),
    );
  };
  const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0]!;

  const signIn = async (email: string, password: string) => {
    const res = (await post("/signin", { email, password, next: "/account/apps" }))!;
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/account/apps");
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^__Host-bas_session=bas_s_/u);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    return cookieOf(res);
  };

  it("shows the sign-in page with strict headers and refuses a wrong password", async () => {
    const page = (await get("/signin"))!;
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await page.text()).toContain('<form method="post" action="/signin">');
    const wrong = (await post("/signin", {
      email: "ada@example.org",
      password: "nope-nope-nope",
    }))!;
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain("not right");
  });

  it("refuses forms from other sites", async () => {
    const res = (await post(
      "/signin",
      { email: "ada@example.org", password: "demo-password-ada" },
      undefined,
      "https://evil.example",
    ))!;
    expect(res.status).toBe(403);
  });

  it("never sends people to another site after sign-in", async () => {
    const res = (await post("/signin", {
      email: "ada@example.org",
      password: "demo-password-ada",
      next: "//evil.example/x",
    }))!;
    expect(res.headers.get("location")).toBe("/");
  });

  it("asks for the second factor when one is set up", async () => {
    const actor: Actor = { account: ada, via: "session", viaId: "s0", fresh: true };
    const setup = await factor.begin(actor);
    const secret = fromBase32(setup.secret);
    await factor.confirm(actor, totp(secret, stepAt(now)));
    now += 60_000;
    const first = (await post("/signin", {
      email: "ada@example.org",
      password: "demo-password-ada",
    }))!;
    const page = await first.text();
    expect(page).toContain('action="/signin/code"');
    const pending = /name="pending" value="([^"]+)"/u.exec(page)![1]!;
    const wrong = (await post("/signin/code", { pending, code: "000000" }))!;
    expect(wrong.status).toBe(401);
    const second = (await post("/signin", {
      email: "ada@example.org",
      password: "demo-password-ada",
    }))!;
    const pending2 = /name="pending" value="([^"]+)"/u.exec(await second.text())![1]!;
    const ok = (await post("/signin/code", {
      pending: pending2,
      code: totp(secret, stepAt(now)),
    }))!;
    expect(ok.status).toBe(303);
    expect(ok.headers.get("set-cookie")).toContain("bas_s_");
  });

  it("explains a closed pairing on the consent page and offers no Allow (#299)", async () => {
    withPairing();
    const reg = (await handle(
      new Request(`${SITE}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Claude",
          redirect_uris: [CLAUDE_CALLBACK],
          token_endpoint_auth_method: "none",
        }),
      }),
    ))!;
    const clientId = ((await reg.json()) as { client_id: string }).client_id;
    const q = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: createHash("sha256").update("v".repeat(43)).digest("base64url"),
      code_challenge_method: "S256",
    });
    const consentUrl = new URL((await get(`/oauth/authorize?${q}`))!.headers.get("location")!);
    const id = consentUrl.searchParams.get("request")!;
    const cookie = await signIn("bo@example.org", "demo-password-bo");
    const page = await (await get(consentUrl.pathname + consentUrl.search, cookie))!.text();
    expect(page).toContain("Neue KI-Assistenten werden gerade nicht angenommen.");
    expect(page).not.toContain('value="allow"');
    const tried = (await post(
      "/oauth/consent",
      { request: id, decision: "allow", scope: "mcp:read" },
      cookie,
    ))!;
    expect(tried.status).toBe(200);
    expect(await tried.text()).toContain("Neue KI-Assistenten werden gerade nicht angenommen.");
    await oauth.openPairing({ account: ada, via: "session", viaId: "s", fresh: true });
    const ok = (await post(
      "/oauth/consent",
      { request: id, decision: "allow", scope: "mcp:read" },
      cookie,
    ))!;
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toContain("code=");
  });

  it("connects an app through sign-in and consent, lists and disconnects it", async () => {
    const reg = (await handle(
      new Request(`${SITE}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Claude",
          redirect_uris: [CLAUDE_CALLBACK],
          token_endpoint_auth_method: "none",
        }),
      }),
    ))!;
    const clientId = ((await reg.json()) as { client_id: string }).client_id;
    const verifier = randomBytes(32).toString("base64url");
    const q = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "xyz",
    });
    const consentUrl = new URL((await get(`/oauth/authorize?${q}`))!.headers.get("location")!);
    const consentPath = consentUrl.pathname + consentUrl.search;

    const signedOut = (await get(consentPath))!;
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("location")).toBe(
      `/signin?next=${encodeURIComponent(consentPath)}`,
    );

    const cookie = await signIn("bo@example.org", "demo-password-bo").catch(async () => {
      throw new Error("sign-in failed");
    });
    const page = (await get(consentPath, cookie))!;
    const body = await page.text();
    expect(body).toContain('lang="de"');
    expect(body).toContain("Claude möchte Demo in deinem Namen nutzen, angemeldet als Bo Demo.");
    expect(body).toContain("nur Bo Demo bekommt seine Rückfragen und Mitteilungen");
    expect(body).toContain("claude.ai");
    expect(body).toContain('value="mcp:write"');

    const id = consentUrl.searchParams.get("request")!;
    const answer = (await post(
      "/oauth/consent",
      { request: id, decision: "allow", scope: "mcp:read" },
      cookie,
    ))!;
    expect(answer.status).toBe(303);
    const back = new URL(answer.headers.get("location")!);
    expect(back.origin + back.pathname).toBe(CLAUDE_CALLBACK);
    expect(back.searchParams.get("state")).toBe("xyz");
    const token = (await handle(
      new Request(`${SITE}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: back.searchParams.get("code")!,
          code_verifier: verifier,
          client_id: clientId,
        }).toString(),
      }),
    ))!;
    const tokens = (await token.json()) as { access_token: string; scope: string };
    expect(tokens.scope).toBe("mcp:read");

    const apps = await (await get("/account/apps", cookie))!.text();
    expect(apps).toContain("Zugelassene KI-Assistenten");
    expect(apps).toContain("Claude");
    const grantId = /name="id"\s+value="([^"]+)"/u.exec(apps)![1]!;
    const after = await (await post("/account/apps", { id: grantId }, cookie))!.text();
    expect(after).toContain("Claude ist getrennt.");
    expect(await oauth.authenticate(tokens.access_token)).toBeNull();
    expect(after).toContain("Keine App ist verbunden.");
  });

  it("takes a form with Origin null only from the same site", async () => {
    const send = (site: string) =>
      handle(
        new Request(`${SITE}/signin`, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "null",
            "sec-fetch-site": site,
          },
          body: "email=ada%40example.org&password=demo-password-ada",
        }),
      );
    expect((await send("same-origin"))!.status).toBe(303);
    expect((await send("cross-site"))!.status).toBe(403);
  });

  it("asks for a fresh sign-in before giving an app write rights", async () => {
    const reg = (await handle(
      new Request(`${SITE}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_name: "Claude", redirect_uris: [CLAUDE_CALLBACK] }),
      }),
    ))!;
    const clientId = ((await reg.json()) as { client_id: string }).client_id;
    const q = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: createHash("sha256").update("v".repeat(43)).digest("base64url"),
      code_challenge_method: "S256",
    });
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    now += 11 * 60_000;
    const consentUrl = new URL((await get(`/oauth/authorize?${q}`))!.headers.get("location")!);
    const id = consentUrl.searchParams.get("request")!;
    const consentPath = `/oauth/consent?request=${id}&resume=1`;
    const allow = { request: id, decision: "allow", scope: ["mcp:read", "mcp:write"] };
    // Writing is not ticked from the start (#285).
    const shown = await (await get(`/oauth/consent?request=${id}`, cookie))!.text();
    expect(shown).toMatch(/value="mcp:read"\s*checked/u);
    expect(shown).not.toMatch(/value="mcp:write"\s*checked/u);
    const refused = (await post("/oauth/consent", allow, cookie))!;
    expect(refused.status).toBe(303);
    expect(refused.headers.get("location")).toBe(
      `/signin/fresh?next=${encodeURIComponent(consentPath)}`,
    );

    const form = await (await get(refused.headers.get("location")!, cookie))!.text();
    expect(form).toContain("Confirm it is you");
    expect(form).not.toContain('name="code"');
    const wrong = (await post("/signin/fresh", { password: "nope", next: consentPath }, cookie))!;
    expect(wrong.status).toBe(401);
    const ok = (await post(
      "/signin/fresh",
      { password: "demo-password-ada", next: consentPath },
      cookie,
    ))!;
    expect(ok.headers.get("location")).toBe(consentPath);
    // Back from the fresh sign-in, the answer completes without a second click (#285), once.
    const answer = (await get(consentPath, cookie))!;
    expect(answer.status).toBe(303);
    const back = new URL(answer.headers.get("location")!);
    expect(back.searchParams.get("code")).toMatch(/^bas_c_/u);
    expect((await get(consentPath, cookie))!.status).toBe(410);
  });

  it("lets another person approve the app instead, without losing the request", async () => {
    const client = await oauth.register({
      client_name: "Claude",
      redirect_uris: [CLAUDE_CALLBACK],
      token_endpoint_auth_method: "none",
    });
    const { redirect } = await oauth.authorize(
      new URLSearchParams({
        response_type: "code",
        client_id: String(client.client_id),
        redirect_uri: CLAUDE_CALLBACK,
        code_challenge: createHash("sha256").update("v".repeat(43)).digest("base64url"),
        code_challenge_method: "S256",
      }),
    );
    const consent = new URL(redirect);
    const path = consent.pathname + consent.search;
    const adas = await signIn("ada@example.org", "demo-password-ada");
    const page = await (await get(path, adas))!.text();
    expect(page).toContain("Not Ada Demo?");
    expect(/name="next"\s+value="([^"]+)"/u.exec(page)![1]).toBe(path);

    const out = (await post("/signout", { next: path }, adas))!;
    expect(out.headers.get("location")).toBe(`/signin?next=${encodeURIComponent(path)}`);
    expect((await get(path, adas))!.status).toBe(303);
    const signedIn = (await post("/signin", {
      email: "bo@example.org",
      password: "demo-password-bo",
      next: path,
    }))!;
    expect(signedIn.headers.get("location")).toBe(path);
    const bos = cookieOf(signedIn);
    expect(await (await get(path, bos))!.text()).toContain("angemeldet als Bo Demo");

    // Never to another site.
    const away = (await post("/signout", { next: "//evil.example/x" }, bos))!;
    expect(away.headers.get("location")).toBe("/signin");
  });

  it("says when a consent request is gone, and signs out", async () => {
    const cookie = await signIn("ada@example.org", "demo-password-ada");
    const gone = (await get("/oauth/consent?request=unknown", cookie))!;
    expect(gone.status).toBe(410);
    const out = (await post("/signout", {}, cookie))!;
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await get("/account/apps", cookie))!.status).toBe(303);
  });

  it("serves the styles of @basis-app/ui", async () => {
    const css = (await get("/_basis/ui/parts.css"))!;
    expect(css.headers.get("content-type")).toContain("text/css");
    expect(await css.text()).toContain(".ba-button");
    expect(await get("/_basis/ui/../../secret")).toBeNull();
  });
});

describe("sign-in pages with a sign-in provider (#39)", () => {
  const ISSUER = "https://login.example.org";
  let store: Store;
  let oidc: Oidc;
  let withProvider: (req: Request) => Promise<Response | null>;
  let without: (req: Request) => Promise<Response | null>;

  beforeEach(async () => {
    const now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    const password = new PasswordSignIn(store, log, clock);
    const sessions = new Sessions(store, log, clock);
    const flow = new SignInFlow(
      store,
      log,
      clock,
      password,
      new SecondFactor(store, log, clock, randomBytes(32), "Demo"),
      sessions,
      new SignInGuard(store, log, clock),
    );
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    await password.setPassword(system, ada.id, "demo-password-ada");
    await password.setPassword(system, bo.id, "demo-password-bo");
    const discovery = {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/jwks`,
      end_session_endpoint: `${ISSUER}/logout`,
    };
    const fetch: FetchPort = async () => ({ ok: true, status: 200, json: async () => discovery });
    oidc = new Oidc({
      settings: memorySettings(),
      short: store.short,
      secrets: serverKeySecrets(randomBytes(32)),
      accounts,
      findAccount: (email) => store.accounts.findByEmail(email),
      sessions,
      fetch,
      clock,
    });
    await oidc.save(
      {
        enabled: true,
        issuer: ISSUER,
        clientId: "demo-app",
        buttonLabel: "Sign in with Demo ID",
        passwordOnlyAdmins: true,
      },
      system,
    );
    const a = pageRoutes({ site: "Demo", flow, sessions, provider: oidc });
    const b = pageRoutes({ site: "Demo", flow, sessions });
    withProvider = (req) => a(req, info);
    without = (req) => b(req, info);
  });

  const signInForm = (email: string, password: string, cookie?: string) =>
    new Request(`${SITE}/signin`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: SITE,
        ...(cookie ? { cookie } : {}),
      },
      body: new URLSearchParams({ email, password, next: "/inbox" }).toString(),
    });

  it("shows the provider's button on the sign-in page, and only with a provider that is on", async () => {
    const page = (await withProvider(new Request(`${SITE}/signin?next=%2Finbox`)))!;
    expect(page.headers.get("referrer-policy")).toBe("same-origin");
    const body = await page.text();
    expect(body).toContain('href="/signin/provider?next=%2Finbox"');
    expect(body).toContain("Sign in with Demo ID");
    const plain = (await without(new Request(`${SITE}/signin`)))!;
    expect(plain.headers.get("referrer-policy")).toBe("same-origin");
    expect(await plain.text()).not.toContain("/signin/provider");
    await oidc.save({ enabled: false }, system);
    expect(await (await withProvider(new Request(`${SITE}/signin`)))!.text()).not.toContain(
      "/signin/provider",
    );
  });

  it("refuses the password of accounts that sign in only through the provider", async () => {
    const bo = (await withProvider(signInForm("bo@example.org", "demo-password-bo")))!;
    expect(bo.status).toBe(401);
    expect(bo.headers.get("set-cookie")).toBeNull();
    const body = await bo.text();
    expect(body).toContain("signs in through the sign-in provider only");
    expect(body).toContain("Sign in with Demo ID");
    // A wrong password says nothing about the account.
    const wrong = (await withProvider(signInForm("bo@example.org", "nope-nope-nope")))!;
    expect(await wrong.text()).toContain("The e-mail address or the password is not right.");
    // Admins keep their password; without a provider everyone does.
    expect((await withProvider(signInForm("ada@example.org", "demo-password-ada")))!.status).toBe(
      303,
    );
    expect((await without(signInForm("bo@example.org", "demo-password-bo")))!.status).toBe(303);
    const de = (await withProvider(
      new Request(`${SITE}/signin`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: SITE,
          "accept-language": "de",
        },
        body: "email=bo%40example.org&password=demo-password-bo",
      }),
    ))!;
    expect(await de.text()).toContain("meldet sich nur über den Anbieter");
  });

  it("signs out at the provider too after a provider sign-in", async () => {
    const signIn = async (handle: typeof without) => {
      const res = (await handle(signInForm("ada@example.org", "demo-password-ada")))!;
      return res.headers.get("set-cookie")!.split(";")[0]!;
    };
    const signOut = (handle: typeof without, cookie: string) =>
      handle(
        new Request(`${SITE}/signout`, {
          method: "POST",
          headers: { origin: SITE, cookie },
        }),
      );
    const viaProvider = (await signOut(
      withProvider,
      `${await signIn(withProvider)}; bas_oidc_signed_in=1`,
    ))!;
    expect(viaProvider.status).toBe(303);
    const to = new URL(viaProvider.headers.get("location")!);
    expect(to.origin + to.pathname).toBe(`${ISSUER}/logout`);
    expect(to.searchParams.get("post_logout_redirect_uri")).toBe(`${SITE}/`);
    const cookies = viaProvider.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("__Host-bas_session=;"))).toBe(true);
    expect(cookies.some((c) => c.startsWith("bas_oidc_signed_in=;"))).toBe(true);
    // Signed in with the password: only here. Setting off: only here. No provider: as before.
    expect((await signOut(withProvider, await signIn(withProvider)))!.headers.get("location")).toBe(
      "/signin",
    );
    await oidc.save({ logoutAtProvider: false }, system);
    const off = (await signOut(
      withProvider,
      `${await signIn(withProvider)}; bas_oidc_signed_in=1`,
    ))!;
    expect(off.headers.get("location")).toBe("/signin");
    const plain = (await signOut(without, `${await signIn(without)}; bas_oidc_signed_in=1`))!;
    expect(plain.headers.get("location")).toBe("/signin");
    expect(plain.headers.getSetCookie()).toHaveLength(1);
  });
});
