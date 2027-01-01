// From Ablago (motom001/dms), server/test/oidc.test.ts.
import { type KeyObject, constants, createHash, generateKeyPairSync, sign } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { Sessions } from "../signin/sessions.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { OidcClient } from "./client.js";
import {
  type JsonWebKey,
  OidcError,
  checkIssuer,
  identityFrom,
  providerMessage,
  verifyIdToken,
} from "./id-token.js";
import { type FetchPort, Oidc, failureCode, memorySettings, serverKeySecrets } from "./oidc.js";
import { oidcRoutes } from "./routes.js";

const ISS = "https://login.example.org/tenant/v2.0";
const APP = "https://app.example.org";
const REDIRECT = `${APP}/signin/provider/callback`;
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const system: Actor = { account: null, via: "system", viaId: null };
const here = { address: "192.0.2.17", userAgent: "Demo browser" };

type Pair = { priv: KeyObject; jwk: JsonWebKey; alg: string };

function keyPair(kind: "rsa" | "pss" | "ec" | "ed", kid: string): Pair {
  const p =
    kind === "rsa" || kind === "pss"
      ? generateKeyPairSync("rsa", { modulusLength: 2048 })
      : kind === "ec"
        ? generateKeyPairSync("ec", { namedCurve: "P-256" })
        : generateKeyPairSync("ed25519");
  return {
    priv: p.privateKey,
    jwk: { ...(p.publicKey.export({ format: "jwk" }) as JsonWebKey), kid, use: "sig" },
    alg: { rsa: "RS256", pss: "PS256", ec: "ES256", ed: "EdDSA" }[kind],
  };
}

function token(claims: Record<string, unknown>, k: Pair, header: Record<string, unknown> = {}) {
  const h = b64({ alg: k.alg, kid: k.jwk.kid, typ: "JWT", ...header });
  const c = b64(claims);
  const d = Buffer.from(`${h}.${c}`);
  const sig =
    k.alg === "EdDSA"
      ? sign(null, d, k.priv)
      : k.alg === "ES256"
        ? sign("sha256", d, { key: k.priv, dsaEncoding: "ieee-p1363" })
        : k.alg === "PS256"
          ? sign("sha256", d, {
              key: k.priv,
              padding: constants.RSA_PKCS1_PSS_PADDING,
              saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
            })
          : sign("sha256", d, k.priv);
  return `${h}.${c}.${sig.toString("base64url")}`;
}

/** A made-up provider: discovery, JWKS and token endpoint; checks PKCE and the client. */
function provider(opt: {
  keys: Pair[];
  signer?: Pair;
  claims?: Record<string, unknown>;
  now: () => number;
  secret?: string | null;
}) {
  const codes = new Map<string, { challenge: string; nonce: string; redirect: string }>();
  const calls: string[] = [];
  const fetch: FetchPort = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const answer = (status: number, data: unknown) => ({
      ok: status < 400,
      status,
      json: async () => data,
    });
    if (url === `${ISS}/.well-known/openid-configuration`)
      return answer(200, {
        issuer: ISS,
        authorization_endpoint: "https://login.example.org/authorize",
        token_endpoint: "https://login.example.org/token",
        jwks_uri: "https://login.example.org/keys",
        end_session_endpoint: "https://login.example.org/logout",
        token_endpoint_auth_methods_supported: ["client_secret_basic"],
      });
    if (url === "https://login.example.org/keys")
      return answer(200, { keys: opt.keys.map((k) => k.jwk) });
    if (url === "https://login.example.org/token") {
      const q = new URLSearchParams(init?.body);
      const secret = opt.secret === undefined ? "secret 123" : opt.secret;
      if (secret === null) {
        if (init?.headers?.authorization || q.get("client_id") !== "app-client")
          return answer(401, { error: "invalid_client" });
      } else if (
        init?.headers?.authorization !==
        `Basic ${Buffer.from(`app-client:${encodeURIComponent(secret)}`).toString("base64")}`
      )
        return answer(401, { error: "invalid_client" });
      const c = codes.get(q.get("code")!);
      if (!c) return answer(400, { error: "invalid_grant" });
      if (createHash("sha256").update(q.get("code_verifier")!).digest("base64url") !== c.challenge)
        return answer(400, { error: "invalid_grant", error_description: "PKCE" });
      if (q.get("redirect_uri") !== c.redirect) return answer(400, { error: "invalid_grant" });
      const s = Math.floor(opt.now() / 1000);
      return answer(200, {
        id_token: token(
          {
            iss: ISS,
            aud: "app-client",
            sub: "abc",
            exp: s + 300,
            iat: s,
            nonce: c.nonce,
            email: "sam@example.org",
            email_verified: true,
            name: "Sam Example",
            groups: ["app-admins"],
            ...opt.claims,
          },
          opt.signer ?? opt.keys[0]!,
        ),
      });
    }
    return answer(404, {});
  };
  /** The browser at the provider: returns the code for the request. */
  const approve = (url: string) => {
    const u = new URL(url);
    const code = `code-${codes.size}`;
    codes.set(code, {
      challenge: u.searchParams.get("code_challenge")!,
      nonce: u.searchParams.get("nonce")!,
      redirect: u.searchParams.get("redirect_uri")!,
    });
    return { code, state: u.searchParams.get("state")! };
  };
  return { fetch, approve, calls };
}

interface World {
  store: Store;
  log: AuditLog;
  accounts: Accounts;
  sessions: Sessions;
  oidc: Oidc;
  admin: Account;
}

async function world(
  p: ReturnType<typeof provider>,
  now: () => number,
  extra: Record<string, unknown> = {},
): Promise<World> {
  const store = memoryStore({ clock: now });
  const log = new AuditLog(store, now);
  const accounts = new Accounts(store, log, now);
  const sessions = new Sessions(store, log, now);
  const admin = await accounts.create(system, {
    email: "admin@example.org",
    name: "Admin",
    role: "admin",
  });
  const oidc = new Oidc({
    settings: memorySettings(),
    short: store.short,
    secrets: serverKeySecrets(Buffer.alloc(32, 7)),
    accounts,
    findAccount: (email) => store.accounts.findByEmail(email),
    sessions,
    log,
    fetch: p.fetch,
    clock: now,
    app: "Demo",
  });
  await oidc.save(
    {
      enabled: true,
      issuer: `${ISS}/`,
      clientId: "app-client",
      clientSecret: "secret 123",
      ...extra,
    },
    system,
  );
  return { store, log, accounts, sessions, oidc, admin };
}

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return failureCode(e);
  }
  return "no error";
};

describe("sign-in through an OpenID Connect provider (#39)", () => {
  it("issuer: https, http only in the home network", () => {
    expect(checkIssuer("https://login.example.org/x/v2.0/")).toBe(
      "https://login.example.org/x/v2.0",
    );
    expect(checkIssuer("http://keycloak.lan:8080/realms/demo")).toBe(
      "http://keycloak.lan:8080/realms/demo",
    );
    expect(checkIssuer("http://192.168.1.5/application/o/demo")).toBe(
      "http://192.168.1.5/application/o/demo",
    );
    expect(checkIssuer("http://auth.home.arpa/application/o/demo/")).toBe(
      "http://auth.home.arpa/application/o/demo",
    );
    for (const a of [
      "http://auth.home.arpa.example.org",
      "http://nas.fritz.box",
      "http://10.example.org",
      "http://100.64.1.2",
      "http://[2001:db8::1]",
      "http://login.example.org",
      "no url",
      "https://x.example.org/?a=1",
    ])
      expect(() => checkIssuer(a), a).toThrow(OidcError);
  });

  it("whole flow with PKCE, state, nonce and binding to the browser", async () => {
    let t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc, store } = await world(p, () => t);
    const view = await oidc.view();
    expect(view.secretSet).toBe(true);
    expect(view).not.toHaveProperty("clientSecret");
    expect(view.issuer).toBe(ISS);
    const s = await oidc.start(REDIRECT);
    const u = new URL(s.url);
    expect(u.origin + u.pathname).toBe("https://login.example.org/authorize");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("scope")).toBe("openid email profile");
    expect(u.searchParams.get("nonce")).toBeTruthy();
    const r = p.approve(s.url);
    // Another browser (no fitting binding): refused, and the state is used up.
    expect(await codeOf(oidc.callback(r, "other"))).toBe("other-browser");
    expect(await codeOf(oidc.callback(r, s.binding))).toBe("expired");
    const s2 = await oidc.start(REDIRECT, "/inbox");
    const done = await oidc.callback(p.approve(s2.url), s2.binding);
    expect(done).toEqual({
      identity: {
        sub: "abc",
        email: "sam@example.org",
        name: "Sam Example",
        groups: ["app-admins"],
      },
      next: "/inbox",
      reauth: false,
    });
    // Error from the provider
    const s3 = await oidc.start(REDIRECT);
    const state3 = new URL(s3.url).searchParams.get("state")!;
    await expect(
      oidc.callback({ state: state3, error: "access_denied", error_description: "no" }, s3.binding),
    ).rejects.toMatchObject({ code: "refused", values: { value: "access_denied (no)" } });
    // Expired after 10 minutes
    const s4 = await oidc.start(REDIRECT);
    t += 11 * 60_000;
    expect(await codeOf(oidc.callback(p.approve(s4.url), s4.binding))).toBe("expired");
    expect(await store.short.list("oidc-pending")).toEqual([]);
    expect(await oidc.logoutUrl(`${APP}/`)).toBe(
      "https://login.example.org/logout?client_id=app-client&post_logout_redirect_uri=https%3A%2F%2Fapp.example.org%2F",
    );
    // Discovery is cached: one fetch for all the sign-ins above.
    expect(p.calls.filter((c) => c.includes("openid-configuration"))).toHaveLength(1);
  });

  it("public client: no secret, PKCE only", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t, secret: null });
    const { oidc } = await world(p, () => t, { deleteClientSecret: true });
    expect((await oidc.view()).secretSet).toBe(false);
    const s = await oidc.start(REDIRECT);
    expect((await oidc.callback(p.approve(s.url), s.binding)).identity.email).toBe(
      "sam@example.org",
    );
  });

  it("fetches new keys when the provider rolled them; EC, PSS and Ed25519", async () => {
    const t = 1_800_000_000_000;
    const old = keyPair("rsa", "old");
    const fresh = keyPair("ec", "new");
    const keys = [old];
    const p = provider({ keys, signer: fresh, now: () => t });
    const { oidc } = await world(p, () => t);
    const s0 = await oidc.start(REDIRECT);
    await expect(oidc.callback(p.approve(s0.url), s0.binding)).rejects.toMatchObject({
      key: "tokenNoKey",
    });
    keys.push(fresh);
    const t2 = t + 2 * 60_000;
    const { oidc: oidc2 } = await world(p, () => t2);
    const s = await oidc2.start(REDIRECT);
    expect((await oidc2.callback(p.approve(s.url), s.binding)).identity.email).toBe(
      "sam@example.org",
    );
    const check = { issuer: ISS, clientId: "x", nonce: "n", now: t };
    const claims = { iss: ISS, aud: "x", sub: "s", exp: t / 1000 + 60, nonce: "n" };
    for (const kind of ["ed", "pss", "ec"] as const) {
      const k = keyPair(kind, kind);
      expect(verifyIdToken(token(claims, k), [k.jwk], check).sub).toBe("s");
    }
  });

  it("refuses wrong tokens", () => {
    const t = 1_800_000_000_000;
    const s = t / 1000;
    const k = keyPair("rsa", "k1");
    const stranger = keyPair("rsa", "k1");
    const check = { issuer: ISS, clientId: "app", nonce: "n1", now: t };
    const good = { iss: ISS, aud: "app", sub: "u", exp: s + 60, iat: s, nonce: "n1" };
    expect(verifyIdToken(token(good, k), [k.jwk], check).sub).toBe("u");
    expect(
      verifyIdToken(token({ ...good, aud: ["app", "other"], azp: "app" }, k), [k.jwk], check).sub,
    ).toBe("u");
    // Within the skew of one minute
    expect(verifyIdToken(token({ ...good, exp: s - 30 }, k), [k.jwk], check).sub).toBe("u");
    const wrong = (claims: Record<string, unknown>, key: string, with_ = k, header = {}) =>
      expect(() =>
        verifyIdToken(token({ ...good, ...claims }, with_, header), [k.jwk], check),
      ).toThrow(expect.objectContaining({ key, code: "token-invalid" }));
    wrong({}, "tokenSignature", stranger);
    wrong({ iss: "https://evil.example.org" }, "tokenIssuer");
    wrong({ aud: "other" }, "tokenAudience");
    wrong({ aud: ["app", "other"], azp: "other" }, "tokenAudience");
    wrong({ exp: s - 120 }, "tokenExpired");
    wrong({ exp: undefined }, "tokenExpired");
    wrong({ iat: s + 3600 }, "tokenFuture");
    wrong({ nonce: "n2" }, "tokenNonce");
    wrong({ sub: "" }, "tokenSubject");
    wrong({}, "tokenAlgorithm", k, { alg: "none" });
    wrong({}, "tokenAlgorithm", k, { alg: "HS256" });
    wrong({}, "tokenAlgorithm", k, { alg: "constructor" });
    expect(() => verifyIdToken("a.b", [k.jwk], check)).toThrow(OidcError);
    // Signature with other content
    const [h, , sig] = token(good, k).split(".");
    expect(() =>
      verifyIdToken(`${h}.${b64({ ...good, sub: "admin" })}.${sig}`, [k.jwk], check),
    ).toThrow(expect.objectContaining({ key: "tokenSignature" }));
  });

  it("only a verified e-mail counts; the sign-in name only when switched on (Entra ID)", () => {
    expect(
      identityFrom({ sub: "1", email: "Sam@Example.org", email_verified: true }, "groups").email,
    ).toBe("sam@example.org");
    expect(() => identityFrom({ sub: "1", email: "sam@example.org" }, "groups")).toThrow(
      expect.objectContaining({ key: "emailUnverified", code: "email-missing" }),
    );
    expect(() =>
      identityFrom({ sub: "1", email: "sam@example.org", email_verified: false }, "groups"),
    ).toThrow(expect.objectContaining({ key: "emailUnverified" }));
    expect(() =>
      identityFrom({ sub: "1", preferred_username: "Sam@Example.org" }, "groups"),
    ).toThrow(expect.objectContaining({ key: "emailMissing" }));
    const entra = identityFrom(
      { sub: "1", preferred_username: "Sam@Example.org", given_name: "Sam", family_name: "E" },
      "groups",
      { signInName: true },
    );
    expect(entra).toMatchObject({ email: "sam@example.org", name: "Sam E" });
    expect(() =>
      identityFrom(
        { sub: "1", preferred_username: "sam@example.org", email_verified: false },
        "groups",
        { signInName: true },
      ),
    ).toThrow(OidcError);
    expect(
      identityFrom({ sub: "1", email: "a@example.org", email_verified: true, roles: "x" }, "roles")
        .groups,
    ).toEqual(["x"]);
  });

  it("provider messages go to the log only shortened and printable", () => {
    expect(providerMessage("access_denied", `line 1\nline 2‮${"x".repeat(300)}`).length).toBe(
      "access_denied ()".length + 120,
    );
    expect(providerMessage("access_denied", "a\nb‮c")).not.toMatch(/[\n‮]/u);
    expect(providerMessage("<script>", "x")).toBe("unknown (x)");
  });

  it("matches accounts: existing, unknown with and without creating, admin group, locked", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc, accounts, store, admin } = await world(p, () => t);
    const id = (email: string, groups: string[] = []) => ({ sub: "x", email, name: "", groups });
    // Existing account; the second factor is not asked, a session starts at once.
    const r = await oidc.signIn(id("admin@example.org"), here);
    expect(r.account.id).toBe(admin.id);
    expect(r.token).toMatch(/^bas_s_/u);
    expect((await store.accounts.get(admin.id))!.lastSignInAt).toBe(t);
    // Unknown, without creating
    expect(await codeOf(oidc.signIn(id("new@example.org"), here))).toBe("no-account");
    expect(await store.accounts.findByEmail("new@example.org")).toBeNull();
    // Unknown, with creating: the role of new accounts
    await oidc.save({ createAccounts: true }, system);
    const created = await oidc.signIn(
      { sub: "y", email: "new@example.org", name: "New Person", groups: [] },
      here,
    );
    expect(created.account).toMatchObject({ role: "person", name: "New Person" });
    // The admin role follows the group
    await oidc.save({ adminGroup: "app-admins" }, system);
    const it1 = await oidc.signIn(id("it@example.org", ["app-admins"]), here);
    expect(it1.account.role).toBe("admin");
    expect((await oidc.signIn(id("new@example.org", ["app-admins"]), here)).account.role).toBe(
      "admin",
    );
    expect((await oidc.signIn(id("it@example.org"), here)).account.role).toBe("person");
    expect((await oidc.signIn(id("admin@example.org"), here)).account.role).toBe("person");
    // The last active admin keeps the role.
    expect((await oidc.signIn(id("new@example.org"), here)).account.role).toBe("admin");
    // Empty group: roles only in the app.
    await oidc.save({ adminGroup: "" }, system);
    expect((await oidc.signIn(id("it@example.org", ["app-admins"]), here)).account.role).toBe(
      "person",
    );
    // Locked
    const it = (await store.accounts.findByEmail("it@example.org"))!;
    await accounts.lock(system, it.id);
    expect(await codeOf(oidc.signIn(id("it@example.org"), here))).toBe("locked");
  });

  it("password sign-in only for admins as emergency access", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc, admin } = await world(p, () => t);
    const person = { role: "person" as const };
    expect(await oidc.passwordAllowed(person)).toBe(true);
    await oidc.save({ passwordOnlyAdmins: true }, system);
    expect(await oidc.passwordAllowed(person)).toBe(false);
    expect(await oidc.passwordAllowed(admin)).toBe(true);
    await oidc.save({ enabled: false }, system);
    expect(await oidc.passwordAllowed(person)).toBe(true);
    expect(await oidc.button()).toBeNull();
  });

  it("refuses to switch on without issuer and client ID; keeps or deletes the secret", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc } = await world(p, () => t);
    await expect(oidc.save({ clientId: "" }, system)).rejects.toMatchObject({
      key: "switchOnIncomplete",
    });
    await oidc.save({ clientSecret: "" }, system);
    expect((await oidc.view()).secretSet).toBe(true);
    await oidc.save({ deleteClientSecret: true }, system);
    expect((await oidc.view()).secretSet).toBe(false);
    await expect(oidc.save({ issuer: "http://login.example.org" }, system)).rejects.toMatchObject({
      key: "issuerHttps",
    });
  });

  it("routes: start, callback with session cookie, failure page, sign-out at the provider", async () => {
    const t = 1_800_000_000_000;
    const p = provider({
      keys: [keyPair("rsa", "k1")],
      now: () => t,
      claims: { email: "admin@example.org" },
    });
    const { oidc, log, admin, sessions } = await world(p, () => t);
    const handle = oidcRoutes(oidc, {
      authenticate: async () => null,
      site: "Demo",
      session: async (req) =>
        (
          await sessions.authenticate(
            /__Host-bas_session=([^;]+)/u.exec(req.headers.get("cookie") ?? "")?.[1],
          )
        )?.session ?? null,
      signOut: (s) => sessions.signOut(s),
    });
    const info = { address: "192.0.2.17", origin: APP, https: true };
    const start = (await handle(new Request(`${APP}/signin/provider?next=//evil`), info))!;
    expect(start.status).toBe(303);
    const binding = /bas_oidc=([^;]+)/u.exec(start.headers.get("set-cookie")!)![1]!;
    const back = p.approve(start.headers.get("location")!);
    expect(new URL(start.headers.get("location")!).searchParams.get("redirect_uri")).toBe(REDIRECT);
    const cb = (await handle(
      new Request(`${REDIRECT}?code=${back.code}&state=${back.state}`, {
        headers: { cookie: `bas_oidc=${binding}` },
      }),
      info,
    ))!;
    expect(cb.status).toBe(303);
    expect(cb.headers.get("location")).toBe("/");
    const cookies = cb.headers.getSetCookie();
    const session = cookies.find((c) => c.startsWith("__Host-bas_session="))!;
    expect(session).toMatch(/HttpOnly; SameSite=Lax; Max-Age=2592000; Secure/u);
    const entries = await log.read(admin, { action: "signin.provider" });
    expect(entries[0]).toMatchObject({ result: "ok", actor: admin.id });
    // Replayed: the state is used up; the page shows only the fixed sentence.
    const again = (await handle(
      new Request(`${REDIRECT}?code=${back.code}&state=${back.state}`, {
        headers: { cookie: `bas_oidc=${binding}`, "accept-language": "de" },
      }),
      info,
    ))!;
    expect(again.status).toBe(400);
    expect(await again.text()).toContain("Die Anmeldung beim Anbieter ist abgelaufen.");
    expect((await log.read(admin, { action: "signin.provider" }))[0]).toMatchObject({
      result: "refused",
      details: { reason: "expired" },
    });
    // A provider's text never reaches the page.
    const s2 = (await handle(new Request(`${APP}/signin/provider`), info))!;
    const b2 = /bas_oidc=([^;]+)/u.exec(s2.headers.get("set-cookie")!)![1]!;
    const st2 = new URL(s2.headers.get("location")!).searchParams.get("state")!;
    const refused = (await handle(
      new Request(
        `${REDIRECT}?state=${st2}&error=access_denied&error_description=Visit+evil.example.net`,
        { headers: { cookie: `bas_oidc=${b2}` } },
      ),
      info,
    ))!;
    const page = await refused.text();
    expect(page).toContain("The provider did not confirm the sign-in.");
    expect(page).not.toContain("evil");
    // Sign-out: also at the provider
    const token = session.split(";")[0]!.split("=")[1]!;
    const out = (await handle(
      new Request(`${APP}/signin/provider/signout`, {
        method: "POST",
        headers: { cookie: `__Host-bas_session=${token}; bas_oidc_signed_in=1`, origin: APP },
      }),
      info,
    ))!;
    expect(out.headers.get("location")).toMatch(/^https:\/\/login\.example\.org\/logout\?/u);
    expect(await sessions.authenticate(token)).toBeNull();
  });

  it("asks for the second factor of the app after the provider, without a session before", async () => {
    const t = 1_800_000_000_000;
    const p = provider({
      keys: [keyPair("rsa", "k1")],
      now: () => t,
      claims: { email: "admin@example.org" },
    });
    const { oidc, sessions } = await world(p, () => t);
    sessions.rules = {
      toSetUp: async () => ({ state: "ok", needs: null }),
      secondStep: async () => "bas_p_made-up",
    };
    const handle = oidcRoutes(oidc, { authenticate: async () => null, site: "Demo" });
    const info = { address: "192.0.2.17", origin: APP, https: true };
    const start = (await handle(new Request(`${APP}/signin/provider?next=/list`), info))!;
    const binding = /bas_oidc=([^;]+)/u.exec(start.headers.get("set-cookie")!)![1]!;
    const back = p.approve(start.headers.get("location")!);
    const cb = (await handle(
      new Request(`${REDIRECT}?code=${back.code}&state=${back.state}`, {
        headers: { cookie: `bas_oidc=${binding}` },
      }),
      info,
    ))!;
    expect(cb.headers.get("location")).toBe("/signin/code?next=%2Flist");
    const cookies = cb.headers.getSetCookie().join("\n");
    expect(cookies).toMatch(/bas_pending=bas_p_made-up; Path=\/signin; HttpOnly; .*Secure/u);
    expect(cookies).not.toContain("bas_session=");
  });

  it("fresh sign-in (#42): the provider must ask again, and the new session replaces the old", async () => {
    const t = 1_800_000_000_000;
    const claims: Record<string, unknown> = { email: "admin@example.org" };
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t, claims });
    const { oidc, sessions, admin } = await world(p, () => t);
    const cookieOf = (req: Request) =>
      /__Host-bas_session=([^;]+)/u.exec(req.headers.get("cookie") ?? "")?.[1];
    const handle = oidcRoutes(oidc, {
      authenticate: async () => null,
      site: "Demo",
      session: async (req) => (await sessions.authenticate(cookieOf(req)))?.session ?? null,
      signOut: (s) => sessions.signOut(s),
    });
    const info = { address: "192.0.2.17", origin: APP, https: true };
    const old = await sessions.start(admin, { address: "192.0.2.17", userAgent: "t" });
    const run = async () => {
      const start = (await handle(
        new Request(`${APP}/signin/provider?next=%2Fsettings&fresh=1`),
        info,
      ))!;
      const location = new URL(start.headers.get("location")!);
      expect(location.searchParams.get("prompt")).toBe("login");
      expect(location.searchParams.get("max_age")).toBe("0");
      const binding = /bas_oidc=([^;]+)/u.exec(start.headers.get("set-cookie")!)![1]!;
      const back = p.approve(location.toString());
      return (await handle(
        new Request(`${REDIRECT}?code=${back.code}&state=${back.state}`, {
          headers: { cookie: `bas_oidc=${binding}; __Host-bas_session=${old.token}` },
        }),
        info,
      ))!;
    };
    // The provider answered from an old sign-in: refused.
    claims.auth_time = Math.floor(t / 1000) - 600;
    expect((await run()).status).toBe(400);
    expect(await sessions.authenticate(old.token)).not.toBeNull();

    claims.auth_time = Math.floor(t / 1000) - 10;
    const done = await run();
    expect(done.headers.get("location")).toBe("/settings");
    const token = /__Host-bas_session=([^;]+)/u.exec(done.headers.getSetCookie().join("\n"))![1]!;
    expect(sessions.isFresh((await sessions.authenticate(token))!.session)).toBe(true);
    expect(await sessions.authenticate(old.token)).toBeNull();
  });

  it("admin routes: settings with redirect URI and presets, save, test connection", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc, admin } = await world(p, () => t);
    let who: Actor | null = null;
    const handle = oidcRoutes(oidc, { authenticate: async () => who, site: "Demo" });
    const info = { address: "192.0.2.17", origin: APP, https: true };
    expect((await handle(new Request(`${APP}/api/oidc`), info))!.status).toBe(401);
    who = { account: { ...admin, role: "person" }, via: "session", viaId: "s" };
    expect((await handle(new Request(`${APP}/api/oidc`), info))!.status).toBe(403);
    who = { account: admin, via: "session", viaId: "s" };
    // Saving decides who signs in as whom: only after a fresh sign-in, and only with full administration.
    const save = (handler: typeof handle) =>
      handler(
        new Request(`${APP}/api/oidc`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ buttonLabel: "Not saved" }),
        }),
        info,
      );
    const stale = (await save(handle))!;
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ code: "not-fresh" });
    who = { ...who, fresh: true };
    const part = oidcRoutes(oidc, {
      authenticate: async () => who,
      site: "Demo",
      adminAreas: { isFull: async () => false },
    });
    const some = (await save(part))!;
    expect(some.status).toBe(403);
    expect(await some.json()).toMatchObject({ error: "fullAdminOnly" });
    expect((await oidc.view()).buttonLabel).not.toBe("Not saved");
    const got = (await (await handle(
      new Request(`${APP}/api/oidc`, { headers: { "accept-language": "de" } }),
      info,
    ))!.json()) as Record<string, unknown> & { presets: { id: string; guide: string }[] };
    expect(got).toMatchObject({
      redirectUri: REDIRECT,
      postLogoutUri: `${APP}/`,
      secretSet: true,
    });
    expect(JSON.stringify(got)).not.toContain("secret 123");
    expect(got.presets.map((x) => x.id)).toEqual([
      "entra",
      "google",
      "keycloak",
      "authentik",
      "authelia",
      "other",
    ]);
    expect(got.presets[1]!.guide).toContain("Google liefert keine Gruppen");
    const put = (await handle(
      new Request(`${APP}/api/oidc`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ buttonLabel: "Mit Demo-Konto", issuer: "nope" }),
      }),
      info,
    ))!;
    expect(put.status).toBe(422);
    expect(await put.json()).toMatchObject({ error: "issuerInvalid" });
    const put2 = (await handle(
      new Request(`${APP}/api/oidc`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ buttonLabel: "Mit Demo-Konto" }),
      }),
      info,
    ))!;
    expect(await put2.json()).toMatchObject({ buttonLabel: "Mit Demo-Konto" });
    expect(await oidc.button()).toEqual({ label: "Mit Demo-Konto", href: "/signin/provider" });
    const test = (await handle(new Request(`${APP}/api/oidc/test`, { method: "POST" }), info))!;
    expect(await test.json()).toMatchObject({
      issuer: ISS,
      keys: 1,
      logout: true,
      message: `Connection works: ${ISS}, 1 key(s), signing out at the provider possible.`,
    });
    expect(await handle(new Request(`${APP}/elsewhere`), info)).toBeUndefined();
  });

  it("an unreachable provider is a fixed code, not its text", async () => {
    const t = 1_800_000_000_000;
    const p = provider({ keys: [keyPair("rsa", "k1")], now: () => t });
    const { oidc } = await world(p, () => t);
    const down = new Oidc({
      ...(oidc as unknown as { options: ConstructorParameters<typeof Oidc>[0] }).options,
      fetch: async () => {
        throw new Error("connect ECONNREFUSED");
      },
    });
    expect(await codeOf(down.start(REDIRECT))).toBe("unreachable");
    await expect(down.test()).rejects.toMatchObject({ key: "unreachable", status: 502 });
  });
});

describe("the provider without accounts (#569)", () => {
  it("returns the checked claims and the access token, once, and names each request", async () => {
    const now = 1_700_000_000_000;
    const p = provider({ keys: [keyPair("ec", "k1")], now: () => now });
    const purposes: (string | undefined)[] = [];
    const secrets = serverKeySecrets(Buffer.alloc(32, 7));
    const client = new OidcClient({
      short: memoryStore({ clock: () => now }).short,
      secrets,
      clock: () => now,
      fetch: async (url, init, purpose) => {
        purposes.push(purpose);
        const r = await p.fetch(url, init);
        if (purpose !== "token") return r;
        const data = (await r.json()) as object;
        return { ...r, json: async () => ({ ...data, access_token: "for-a-picture" }) };
      },
    });
    const access = {
      issuer: ISS,
      clientId: "app-client",
      clientSecret: secrets.seal("secret 123"),
    };
    const { url, binding } = await client.start(access, REDIRECT, { next: "/inbox" });
    const back = p.approve(url);
    expect(await client.redeem(access, back, binding)).toMatchObject({
      claims: { sub: "abc", email: "sam@example.org" },
      accessToken: "for-a-picture",
      next: "/inbox",
      reauth: false,
    });
    expect(purposes).toEqual(["discovery", "token", "keys"]);
    await expect(client.redeem(access, back, binding)).rejects.toMatchObject({ code: "expired" });
    expect(await client.test(ISS)).toEqual({ issuer: ISS, logout: true, keys: 1 });
    expect(await client.logoutUrl(access, APP)).toContain("client_id=app-client");
  });
});
