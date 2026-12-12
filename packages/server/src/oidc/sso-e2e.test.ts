import { randomBytes } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { type RequestInfo, chain } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { oauthRoutes } from "../oauth/http.js";
import { MCP_SCOPES, OAuthServer } from "../oauth/server.js";
import { pageRoutes, sessionOf } from "../pages/routes.js";
import { SignInFlow } from "../signin/flow.js";
import { SignInGuard } from "../signin/guard.js";
import { SecondFactor } from "../signin/second-factor.js";
import { Sessions } from "../signin/sessions.js";
import { PasswordSignIn } from "../signin/signin.js";
import { memoryStore } from "../store/memory.js";
import { memorySettings as ssoSettings, serverKeySecrets as ssoSecrets } from "../sso/ports.js";
import { IdentityProvider, OPENID_SCOPE } from "../sso/provider.js";
import { ssoRoutes } from "../sso/routes.js";
import { type FetchPort, Oidc, memorySettings, serverKeySecrets } from "./oidc.js";
import { oidcRoutes } from "./routes.js";

/**
 * Single sign-on end to end (#32 with #39): instance A (the hub) is the identity provider, instance B (the
 * documents) signs in against it as relying party. Both run in memory; B reaches A through a fetch port.
 */
const A = "https://hub.example.org";
const B = "https://docs.example.org";
const CB = `${B}/signin/provider/callback`;
const system: Actor = { account: null, via: "system", viaId: null };

async function twoInstances() {
  const clock = () => at.now;
  const at = { now: Date.UTC(2026, 11, 1, 9) };
  // A: identity provider
  const sa = memoryStore({ clock });
  const la = new AuditLog(sa, clock);
  const aa = new Accounts(sa, la, clock);
  const ada = await aa.create(system, {
    email: "ada@example.org",
    name: "Ada Demo",
    role: "admin",
  });
  const oauth = new OAuthServer(sa, la, {
    issuer: A,
    clock,
    scopes: [...MCP_SCOPES, OPENID_SCOPE],
  });
  const idp = new IdentityProvider({
    oauth,
    store: sa,
    settings: ssoSettings(),
    secrets: ssoSecrets(randomBytes(32)),
    clock,
  });
  const handleA = ssoRoutes(idp, {
    oauth,
    oauthRoutes: oauthRoutes(oauth),
    authenticate: async () => null,
  });
  const asAda: Actor = { account: ada, via: "session", viaId: "s1", fresh: true };
  const { client, secret } = await oauth.createFixedClient(asAda, {
    name: "Docs",
    redirectUris: [CB],
  });
  await idp.setHomeApp(asAda, client.id, true);
  // B: relying party
  const sb = memoryStore({ clock });
  const lb = new AuditLog(sb, clock);
  const ab = new Accounts(sb, lb, clock);
  const sessions = new Sessions(sb, lb, clock);
  const fetchA: FetchPort = async (url, init) => {
    const res = (await handleA(
      new Request(url, {
        method: init?.method ?? "GET",
        headers: init?.headers ?? {},
        body: init?.body ?? null,
      }),
    ))!;
    return { ok: res.ok, status: res.status, json: () => res.json() };
  };
  const oidc = new Oidc({
    settings: memorySettings(),
    short: sb.short,
    secrets: serverKeySecrets(randomBytes(32)),
    accounts: ab,
    findAccount: (e) => sb.accounts.findByEmail(e),
    sessions,
    fetch: fetchA,
    clock,
  });
  await oidc.save(
    {
      enabled: true,
      issuer: A,
      clientId: client.id,
      clientSecret: secret,
      createAccounts: true,
      adminGroup: "admin",
      buttonLabel: "Sign in with the hub",
    },
    system,
  );
  const flow = new SignInFlow(
    sb,
    lb,
    clock,
    new PasswordSignIn(sb, lb, clock),
    new SecondFactor(sb, lb, clock, randomBytes(32), "Docs"),
    sessions,
    new SignInGuard(sb, lb, clock),
  );
  const info: RequestInfo = { address: "192.0.2.5", origin: B, https: true };
  const providerB = oidcRoutes(oidc, {
    site: "Docs",
    authenticate: async () => null,
    session: async (req) => (await sessionOf(sessions, req, info))?.session ?? null,
    signOut: (s) => sessions.signOut(s),
  });
  const pagesB = chain(
    async (req, i) => (await providerB(req, i)) ?? null,
    pageRoutes({ site: "Docs", flow, sessions, provider: oidc }),
  );
  const handleB = (req: Request) => pagesB(req, info);
  return { at, ada, asAda, oauth, handleA, handleB, oidc, sb };
}

it("instance B signs in against instance A", async () => {
  const { at, ada, asAda, oauth, handleA, oidc } = await twoInstances();
  expect((await oidc.test()).keys).toBe(1);
  const { url, binding } = await oidc.start(CB, "/");
  const res = (await handleA(new Request(url)))!;
  const id = new URL(res.headers.get("location")!).searchParams.get("request")!;
  const back = new URL((await oauth.decide(asAda, id, { allow: true }))!);
  at.now += 2000;
  const r = await oidc.complete(Object.fromEntries(back.searchParams), binding, {
    address: "192.168.1.5",
    userAgent: "t",
  });
  expect(r.account.email).toBe("ada@example.org");
  expect(r.account.role).toBe("admin");
  expect(r.account.id).not.toBe(ada.id);
});

it("a person signs in on B's sign-in page through A, and signs out again", async () => {
  const { at, asAda, oauth, handleA, handleB, sb } = await twoInstances();
  const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]!);

  const page = (await handleB(new Request(`${B}/signin?next=%2Fdocs`)))!;
  expect(await page.text()).toContain("Sign in with the hub");

  const start = (await handleB(new Request(`${B}/signin/provider?next=%2Fdocs`)))!;
  expect(start.status).toBe(303);
  const authorize = start.headers.get("location")!;
  expect(authorize.startsWith(`${A}/oauth/authorize?`)).toBe(true);
  const [binding] = cookiesOf(start);

  // At A: Ada is signed in there and lets the app know who she is.
  const consent = (await handleA(new Request(authorize)))!;
  const id = new URL(consent.headers.get("location")!).searchParams.get("request")!;
  const back = (await oauth.decide(asAda, id, { allow: true }))!;
  expect(back.startsWith(`${CB}?`)).toBe(true);
  at.now += 2000;

  const done = (await handleB(new Request(back, { headers: { cookie: binding! } })))!;
  expect(done.status).toBe(303);
  expect(done.headers.get("location")).toBe("/docs");
  const session = cookiesOf(done).find((c) => c.startsWith("__Host-bas_session=bas_s_"))!;
  const marker = cookiesOf(done).find((c) => c.startsWith("bas_oidc_signed_in="))!;
  expect(marker).toBe("bas_oidc_signed_in=1");
  const account = await sb.accounts.findByEmail("ada@example.org");
  expect(account?.role).toBe("admin");

  // Signed in at B: the sign-in page sends her on.
  const again = (await handleB(
    new Request(`${B}/signin?next=%2Fdocs`, { headers: { cookie: session } }),
  ))!;
  expect(again.headers.get("location")).toBe("/docs");

  // Sign-out at B; A offers no sign-out address, so back to B's sign-in page.
  const out = (await handleB(
    new Request(`${B}/signout`, {
      method: "POST",
      headers: { origin: B, cookie: `${session}; ${marker}` },
    }),
  ))!;
  expect(out.headers.get("location")).toBe("/signin");
  expect(cookiesOf(out)).toEqual(["__Host-bas_session=", "bas_oidc_signed_in="]);
  const after = (await handleB(
    new Request(`${B}/signin?next=%2Fdocs`, { headers: { cookie: session } }),
  ))!;
  expect(after.status).toBe(200);
});

it("an account without a password confirms a fresh sign-in at the provider (#42)", async () => {
  const { at, asAda, oauth, handleA, handleB } = await twoInstances();
  const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]!);
  const throughA = async (path: string, cookie = "") => {
    const start = (await handleB(new Request(`${B}${path}`, { headers: { cookie } })))!;
    const [binding] = cookiesOf(start);
    const consent = (await handleA(new Request(start.headers.get("location")!)))!;
    const id = new URL(consent.headers.get("location")!).searchParams.get("request")!;
    const back = (await oauth.decide(asAda, id, { allow: true }))!;
    at.now += 2000;
    const cookies = cookie ? `${binding!}; ${cookie}` : binding!;
    return { start, done: (await handleB(new Request(back, { headers: { cookie: cookies } })))! };
  };
  const first = (await throughA("/signin/provider?next=%2Fdocs")).done;
  const session = cookiesOf(first).find((c) => c.startsWith("__Host-bas_session=bas_s_"))!;
  at.now += 11 * 60_000;

  const page = await (await handleB(
    new Request(`${B}/signin/fresh?next=%2Fdocs`, { headers: { cookie: session } }),
  ))!.text();
  expect(page).not.toContain('name="password"');
  expect(page).toContain("/signin/provider?next=%2Fdocs&amp;fresh=1");
  expect(page).toContain("Sign in with the hub");
  const withPassword = (await handleB(
    new Request(`${B}/signin/fresh`, {
      method: "POST",
      headers: { origin: B, cookie: session, "content-type": "application/x-www-form-urlencoded" },
      body: "password=anything&next=%2Fdocs",
    }),
  ))!;
  expect(withPassword.status).toBe(403);

  const { start, done } = await throughA("/signin/provider?next=%2Fdocs&fresh=1", session);
  expect(new URL(start.headers.get("location")!).searchParams.get("prompt")).toBe("login");
  expect(done.headers.get("location")).toBe("/docs");
  const fresh = cookiesOf(done).find((c) => c.startsWith("__Host-bas_session=bas_s_"))!;
  expect(fresh).not.toBe(session);
  const old = (await handleB(
    new Request(`${B}/signin/fresh?next=%2Fdocs`, { headers: { cookie: session } }),
  ))!;
  expect(old.status).toBe(303);
  expect(old.headers.get("location")).toMatch(/^\/signin\?/u);
});
