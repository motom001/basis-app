import { createHash, randomBytes } from "node:crypto";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  CLAUDE_CALLBACK,
  memoryStore,
  nodeListener,
  setPasswordTestParameters,
} from "@basis-app/server";
import { type Demo, createDemo } from "./app.ts";

/** The whole way of a connector, as claude.ai takes it, against a real HTTP server. Made-up data only. */
describe("demo pantry over MCP", () => {
  let server: Server;
  let base: string;
  let demo: Demo;

  beforeAll(() => setPasswordTestParameters({ m: 64, t: 1, p: 1 }));
  afterAll(() => setPasswordTestParameters(null));

  beforeEach(async () => {
    server = createServer();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    demo = createDemo({ store: memoryStore(), key: randomBytes(32), issuer: base });
    server.on("request", nodeListener(demo.handler));
    const system = { account: null, via: "system", viaId: null } as const;
    const lea = await demo.accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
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

  /** Registration, sign-in, consent and token, as Claude and the person's browser do it. */
  async function connect(): Promise<string> {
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
    const signedIn = await fetch(
      `${base}/signin`,
      form({ email: "lea@example.org", password: "demo-password-lea", next: "/" }),
    );
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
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
    return tokens.access_token;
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
    const token = await connect();
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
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

  async function firstAdmin() {
    const system = { account: null, via: "system", viaId: null } as const;
    return demo.accounts.create(system, {
      email: "admin@example.org",
      name: "Admin Demo",
      role: "admin",
    });
  }
});
