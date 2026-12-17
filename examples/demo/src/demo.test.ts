import { createHash, createHmac, randomBytes } from "node:crypto";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  type Account,
  CLAUDE_CALLBACK,
  memoryStore,
  nodeListener,
  setPasswordTestParameters,
} from "@basis-app/server";
import { type Demo, createDemo } from "./app.ts";

/** The code an authenticator app shows (RFC 6238: HMAC-SHA1, 6 digits, 30 s), written apart from the server's. */
function authenticatorCode(secret: string, at: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/[\s=]/gu, "").toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/gu) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The whole way of a connector, as claude.ai takes it, against a real HTTP server. Made-up data only. */
describe("demo pantry over MCP", () => {
  let server: Server;
  let base: string;
  let demo: Demo;
  let now: number;
  let lea: Account;

  beforeAll(() => setPasswordTestParameters({ m: 64, t: 1, p: 1 }));
  afterAll(() => setPasswordTestParameters(null));

  beforeEach(async () => {
    server = createServer();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    now = Date.now();
    demo = createDemo({
      store: memoryStore(),
      key: randomBytes(32),
      issuer: base,
      clock: () => now,
    });
    server.on("request", nodeListener(demo.handler));
    const system = { account: null, via: "system", viaId: null } as const;
    lea = await demo.accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
    await demo.password.setPassword(system, lea.id, "demo-password-lea");
  });
  afterEach(() => new Promise<void>((done) => server.close(() => done())));

  const form = (data: Record<string, string | string[]>, extra: Record<string, string> = {}) => ({
    method: "POST",
    redirect: "manual" as const,
    headers: { "content-type": "application/x-www-form-urlencoded", origin: base, ...extra },
    body: new URLSearchParams(
      Object.entries(data).flatMap(([k, v]) => [v].flat().map((x) => [k, x])),
    ).toString(),
  });

  /**
   * Registration, sign-in (with the code from the authenticator app when `secret` is given), consent and token,
   * as Claude and the person's browser do it. Returns the access token and the browser's session cookie.
   */
  async function connect(secret?: string): Promise<{ token: string; cookie: string }> {
    const meta = (await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()) as {
      registration_endpoint: string;
    };
    const reg = (await (
      await fetch(meta.registration_endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Claude",
          redirect_uris: [CLAUDE_CALLBACK],
          token_endpoint_auth_method: "none",
        }),
      })
    ).json()) as { client_id: string };
    const verifier = randomBytes(32).toString("base64url");
    const q = new URLSearchParams({
      response_type: "code",
      client_id: reg.client_id,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "mcp:read mcp:write",
      resource: `${base}/mcp`,
    });
    const consent = new URL(
      (await fetch(`${base}/oauth/authorize?${q}`, { redirect: "manual" })).headers.get(
        "location",
      )!,
    );
    let signedIn = await fetch(
      `${base}/signin`,
      form({ email: "lea@example.org", password: "demo-password-lea", next: "/" }),
    );
    if (secret) {
      // Password alone is not enough: the page asks for the code.
      const page = await signedIn.text();
      expect(signedIn.headers.get("set-cookie")).toBeNull();
      expect(page).toContain('action="/signin/code"');
      const pending = /name="pending" value="([^"]+)"/u.exec(page)![1]!;
      signedIn = await fetch(
        `${base}/signin/code`,
        form({ pending, code: authenticatorCode(secret, now), next: "/" }),
      );
    }
    expect(signedIn.status).toBe(303);
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
    const page = await (await fetch(consent, { headers: { cookie } })).text();
    expect(page).toContain("Demo pantry");
    expect(page).toMatch(/name="decision"\s+value="allow"/u);
    const back = await fetch(
      `${base}/oauth/consent`,
      form(
        {
          request: consent.searchParams.get("request")!,
          decision: "allow",
          scope: ["mcp:read", "mcp:write"],
        },
        { cookie },
      ),
    );
    const code = new URL(back.headers.get("location")!).searchParams.get("code")!;
    const tokens = (await (
      await fetch(
        `${base}/oauth/token`,
        form({
          grant_type: "authorization_code",
          code,
          code_verifier: verifier,
          client_id: reg.client_id,
        }),
      )
    ).json()) as { access_token: string };
    return { token: tokens.access_token, cookie };
  }

  async function mcpClient(token: string): Promise<Client> {
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  }

  const text = (result: unknown) =>
    ((result as { content: { text: string }[] }).content[0]?.text ?? "") as string;

  it("tells an app without a token where to sign in", async () => {
    const res = await fetch(`${base}/mcp`, { method: "POST" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      `${base}/.well-known/oauth-protected-resource/mcp`,
    );
  });

  it("lists, previews, and adds only after confirmation; both steps are logged", async () => {
    const { token } = await connect();
    const client = await mcpClient(token);
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(["add_to_pantry", "list_pantry"]);
    expect(text(await client.callTool({ name: "list_pantry", arguments: {} }))).toContain(
      "2 × Rice",
    );

    const preview = text(
      await client.callTool({ name: "add_to_pantry", arguments: { item: "Salt", amount: 1 } }),
    );
    expect(preview).toContain("Would add 1 × Salt.");
    expect(text(await client.callTool({ name: "list_pantry", arguments: {} }))).not.toContain(
      "Salt",
    );
    const confirmation = /confirmation "([^"]+)"/u.exec(preview)![1]!;
    const other = await client.callTool({
      name: "add_to_pantry",
      arguments: { item: "Sugar", amount: 1, confirmation },
    });
    expect(other.isError).toBe(true);

    const preview2 = text(
      await client.callTool({ name: "add_to_pantry", arguments: { item: "Salt", amount: 1 } }),
    );
    const confirmation2 = /confirmation "([^"]+)"/u.exec(preview2)![1]!;
    const done = await client.callTool({
      name: "add_to_pantry",
      arguments: { item: "Salt", amount: 1, confirmation: confirmation2 },
    });
    expect(text(done)).toBe("Added 1 × Salt.");
    expect(text(await client.callTool({ name: "list_pantry", arguments: {} }))).toContain(
      "1 × Salt",
    );
    await client.close();

    const steps = (await demo.log.read({ ...(await firstAdmin()) }, { action: "tool.call" }))
      .filter((e) => e.target === "pantry.add")
      .map((e) => e.result)
      .reverse();
    expect(steps).toEqual(["previewed", "refused", "previewed", "confirmed"]);
  });

  it("signs in with the second factor, and the person sees preview and run in the log", async () => {
    const self = { account: lea, via: "session", viaId: "setup", fresh: true } as const;
    const { secret } = await demo.secondFactor.begin(self);
    await demo.secondFactor.confirm(self, authenticatorCode(secret, now));
    now += 60_000; // a new code, as the next sign-in would use

    const { token, cookie } = await connect(secret);
    const client = await mcpClient(token);
    const preview = text(
      await client.callTool({ name: "add_to_pantry", arguments: { item: "Pasta", amount: 2 } }),
    );
    expect(preview).toContain("Would add 2 × Pasta.");
    const confirmation = /confirmation "([^"]+)"/u.exec(preview)![1]!;
    expect(
      text(
        await client.callTool({
          name: "add_to_pantry",
          arguments: { item: "Pasta", amount: 2, confirmation },
        }),
      ),
    ).toBe("Added 2 × Pasta.");
    await client.close();

    // What the guide tells Thomas to open in the browser after trying it in claude.ai.
    const res = await fetch(`${base}/api/log?action=tool.call`, { headers: { cookie } });
    expect(res.status).toBe(200);
    const { entries, mine } = (await res.json()) as {
      entries: { target: string; result: string }[];
      mine: boolean;
    };
    expect(mine).toBe(true);
    expect(entries.filter((e) => e.target === "pantry.add").map((e) => e.result)).toEqual([
      "confirmed",
      "previewed",
    ]);
    expect((await fetch(`${base}/api/log`)).status).toBe(401);
  });

  async function firstAdmin() {
    const system = { account: null, via: "system", viaId: null } as const;
    return demo.accounts.create(system, {
      email: "admin@example.org",
      name: "Admin Demo",
      role: "admin",
    });
  }
});
