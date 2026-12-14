import { Forbidden, NotFresh } from "../errors.js";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { isDocumentId, readDocument } from "./client-document.js";
import { type AssistantsAnswer, assistantsRoutes } from "./assistants-routes.js";
import { bearerOf, oauthRoutes, unauthorized } from "./http.js";
import { CLAUDE_CALLBACK, goodRedirect, redirectMatches } from "./redirects.js";
import { ACCESS_MS, CODE_MS, OAuthServer, REFRESH_MS } from "./server.js";

const ISSUER = "https://demo.example";

interface Tokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
}
const system: Actor = { account: null, via: "system", viaId: null };
const as = (account: Account): Actor => ({ account, via: "session", viaId: "s1", fresh: true });

describe("return addresses", () => {
  it("takes https, loopback and app schemes, not dangerous ones", () => {
    expect(goodRedirect(CLAUDE_CALLBACK)).toBe(true);
    expect(goodRedirect("http://localhost:3118/callback")).toBe(true);
    expect(goodRedirect("myapp:/cb")).toBe(true);
    expect(goodRedirect("http://demo.example/cb")).toBe(false);
    expect(goodRedirect("javascript:alert(1)")).toBe(false);
    expect(goodRedirect("https://demo.example/cb#x")).toBe(false);
  });
  it("matches a loopback on any port, everything else exactly", () => {
    expect(redirectMatches("http://127.0.0.1/cb", "http://127.0.0.1:51234/cb")).toBe(true);
    expect(redirectMatches("http://127.0.0.1/cb", "http://127.0.0.1:51234/other")).toBe(false);
    expect(redirectMatches("https://a.example/cb", "https://a.example:444/cb")).toBe(false);
  });
});

describe("client ID metadata documents", () => {
  it("only fetches https addresses with a path off this network", () => {
    expect(isDocumentId("https://app.example/oauth/client.json")).toBe(true);
    expect(isDocumentId("https://app.example/")).toBe(false);
    expect(isDocumentId("http://app.example/client.json")).toBe(false);
    expect(isDocumentId("https://localhost/client.json")).toBe(false);
    expect(isDocumentId("https://10.1.2.3/client.json")).toBe(false);
    expect(isDocumentId("https://[::1]/client.json")).toBe(false);
  });
  it("refuses a document for another address or with a secret", () => {
    const id = "https://app.example/c.json";
    expect(() => readDocument(id, { client_id: "https://evil.example/c.json" })).toThrow();
    expect(() =>
      readDocument(id, { client_id: id, redirect_uris: [CLAUDE_CALLBACK], client_secret: "x" }),
    ).toThrow();
    expect(
      readDocument(id, { client_id: id, redirect_uris: [CLAUDE_CALLBACK] }).redirectUris,
    ).toEqual([CLAUDE_CALLBACK]);
  });
});

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

describe.each(stores)("%s store: OAuth for MCP", (_name, open) => {
  let store: Store;
  let done: () => void;
  let now: number;
  let log: AuditLog;
  let accounts: Accounts;
  let oauth: OAuthServer;
  let handle: (req: Request) => Promise<Response | null>;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    ({ store, done } = open(clock));
    log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
    oauth = new OAuthServer(store, log, {
      issuer: ISSUER,
      resourceName: "Demo",
      clock,
      pairing: "open",
      scopesFor: (a) => (a.role === "admin" ? ["mcp:read", "mcp:write"] : ["mcp:read"]),
      metadataDocuments: {
        fetch: async (url) => ({
          client_id: url,
          client_name: "Doc app",
          redirect_uris: [CLAUDE_CALLBACK],
        }),
      },
    });
    accounts.onAccessEnded((id) => oauth.endAccount(id));
    handle = oauthRoutes(oauth);
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  const get = (path: string) => handle(new Request(ISSUER + path));
  const post = (path: string, body: Record<string, string>, headers: Record<string, string> = {}) =>
    handle(
      new Request(ISSUER + path, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams(body).toString(),
      }),
    );
  const register = async (extra: Record<string, unknown> = {}) => {
    const res = await handle(
      new Request(`${ISSUER}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Claude",
          redirect_uris: [CLAUDE_CALLBACK],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          ...extra,
        }),
      }),
    );
    return { status: res!.status, body: (await res!.json()) as Record<string, unknown> };
  };

  /** Runs the browser part: authorize, consent by `who`, returns the code from the return address. */
  const consent = async (clientId: string, who: Account, scope = "mcp:read mcp:write") => {
    const { verifier, challenge } = pkce();
    const q = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "st4te",
      scope,
      resource: `${ISSUER}/mcp`,
    });
    const res = await get(`/oauth/authorize?${q}`);
    expect(res!.status).toBe(302);
    const page = new URL(res!.headers.get("location")!);
    expect(page.pathname).toBe("/oauth/consent");
    const id = page.searchParams.get("request")!;
    const back = new URL((await oauth.decide(as(who), id, { allow: true }))!);
    expect(back.searchParams.get("state")).toBe("st4te");
    expect(back.searchParams.get("iss")).toBe(ISSUER);
    return { code: back.searchParams.get("code")!, verifier, id };
  };

  const connect = async (who: Account = ada) => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const { code, verifier } = await consent(clientId, who);
    const res = await post("/oauth/token", {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: CLAUDE_CALLBACK,
    });
    expect(res!.status).toBe(200);
    const tokens = (await res!.json()) as Tokens;
    return { clientId, code, verifier, tokens };
  };

  it("publishes both metadata documents", async () => {
    const resource = (await (await get("/.well-known/oauth-protected-resource/mcp"))!.json()) as {
      resource: string;
      authorization_servers: string[];
    };
    expect(resource.resource).toBe(`${ISSUER}/mcp`);
    expect(resource.authorization_servers).toEqual([ISSUER]);
    const meta = (await (await get("/.well-known/oauth-authorization-server"))!.json()) as Record<
      string,
      unknown
    >;
    expect(meta.issuer).toBe(ISSUER);
    expect(meta.code_challenge_methods_supported).toEqual(["S256"]);
    expect(meta.client_id_metadata_document_supported).toBe(true);
    expect(meta.authorization_response_iss_parameter_supported).toBe(true);
    expect(await handle(new Request(`${ISSUER}/mcp`))).toBeNull();
  });

  it("tells an app without a token where to sign in", () => {
    const res = unauthorized(oauth);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp"`,
    );
    expect(bearerOf(new Request(ISSUER, { headers: { authorization: "Bearer abc" } }))).toBe("abc");
  });

  it("connects an app end to end and logs it", async () => {
    const { tokens } = await connect();
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.scope).toBe("mcp:read mcp:write");
    expect(tokens.expires_in).toBe(ACCESS_MS / 1000);
    const access = await oauth.authenticate(tokens.access_token);
    expect(access?.account.id).toBe(ada.id);
    expect(access?.actor).toEqual({
      account: access!.account,
      via: "connection",
      viaId: access!.grant.id,
    });
    const actions = (await store.log.query({})).map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining(["oauth.register", "oauth.consent", "oauth.connect"]),
    );
    expect(JSON.stringify(await store.log.query({}))).not.toContain(tokens.access_token);
  });

  it("asks for a fresh sign-in when the app says prompt=login (#42)", async () => {
    const { body } = await register();
    const { challenge } = pkce();
    const q = new URLSearchParams({
      response_type: "code",
      client_id: String(body.client_id),
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: challenge,
      code_challenge_method: "S256",
      scope: "mcp:read",
      prompt: "login",
    });
    const page = new URL((await get(`/oauth/authorize?${q}`))!.headers.get("location")!);
    const id = page.searchParams.get("request")!;
    const stale: Actor = { account: ada, via: "session", viaId: "s1" };
    await expect(oauth.decide(stale, id, { allow: true })).rejects.toBeInstanceOf(NotFresh);
    expect(await oauth.decide(as(ada), id, { allow: true })).toContain("code=");
  });

  it("never gives more than the person may", async () => {
    const { tokens } = await connect(bo);
    expect(tokens.scope).toBe("mcp:read");
  });

  it("rotates refresh tokens and ends the connection when an old one comes back", async () => {
    const { clientId, tokens } = await connect();
    now += ACCESS_MS + 1;
    expect(await oauth.authenticate(tokens.access_token)).toBeNull();
    const res = await post("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    const next = (await res!.json()) as Tokens;
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect(await oauth.authenticate(next.access_token)).not.toBeNull();
    const again = await post("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(again!.status).toBe(400);
    expect(((await again!.json()) as { error: string }).error).toBe("invalid_grant");
    expect(await oauth.authenticate(next.access_token)).toBeNull();
    expect((await store.log.query({ action: "oauth.refresh-reuse" })).length).toBe(1);
  });

  it("ends the connection when a code is used twice", async () => {
    const { clientId, code, verifier, tokens } = await connect();
    const again = await post("/oauth/token", {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
    });
    expect(again!.status).toBe(400);
    expect(await oauth.authenticate(tokens.access_token)).toBeNull();
  });

  it("refuses a wrong verifier, an expired code and a refresh token past its end", async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    const first = await consent(clientId, ada);
    const wrong = await post("/oauth/token", {
      grant_type: "authorization_code",
      code: first.code,
      code_verifier: pkce().verifier,
      client_id: clientId,
    });
    expect(wrong!.status).toBe(400);
    const second = await consent(clientId, ada);
    now += CODE_MS + 1;
    const late = await post("/oauth/token", {
      grant_type: "authorization_code",
      code: second.code,
      code_verifier: second.verifier,
      client_id: clientId,
    });
    expect(late!.status).toBe(400);
    const { tokens } = await connect();
    now += REFRESH_MS + 1;
    const old = await post("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    expect(old!.status).toBe(400);
  });

  it("answers each consent request once and says no when asked to", async () => {
    const { body } = await register();
    const { challenge } = pkce();
    const q = new URLSearchParams({
      response_type: "code",
      client_id: String(body.client_id),
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const id = new URL(
      (await get(`/oauth/authorize?${q}`))!.headers.get("location")!,
    ).searchParams.get("request")!;
    const info = await oauth.request(as(bo), id);
    expect(info).toMatchObject({ app: "Claude", host: "claude.ai", loopback: false });
    expect(info!.scopes.map((s) => s.name)).toEqual(["mcp:read"]);
    const no = new URL((await oauth.decide(as(bo), id, { allow: false }))!);
    expect(no.searchParams.get("error")).toBe("access_denied");
    expect(await oauth.decide(as(bo), id, { allow: true })).toBeNull();
    await expect(
      oauth.request({ account: bo, via: "connection", viaId: "g" }, id),
    ).rejects.toThrow();
  });

  it("does not redirect to unknown apps or addresses, and needs PKCE", async () => {
    const { body } = await register();
    const base = {
      response_type: "code",
      client_id: String(body.client_id),
      code_challenge: pkce().challenge,
      code_challenge_method: "S256",
    };
    const other = await get(
      `/oauth/authorize?${new URLSearchParams({ ...base, redirect_uri: "https://evil.example/cb" })}`,
    );
    expect(other!.status).toBe(400);
    const unknown = await get(
      `/oauth/authorize?${new URLSearchParams({ ...base, client_id: "nope" })}`,
    );
    expect(unknown!.status).toBe(400);
    const plain = await get(
      `/oauth/authorize?${new URLSearchParams({ ...base, code_challenge_method: "plain" })}`,
    );
    expect(new URL(plain!.headers.get("location")!).searchParams.get("error")).toBe(
      "invalid_request",
    );
  });

  it("refuses registrations an admin did not allow", async () => {
    expect((await register({ redirect_uris: ["javascript:x"] })).status).toBe(400);
    await oauth.setAllowedRedirects(as(ada), [CLAUDE_CALLBACK]);
    expect((await register({ redirect_uris: ["https://other.example/cb"] })).status).toBe(400);
    expect((await register()).status).toBe(201);
    await expect(oauth.setAllowedRedirects(as(bo), null)).rejects.toThrow();
  });

  it("takes a fixed client with a secret, sent as form or basic", async () => {
    const { client, secret } = await oauth.createFixedClient(as(ada), {
      name: "Claude (fixed)",
      redirectUris: [CLAUDE_CALLBACK],
    });
    const { code, verifier } = await consent(client.id, ada);
    const missing = await post("/oauth/token", {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: client.id,
    });
    expect(missing!.status).toBe(401);
    const again = await consent(client.id, ada);
    const basic = Buffer.from(`${client.id}:${secret}`).toString("base64");
    const ok = await post(
      "/oauth/token",
      { grant_type: "authorization_code", code: again.code, code_verifier: again.verifier },
      { authorization: `Basic ${basic}` },
    );
    expect(ok!.status).toBe(200);
    await expect(
      oauth.createFixedClient(as(bo), { name: "x", redirectUris: [CLAUDE_CALLBACK] }),
    ).rejects.toThrow();
  });

  it("takes an app by its metadata document", async () => {
    const id = "https://app.example/oauth/client.json";
    const { code, verifier } = await consent(id, ada);
    const res = await post("/oauth/token", {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: id,
    });
    expect(res!.status).toBe(200);
    expect((await store.oauth.getClient(id))?.name).toBe("Doc app");
  });

  it("revokes, lists and disconnects connections", async () => {
    const one = await connect();
    const res = await post("/oauth/revoke", {
      token: one.tokens.refresh_token,
      client_id: one.clientId,
    });
    expect(res!.status).toBe(200);
    expect(await oauth.authenticate(one.tokens.access_token)).toBeNull();

    const two = await connect(bo);
    const mine = await oauth.connections(as(bo));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ app: "Claude", host: "claude.ai", accountId: bo.id });
    expect(await oauth.connections(as(ada))).toHaveLength(0);
    expect(await oauth.connections(as(ada), { all: true })).toHaveLength(1);
    expect(await oauth.connectionCount()).toBe(1);
    await expect(oauth.connections(as(bo), { all: true })).rejects.toThrow();
    await expect(oauth.disconnect(as(bo), "unknown")).rejects.toThrow();
    await oauth.disconnect(as(bo), mine[0]!.id);
    expect(await oauth.authenticate(two.tokens.access_token)).toBeNull();
  });

  it("lists and disconnects every approved AI assistant for admins (#280)", async () => {
    const { tokens } = await connect(bo);
    const call = (actor: Actor | null, method = "GET", path = "/api/assistants") =>
      assistantsRoutes({ oauth, store, authenticate: async () => actor })(
        new Request(`${ISSUER}${path}`, { method }),
      );
    expect(await call(null, "GET", "/api/other")).toBeUndefined();
    expect((await call(null))!.status).toBe(401);
    expect((await call(as(bo)))!.status).toBe(403);
    expect((await call({ account: ada, via: "connection", viaId: "x" } as Actor))!.status).toBe(
      401,
    );
    const res = await call(as(ada));
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as AssistantsAnswer;
    expect(body.mcp).toBe(`${ISSUER}/mcp`);
    expect(body.assistants).toHaveLength(1);
    expect(body.assistants[0]).toMatchObject({
      app: "Claude",
      host: "claude.ai",
      account: { id: bo.id, name: bo.name },
    });
    expect((await call(as(ada), "DELETE", "/api/assistants/unknown"))!.status).toBe(404);
    expect((await call(as(ada), "POST", `/api/assistants/${body.assistants[0]!.id}`))!.status).toBe(
      404,
    );
    const gone = await call(as(ada), "DELETE", `/api/assistants/${body.assistants[0]!.id}`);
    expect(gone!.status).toBe(204);
    expect(await oauth.authenticate(tokens.access_token)).toBeNull();
    expect(((await (await call(as(ada)))!.json()) as AssistantsAnswer).assistants).toEqual([]);
  });

  it("replaces the connection of the same AI assistant that registered anew, keeping its id (#285)", async () => {
    const first = await connect(bo);
    const [old] = await oauth.connections(as(bo));
    const second = await connect(bo);
    const now = await oauth.connections(as(bo));
    expect(now).toHaveLength(1);
    expect(now[0]!.id).toBe(old!.id);
    expect(second.clientId).not.toBe(first.clientId);
    expect(await oauth.authenticate(first.tokens.access_token)).toBeNull();
    expect(await oauth.authenticate(second.tokens.access_token)).not.toBeNull();
    // Another person's Claude stays apart.
    await connect(ada);
    expect(await oauth.connections(as(ada), { all: true })).toHaveLength(2);
  });

  it("ends every connection when the account is locked", async () => {
    const { tokens } = await connect(bo);
    await accounts.lock(as(ada), bo.id);
    expect(await oauth.authenticate(tokens.access_token)).toBeNull();
    expect(await store.oauth.listGrants(bo.id)).toHaveLength(0);
  });

  it("keeps one connection per app and person", async () => {
    const { body } = await register();
    const clientId = String(body.client_id);
    for (let i = 0; i < 2; i += 1) {
      const { code, verifier } = await consent(clientId, ada);
      await post("/oauth/token", {
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        client_id: clientId,
      });
    }
    expect(await store.oauth.listGrants(ada.id)).toHaveLength(1);
  });
  describe("pairing new AI assistants (#299)", () => {
    const paired = () => {
      oauth = new OAuthServer(store, log, {
        issuer: ISSUER,
        resourceName: "Demo",
        clock: () => now,
      });
      handle = oauthRoutes(oauth);
    };
    const open = async (clientId: string, who: Account) => {
      const { challenge } = pkce();
      const q = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: CLAUDE_CALLBACK,
        code_challenge: challenge,
        code_challenge_method: "S256",
        scope: "mcp:read",
        resource: `${ISSUER}/mcp`,
      });
      const res = await get(`/oauth/authorize?${q}`);
      return new URL(res!.headers.get("location")!).searchParams.get("request")!;
    };

    it("is closed by default: a new AI assistant cannot be approved", async () => {
      paired();
      expect(await oauth.pairing()).toEqual({ mode: "window", until: null });
      const { body } = await register();
      const id = await open(String(body.client_id), ada);
      expect((await oauth.request(as(ada), id))?.blocked).toBe(true);
      await expect(oauth.decide(as(ada), id, { allow: true })).rejects.toMatchObject({
        code: "pairing-closed",
      });
      // Saying no still works, and the request stayed open until then.
      expect(await oauth.decide(as(ada), id, { allow: false })).toContain("error=access_denied");
    });

    it("admits one new AI assistant while open, then closes, and logs both", async () => {
      paired();
      const state = await oauth.openPairing(as(ada));
      expect(state.until).toBe(now + 120_000);
      const { body } = await register();
      const id = await open(String(body.client_id), ada);
      expect((await oauth.request(as(ada), id))?.blocked).toBe(false);
      expect(await oauth.decide(as(ada), id, { allow: true })).toContain("code=");
      expect((await oauth.pairing()).until).toBeNull();
      const second = await register({ client_name: "Other app" });
      const id2 = await open(String(second.body.client_id), bo);
      expect((await oauth.request(as(bo), id2))?.blocked).toBe(true);
      const actions = (await store.log.query({ action: "oauth.pairing" })).map((e) => e.details);
      expect(actions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ open: true, seconds: 120 }),
          expect.objectContaining({ open: false, paired: "Claude" }),
        ]),
      );
    });

    it("closes by itself when the time is up, and an admin can close it early", async () => {
      paired();
      await oauth.openPairing(as(ada), 60);
      now += 61_000;
      expect((await oauth.pairing()).until).toBeNull();
      await oauth.openPairing(as(ada));
      expect((await oauth.closePairing(as(ada))).until).toBeNull();
    });

    it("lets an AI assistant the person approved before reconnect while closed", async () => {
      await connect(ada); // approved earlier, in mode open
      paired();
      const { body } = await register(); // Claude registers itself anew
      const id = await open(String(body.client_id), ada);
      expect((await oauth.request(as(ada), id))?.blocked).toBe(false);
      expect(await oauth.decide(as(ada), id, { allow: true })).toContain("code=");
      // For Bo it is new.
      const id2 = await open(String(body.client_id), bo);
      expect((await oauth.request(as(bo), id2))?.blocked).toBe(true);
    });

    it("opens and closes pairing through the Workbench route", async () => {
      paired();
      const put = (actor: Actor, body: unknown) =>
        assistantsRoutes({ oauth, store, authenticate: async () => actor })(
          new Request(`${ISSUER}/api/assistants/pairing`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
      const stale: Actor = { account: ada, via: "session", viaId: "s1", fresh: false };
      const refused = await put(stale, { open: true });
      expect(refused!.status).toBe(403);
      expect(((await refused!.json()) as { code: string }).code).toBe("not-fresh");
      expect((await put(as(ada), { open: "yes" }))!.status).toBe(400);
      const opened = await put(as(ada), { open: true, seconds: 90 });
      expect(await opened!.json()).toEqual({ mode: "window", until: now + 90_000 });
      const list = await assistantsRoutes({ oauth, store, authenticate: async () => as(ada) })(
        new Request(`${ISSUER}/api/assistants`),
      );
      expect(((await list!.json()) as AssistantsAnswer).pairing.until).toBe(now + 90_000);
      expect(await (await put(as(ada), { open: false }))!.json()).toEqual({
        mode: "window",
        until: null,
      });
    });

    it("lets only admins with a fresh sign-in open pairing, for 10 s to 10 min", async () => {
      paired();
      await expect(oauth.openPairing(as(bo))).rejects.toBeInstanceOf(Forbidden);
      await expect(
        oauth.openPairing({ account: ada, via: "session", viaId: "s1", fresh: false }),
      ).rejects.toBeInstanceOf(NotFresh);
      await expect(oauth.openPairing(as(ada), 601)).rejects.toMatchObject({ code: "invalid" });
      await expect(oauth.closePairing(as(bo))).rejects.toBeInstanceOf(Forbidden);
    });
  });
});
