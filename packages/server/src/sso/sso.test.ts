import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { oauthRoutes } from "../oauth/http.js";
import { MCP_SCOPES, OAuthServer } from "../oauth/server.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { type KeyRing, signingKeyKind } from "./keys.js";
import { SSO_KEYS, memorySettings, serverKeySecrets, type SettingsPort } from "./ports.js";
import { ID_TOKEN_MS, IdentityProvider, OPENID_SCOPE } from "./provider.js";
import { ssoRoutes } from "./routes.js";
import { texts } from "./texts.js";

const ISSUER = "https://hub.example.org";
const APP_CALLBACK = "https://docs.example.org/signin/provider/callback";
const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account, fresh = true): Actor => ({
  account,
  via: "session",
  viaId: "s1",
  fresh,
});

/** A small relying party: checks an ID token the way an app of the home does (signature from JWKS, claims). */
function relyingPartyCheck(
  token: string,
  jwks: { keys: Record<string, unknown>[] },
  expect: { issuer: string; clientId: string; nonce: string; now: number },
): Record<string, unknown> {
  const [h, p, s] = token.split(".");
  const header = JSON.parse(Buffer.from(h!, "base64url").toString()) as {
    alg: string;
    kid: string;
  };
  if (header.alg !== "ES256") throw new Error("alg");
  const jwk = jwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("kid");
  const key = createPublicKey({ key: jwk as never, format: "jwk" });
  const ok = verify(
    "sha256",
    Buffer.from(`${h}.${p}`),
    { key, dsaEncoding: "ieee-p1363" },
    Buffer.from(s!, "base64url"),
  );
  if (!ok) throw new Error("signature");
  const claims = JSON.parse(Buffer.from(p!, "base64url").toString()) as Record<string, unknown>;
  if (claims.iss !== expect.issuer) throw new Error("iss");
  if (claims.aud !== expect.clientId) throw new Error("aud");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < expect.now) throw new Error("exp");
  if (claims.nonce !== expect.nonce) throw new Error("nonce");
  return claims;
}

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

describe("single sign-on: one app as identity provider", () => {
  let store: Store;
  let now: number;
  let accounts: Accounts;
  let oauth: OAuthServer;
  let settings: SettingsPort;
  let idp: IdentityProvider;
  let handle: (req: Request) => Promise<Response | undefined>;
  let ada: Account;
  let bo: Account;
  let events: string[];
  const serverKey = randomBytes(32);

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    store = memoryStore({ clock });
    const log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    oauth = new OAuthServer(store, log, {
      issuer: ISSUER,
      clock,
      scopes: [...MCP_SCOPES, OPENID_SCOPE],
    });
    settings = memorySettings();
    events = [];
    idp = new IdentityProvider({
      oauth,
      store,
      settings,
      secrets: serverKeySecrets(serverKey),
      clock,
      log: { record: (e) => void events.push(e.action) },
    });
    handle = ssoRoutes(idp, {
      oauth,
      oauthRoutes: oauthRoutes(oauth),
      authenticate: async (req) => {
        const who = req.headers.get("x-who");
        return who === "ada"
          ? as(ada)
          : who === "ada-stale"
            ? as(ada, false)
            : who === "bo"
              ? as(bo)
              : null;
      },
    });
  });
  afterEach(() => store.close());

  const get = async (path: string, headers: Record<string, string> = {}) =>
    (await handle(new Request(ISSUER + path, { headers })))!;
  const send = async (method: string, path: string, body: unknown, who = "ada") =>
    (await handle(
      new Request(ISSUER + path, {
        method,
        headers: { "content-type": "application/json", "x-who": who },
        body: body === undefined ? null : JSON.stringify(body),
      }),
    ))!;

  const fixedApp = async (home = true) => {
    const { client, secret } = await oauth.createFixedClient(as(ada), {
      name: "Docs",
      redirectUris: [APP_CALLBACK],
    });
    if (home) await idp.setHomeApp(as(ada), client.id, true);
    return { clientId: client.id, secret: secret! };
  };

  /** Browser part and token exchange, as an app of the home does it with `client_secret_basic`. */
  const signIn = async (
    app: { clientId: string; secret: string },
    who: Account = ada,
    scope = "openid email profile",
  ) => {
    const { verifier, challenge } = pkce();
    const nonce = randomBytes(16).toString("base64url");
    const q = new URLSearchParams({
      response_type: "code",
      client_id: app.clientId,
      redirect_uri: APP_CALLBACK,
      scope,
      state: "st4te",
      nonce,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const res = await get(`/oauth/authorize?${q}`);
    expect(res.status).toBe(302);
    const id = new URL(res.headers.get("location")!).searchParams.get("request")!;
    const info = await oauth.request(as(who), id);
    const back = new URL((await oauth.decide(as(who), id, { allow: true }))!);
    const token = await handle(
      new Request(`${ISSUER}/oauth/token`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          authorization: `Basic ${Buffer.from(`${app.clientId}:${app.secret}`).toString("base64")}`,
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: back.searchParams.get("code")!,
          redirect_uri: APP_CALLBACK,
          code_verifier: verifier,
        }).toString(),
      }),
    );
    expect(token!.status).toBe(200);
    const body = (await token!.json()) as Record<string, string>;
    return { body, nonce, consent: info };
  };

  it("publishes discovery and keys", async () => {
    const d = (await (await get("/.well-known/openid-configuration")).json()) as Record<
      string,
      unknown
    >;
    expect(d.issuer).toBe(ISSUER);
    expect(d.jwks_uri).toBe(`${ISSUER}/oauth/jwks`);
    expect(d.userinfo_endpoint).toBe(`${ISSUER}/oauth/userinfo`);
    expect(d.id_token_signing_alg_values_supported).toEqual(["ES256"]);
    expect(d.token_endpoint).toBe(`${ISSUER}/oauth/token`);
    expect(d.scopes_supported).toContain("openid");
    const jwks = (await (await get("/oauth/jwks")).json()) as { keys: Record<string, unknown>[] };
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });
    expect(JSON.stringify(jwks)).not.toMatch(/"d"/u);
    // The private key is stored sealed only.
    const ring = (await settings.get<KeyRing>(SSO_KEYS.keys))!;
    expect(ring.current.sealed).toMatch(/^v1\./u);
    expect(JSON.stringify(ring)).not.toContain("PRIVATE KEY");
  });

  it("refuses to start without the openid scope on the OAuth server", () => {
    const bare = new OAuthServer(store, new AuditLog(store, () => now), { issuer: ISSUER });
    expect(
      () =>
        new IdentityProvider({
          oauth: bare,
          store,
          settings,
          secrets: serverKeySecrets(serverKey),
        }),
    ).toThrow(/OPENID_SCOPE/u);
  });

  it("signs an app of this home in with an ID token and userinfo", async () => {
    await store.sessions.create({
      id: "s1",
      tokenHash: "x",
      accountId: ada.id,
      createdAt: now - 60_000,
      lastUsedAt: now,
      expiresAt: now + 3600_000,
      userAgent: "",
      address: "",
      freshUntil: null,
    });
    const app = await fixedApp();
    const { body, nonce, consent } = await signIn(app);
    expect(consent?.scopes.map((s) => s.name)).toEqual(["openid"]);
    expect(body.scope).toBe("openid");
    const jwks = (await (await get("/oauth/jwks")).json()) as { keys: Record<string, unknown>[] };
    const claims = relyingPartyCheck(body.id_token!, jwks, {
      issuer: ISSUER,
      clientId: app.clientId,
      nonce,
      now,
    });
    expect(claims).toMatchObject({
      sub: ada.id,
      email: "ada@example.org",
      email_verified: true,
      name: "Ada Demo",
      groups: ["admin"],
      role: "admin",
      iat: now / 1000,
      exp: (now + ID_TOKEN_MS) / 1000,
      auth_time: (now - 60_000) / 1000,
    });
    const atHash = createHash("sha256")
      .update(body.access_token!)
      .digest()
      .subarray(0, 16)
      .toString("base64url");
    expect(claims.at_hash).toBe(atHash);
    const info = await get("/oauth/userinfo", { authorization: `Bearer ${body.access_token}` });
    expect(info.status).toBe(200);
    expect(await info.json()).toMatchObject({
      sub: ada.id,
      email: "ada@example.org",
      groups: ["admin"],
    });
    expect(events).toContain("sso.id-token");
    // The openid scope gives nothing at the MCP endpoint.
    expect((await oauth.authenticate(body.access_token))?.scopes).toEqual(["openid"]);
  });

  it("gives a person without admin rights no admin group", async () => {
    const { body } = await signIn(await fixedApp(), bo);
    const claims = JSON.parse(Buffer.from(body.id_token!.split(".")[1]!, "base64url").toString());
    expect(claims.groups).toEqual([]);
    expect(claims.role).toBe("person");
  });

  it("gives no ID token to a fixed app that is not marked", async () => {
    const app = await fixedApp(false);
    const { body, consent } = await signIn(app, ada, "openid mcp:read");
    expect(body.id_token).toBeUndefined();
    expect(body.scope).toBe("mcp:read");
    expect(consent?.scopes.map((s) => s.name)).toEqual(["mcp:read"]);
    const info = await get("/oauth/userinfo", { authorization: `Bearer ${body.access_token}` });
    expect(info.status).toBe(403);
  });

  it("takes openid out for self-registered apps and never lets them be marked", async () => {
    const reg = await handle(
      new Request(`${ISSUER}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Some connector",
          redirect_uris: [APP_CALLBACK],
          token_endpoint_auth_method: "none",
        }),
      }),
    );
    const clientId = String(((await reg!.json()) as { client_id: string }).client_id);
    await expect(idp.setHomeApp(as(ada), clientId, true)).rejects.toThrow();
    const { challenge } = pkce();
    const alone = await get(
      `/oauth/authorize?${new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: APP_CALLBACK,
        scope: "openid",
        code_challenge: challenge,
        code_challenge_method: "S256",
      })}`,
    );
    expect(new URL(alone.headers.get("location")!).searchParams.get("error")).toBe("invalid_scope");
    const none = await idp.beforeAuthorize(new URLSearchParams({ client_id: clientId }));
    expect(none?.get("scope")).toBe("mcp:read mcp:write");
    const kept = await idp.beforeAuthorize(
      new URLSearchParams({ client_id: clientId, scope: "mcp:read offline_access" }),
    );
    expect(kept).toBeNull();
    const mixed = await idp.beforeAuthorize(
      new URLSearchParams({ client_id: clientId, scope: "openid mcp:read offline_access" }),
    );
    expect(mixed?.get("scope")).toBe("mcp:read offline_access");
  });

  it("stops ID tokens when the mark is taken away", async () => {
    const app = await fixedApp();
    const { body } = await signIn(app);
    await idp.setHomeApp(as(ada), app.clientId, false);
    expect(
      (await get("/oauth/userinfo", { authorization: `Bearer ${body.access_token}` })).status,
    ).toBe(403);
    expect((await get("/oauth/userinfo", { authorization: "Bearer nope" })).status).toBe(401);
  });

  it("rotates keys and keeps the previous one published", async () => {
    const app = await fixedApp();
    const first = await signIn(app);
    const kidOf = (t: string) =>
      JSON.parse(Buffer.from(t.split(".")[0]!, "base64url").toString()).kid;
    const oldKid = kidOf(first.body.id_token!);
    await idp.rotateKey(as(ada));
    const second = await signIn(app);
    expect(kidOf(second.body.id_token!)).not.toBe(oldKid);
    let jwks = (await (await get("/oauth/jwks")).json()) as { keys: { kid: string }[] };
    expect(jwks.keys.map((k) => k.kid)).toEqual([kidOf(second.body.id_token!), oldKid]);
    relyingPartyCheck(first.body.id_token!, jwks, {
      issuer: ISSUER,
      clientId: app.clientId,
      nonce: first.nonce,
      now,
    });
    await idp.rotateKey(as(ada));
    jwks = (await (await get("/oauth/jwks")).json()) as { keys: { kid: string }[] };
    expect(jwks.keys.map((k) => k.kid)).not.toContain(oldKid);
    expect(events).toContain("sso.key.rotate");
  });

  it("makes a new key when the stored one cannot be opened", async () => {
    const app = await fixedApp();
    await signIn(app);
    const before = (await settings.get<KeyRing>(SSO_KEYS.keys))!.current.kid;
    const other = new IdentityProvider({
      oauth,
      store,
      settings,
      secrets: serverKeySecrets(randomBytes(32)),
      clock: () => now,
    });
    const token = await other.keys.sign({ sub: "x" });
    const ring = (await settings.get<KeyRing>(SSO_KEYS.keys))!;
    expect(ring.current.kid).not.toBe(before);
    expect(ring.previous?.kid).toBe(before);
    expect(JSON.parse(Buffer.from(token.split(".")[0]!, "base64url").toString()).kid).toBe(
      ring.current.kid,
    );
  });

  it("is a kind for Workbench → Encryption", async () => {
    await idp.jwks();
    await idp.rotateKey(as(ada));
    const kind = signingKeyKind(settings);
    const listed = await kind.list();
    expect(listed.map((v) => v.ref)).toEqual(["current", "previous"]);
    await kind.replace([{ ref: "current", before: listed[0]!.value!, value: "v1.a.b.c" }]);
    const ring = (await settings.get<KeyRing>(SSO_KEYS.keys))!;
    expect(ring.current.sealed).toBe("v1.a.b.c");
    expect(ring.previous?.sealed).toBe(listed[1]!.value);
  });

  it("lets admins mark apps and rotate keys through the routes", async () => {
    const app = await fixedApp(false);
    expect((await send("GET", "/api/sso", undefined, "nobody")).status).toBe(401);
    const denied = await send("GET", "/api/sso", undefined, "bo");
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as { message: string }).message).toBe(texts.en.adminsOnly);
    const stale = await send(
      "PUT",
      `/api/sso/apps/${app.clientId}`,
      { homeApp: true },
      "ada-stale",
    );
    expect(stale.status).toBe(403);
    expect(((await stale.json()) as { error: string }).error).toBe("freshSignIn");
    const ok = await send("PUT", `/api/sso/apps/${app.clientId}`, { homeApp: true });
    expect(ok.status).toBe(200);
    expect(await idp.isHomeApp(app.clientId)).toBe(true);
    expect((await send("PUT", "/api/sso/apps/unknown", { homeApp: true })).status).toBe(404);
    expect((await send("PUT", `/api/sso/apps/${app.clientId}`, { on: 1 })).status).toBe(400);
    const view = (await (await send("GET", "/api/sso", undefined)).json()) as {
      issuer: string;
      apps: { id: string; homeApp: boolean }[];
    };
    expect(view.issuer).toBe(ISSUER);
    expect(view.apps).toEqual([expect.objectContaining({ id: app.clientId, homeApp: true })]);
    const rotated = await send("POST", "/api/sso/keys/rotate", undefined);
    expect(((await rotated.json()) as { keys: unknown[] }).keys).toHaveLength(2);
    expect((await send("DELETE", "/api/sso", undefined)).status).toBe(405);
    // Other paths go on to the OAuth handler, or are not ours.
    expect((await get("/.well-known/oauth-authorization-server")).status).toBe(200);
    expect(await handle(new Request(`${ISSUER}/elsewhere`))).toBeUndefined();
  });

  it("has every text in English and German", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const value of Object.values(texts.de)) expect(value.trim()).not.toBe("");
  });
});
