import { type Server as HttpServer, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
// The 1.x client stands in for connectors that still speak the 2025 protocol revisions, as Claude does today.
import { Client as Client1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as Transport1 } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { chain, nodeListener } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { Maintenance, memorySettings } from "../maintenance/maintenance.js";
import { OAuthServer, type OAuthAccess } from "../oauth/server.js";
import { Approvals } from "../approvals/approvals.js";
import { Confirmations } from "../rights/confirm.js";
import { Rights } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { mcpRoutes, sessionLabel } from "./routes.js";
import { type McpTool, McpTools } from "./tools.js";

/** Tools over MCP with rights, confirmation and log (#191). Made-up shelf data only. */
const system: Actor = { account: null, via: "system", viaId: null };

const LIST: McpTool = {
  name: "shelf.list",
  title: { en: "See the shelf", de: "Regal ansehen" },
  description: "Lists the shelf.",
  kind: "read",
  run: async () => "2 × Rice",
};

describe("mcpRoutes", () => {
  let http: HttpServer;
  let base: string;
  let store: Store;
  let log: AuditLog;
  let rights: Rights;
  let tools: McpTools;
  let ada: Account;
  let lea: Account;
  let shelf: string[];
  /** Who the next request is: the made-up access of a connection. */
  let access: OAuthAccess | null;
  let scopes: string[];
  let confirming: Confirmations;
  let oauth: OAuthServer;
  /** Maintenance mode in front of the endpoint, as an app wires it. */
  let locked: (req: Request) => Response | null;

  beforeEach(async () => {
    const clock = Date.now;
    store = memoryStore();
    log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    rights = new Rights(store, log, clock);
    confirming = new Confirmations(store, log, clock, rights);
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
    shelf = [];
    scopes = ["mcp:read", "mcp:write"];
    tools = new McpTools(rights, [
      LIST,
      {
        name: "shelf.add",
        title: { en: "Put on the shelf", de: "Ins Regal legen" },
        description: "Puts an item on the shelf.",
        kind: "write",
        inputSchema: {
          type: "object",
          properties: { item: { type: "string", minLength: 1 } },
          required: ["item"],
          additionalProperties: false,
        },
        summary: (input) => ({ item: input.item }),
        preview: async ({ item }) => `Would put ${String(item)} on the shelf.`,
        run: async ({ item }) => {
          shelf.push(String(item));
          return { text: `Put ${String(item)} on the shelf.`, data: { count: shelf.length } };
        },
      },
      {
        name: "shelf.break",
        title: { en: "Break", de: "Kaputt" },
        description: "Always fails.",
        kind: "read",
        run: async () => {
          throw new TypeError("made-up failure");
        },
      },
    ]);
    access = null;
    oauth = new OAuthServer(store, log, { issuer: "http://127.0.0.1" });
    await listen();
  });
  async function listen() {
    if (http?.listening) await new Promise<void>((done) => http.close(() => done()));
    const handler = mcpRoutes({
      oauth,
      rights,
      confirmations: confirming,
      log,
      tools,
      server: { name: "shelf", version: "0.0.0" },
      authenticate: async () => access,
    });
    locked = () => null;
    http = createServer(nodeListener(chain(async (req) => locked(req), handler)));
    await new Promise<void>((done) => http.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  }
  afterEach(() => new Promise<void>((done) => http.close(() => done())));

  function signIn(account: Account) {
    access = {
      account,
      scopes,
      actor: { account, via: "connection", viaId: "g1" },
      grant: { id: "g1" } as OAuthAccess["grant"],
      client: { name: "Shelf assistant" } as OAuthAccess["client"],
    };
  }
  async function as(account: Account): Promise<Client> {
    signIn(account);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    return client;
  }
  const text = (r: unknown) => (r as { content: { text: string }[] }).content[0]!.text;
  const toolCalls = async () =>
    (await log.read(ada, { action: "tool.call" })).map((e) => `${e.target} ${e.result}`).reverse();

  it("gives an assistant no confirmation where the app asks the person itself (#561)", async () => {
    const approvals = new Approvals({
      store,
      log,
      clock: Date.now,
      url: "https://shelf.example.org/approvals",
      holdMs: 20,
      pollMs: 2,
    });
    confirming = new Confirmations(store, log, Date.now, rights, undefined, approvals);
    await listen();
    const client = await as(lea);
    const add = (await client.listTools()).tools.find((t) => t.name === "shelf_add")!;
    expect(Object.keys(add.inputSchema.properties!)).toEqual(["item"]);
    const call = () => client.callTool({ name: "shelf_add", arguments: { item: "Salt" } });
    const held = text(await call());
    expect(held).toContain("Would put Salt on the shelf.");
    expect(held).toContain("https://shelf.example.org/approvals");
    expect(held).not.toContain("bas_cf_");
    expect(shelf).toEqual([]);
    const person: Actor = { account: lea, via: "session", viaId: "s1" };
    const answer = async (allow: boolean) =>
      approvals.answer(person, (await approvals.waiting(person))[0]!.id, { allow });
    await answer(true);
    expect(text(await call())).toBe("Put Salt on the shelf.");
    expect(shelf).toEqual(["Salt"]);
    await call();
    await answer(false);
    const denied = await call();
    expect(denied.isError).toBe(true);
    expect(text(denied)).toContain("The person said no");
    expect(shelf).toEqual(["Salt"]);
    await client.close();
  });

  it("reads only after the confirmation where reading is asked (#592)", async () => {
    const admin: Actor = { account: ada, via: "session", viaId: "s2", fresh: true };
    const column = { kind: "person", id: lea.id } as const;
    await rights.setGrant(admin, { column, row: "shelf", rights: ["R"], grant: "ask" });
    shelf.push("Rice");
    let client = await as(lea);
    const list = (await client.listTools()).tools.find((t) => t.name === "shelf_list")!;
    expect(list.annotations?.readOnlyHint).toBe(true);
    expect(Object.keys(list.inputSchema.properties!)).toContain("confirmation");
    const call = (args = {}) => client.callTool({ name: "shelf_list", arguments: args });
    const asked = text(await call());
    expect(asked).toContain("Only reads, changes nothing.");
    expect(asked).toContain("Nothing has been read yet.");
    const confirmation = /bas_cf_[\w-]+/u.exec(asked)![0];
    const read = await call({ confirmation });
    expect(read.isError).toBeFalsy();
    expect(text(read)).not.toContain("bas_cf_");
    expect(await toolCalls()).toEqual(["shelf.list previewed", "shelf.list confirmed"]);
    await client.close();
    // Where the app asks the person itself, there is nothing to send back.
    const approvals = new Approvals({
      store,
      log,
      clock: Date.now,
      url: "https://shelf.example.org/approvals",
      holdMs: 20,
      pollMs: 2,
    });
    confirming = new Confirmations(store, log, Date.now, rights, undefined, approvals);
    await listen();
    client = await as(lea);
    const held = text(await call());
    expect(held).toContain("Nothing has been read yet.");
    expect(held).not.toContain("bas_cf_");
    await client.close();
  });

  it("answers 401 without a token and leaves other paths alone", async () => {
    expect((await fetch(`${base}/mcp`, { method: "POST" })).status).toBe(401);
    expect((await fetch(`${base}/other`)).status).toBe(404);
  });

  it("lists tools with title, read-only hint and the confirmation input only where it is needed", async () => {
    const client = await as(lea);
    const listed = (await client.listTools()).tools;
    expect(listed.map((t) => t.name)).toEqual(["shelf_list", "shelf_add", "shelf_break"]);
    const [list, add] = listed;
    expect(list!.annotations?.readOnlyHint).toBe(true);
    expect(list!.title).toBe("See the shelf");
    expect(Object.keys(add!.inputSchema.properties!)).toEqual(["item", "confirmation"]);

    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s1" },
      lea.id,
      "shelf.add",
      "write",
    );
    const again = (await client.listTools()).tools.find((t) => t.name === "shelf_add")!;
    expect(Object.keys(again.inputSchema.properties!)).toEqual(["item"]);
    await client.close();
  });

  it("hides a tool the person may not use, and refuses it when called anyway", async () => {
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s1" },
      lea.id,
      "shelf.add",
      "none",
    );
    const client = await as(lea);
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("shelf_add");
    const r = await client.callTool({ name: "shelf_add", arguments: { item: "Salt" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("Not allowed");
    expect(shelf).toEqual([]);
    await client.close();
  });

  it("follows the rights of the connected app (#197)", async () => {
    await rights.setMany({ account: ada, via: "session", viaId: "s1" }, [
      { column: { kind: "connection", id: "g1" }, row: "shelf", level: "none" },
      { column: { kind: "connection", id: "g1" }, row: "shelf.list", level: "read" },
    ]);
    const client = await as(lea);
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["shelf_list"]);
    await client.close();
  });

  it("marks an answer the package says failed as an error, with its text (#399)", async () => {
    tools.add({
      name: "shelf.check",
      title: { en: "Check the shelf", de: "Regal prüfen" },
      description: "Says why it cannot look.",
      kind: "read",
      run: async () => ({ text: "The shelf is out of reach.", failed: true }),
    });
    const client = await as(lea);
    const r = await client.callTool({ name: "shelf_check", arguments: {} });
    expect(text(r)).toBe("The shelf is out of reach.");
    expect(r.isError).toBe(true);
    expect((await client.callTool({ name: "shelf_list", arguments: {} })).isError).toBeFalsy();
    // The log counts it as failed, and like every read it keeps nothing of the answer in the line.
    expect(await toolCalls()).toEqual(["shelf.check failed", "shelf.list ok"]);
    const lines = await log.read(ada, { action: "tool.call" });
    // The reason stays in the line; the rest of the answer does not.
    expect(lines.find((l) => l.result === "failed")?.details).toMatchObject({
      why: "The shelf is out of reach.",
    });
    await client.close();
  });

  it("lists a tool with instances with only the usable ones and checks each call per instance (ADR 0004)", async () => {
    const seen: unknown[] = [];
    tools.add({
      name: "wallbox.status",
      title: { en: "Read the state", de: "Zustand lesen" },
      description: "Shows whether the wallbox is charging.",
      kind: "read",
      inputSchema: {
        type: "object",
        properties: { instance: { type: "string", enum: ["garage", "carport"] } },
      },
      instances: [
        { id: "garage", name: "Garage" },
        { id: "carport", name: "Carport" },
      ],
      run: async (input) => {
        seen.push(input.instance);
        return "charging";
      },
    });
    expect(rights.groups().map((g) => [g.name, g.title.de])).toEqual([
      ["wallbox.@garage", "Garage"],
      ["wallbox.@carport", "Carport"],
    ]);
    const client = await as(lea);
    const listed = async () =>
      (await client.listTools()).tools.find((t) => t.name === "wallbox_status")?.inputSchema;
    expect(await listed()).toMatchObject({
      properties: { instance: { enum: ["garage", "carport"] } },
      required: ["instance"],
    });

    // The connection may not use the carport: it is no longer offered, and the garage needs no name.
    await rights.setMany({ account: ada, via: "session", viaId: "s1" }, [
      { column: { kind: "connection", id: "g1" }, row: "wallbox.@carport", level: "none" },
    ]);
    const narrowed = await listed();
    expect(narrowed).toMatchObject({ properties: { instance: { enum: ["garage"] } } });
    expect(narrowed?.required).toBeUndefined();
    expect(text(await client.callTool({ name: "wallbox_status", arguments: {} }))).toBe("charging");
    const refused = await client.callTool({
      name: "wallbox_status",
      arguments: { instance: "carport" },
    });
    expect(refused.isError).toBe(true);
    expect(seen).toEqual(["garage"]);
    expect(await toolCalls()).toEqual([
      "wallbox.@garage.status ok",
      "wallbox.@carport.status refused",
    ]);

    // An instance that goes away takes its group with it.
    tools.add({ ...tools.get("wallbox.status")!, instances: [{ id: "garage", name: "Garage" }] });
    expect(rights.groups().map((g) => g.name)).toEqual(["wallbox.@garage"]);
    await client.close();
  });

  it("lets a tool ask whether the caller may use another tool, through the same connection (CustosHome ADR 0003)", async () => {
    tools.add({
      name: "home.ask",
      title: { en: "Ask every shelf", de: "Jedes Regal fragen" },
      description: "Names the tools the caller may read.",
      kind: "read",
      run: async (_input, context) => {
        const names = ["shelf.list", "shelf.add", "shelf.break"];
        const out: string[] = [];
        for (const name of names) out.push(`${name}: ${(await context.may?.(name)) ?? "none"}`);
        return out.join(", ");
      },
    });
    await rights.setMany({ account: ada, via: "session", viaId: "s1" }, [
      { column: { kind: "connection", id: "g1" }, row: "shelf.break", level: "none" },
    ]);
    const client = await as(lea);
    expect(text(await client.callTool({ name: "home_ask", arguments: {} }))).toBe(
      "shelf.list: allow, shelf.add: confirm, shelf.break: deny",
    );
    await client.close();
  });

  it("caps a read-only connection: write tools are hidden", async () => {
    scopes = ["mcp:read"];
    const client = await as(lea);
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual([
      "shelf_list",
      "shelf_break",
    ]);
    await client.close();
  });

  it("previews first, changes only with the token, and refuses a token used twice; all logged", async () => {
    const client = await as(lea);
    const preview = text(await client.callTool({ name: "shelf_add", arguments: { item: "Salt" } }));
    expect(preview).toContain("Would put Salt on the shelf.");
    expect(preview).toContain("Nothing has changed yet");
    expect(shelf).toEqual([]);
    const token = /confirmation "([^"]+)"/u.exec(preview)![1]!;
    const done = await client.callTool({
      name: "shelf_add",
      arguments: { item: "Salt", confirmation: token },
    });
    expect(text(done)).toBe("Put Salt on the shelf.");
    // The structured answer carries the text too: some assistants read only that.
    expect(done.structuredContent).toEqual({ count: 1, text: "Put Salt on the shelf." });
    const twice = await client.callTool({
      name: "shelf_add",
      arguments: { item: "Salt", confirmation: token },
    });
    expect(twice.isError).toBe(true);
    expect(text(twice)).toContain("does not fit or was used");
    expect(shelf).toEqual(["Salt"]);
    expect(await toolCalls()).toEqual([
      "shelf.add previewed",
      "shelf.add confirmed",
      "shelf.add refused",
    ]);
    // The log keeps what was shown, what came back and the connected app (#293).
    const [refused, confirmed, previewed] = await log.read(ada, { action: "tool.call" });
    expect(previewed!.details).toEqual({
      item: "Salt",
      app: "Shelf assistant",
      mcp: expect.stringMatching(/^2025 [0-9a-f]{8}$/u),
      preview: "Would put Salt on the shelf.",
    });
    expect(confirmed!.details).toEqual({
      item: "Salt",
      app: "Shelf assistant",
      mcp: previewed!.details!.mcp,
      preview: "Would put Salt on the shelf.",
      result: "Put Salt on the shelf.",
      // How long it ran (#322); a package tool adds its steps.
      ms: expect.any(Number),
    });
    expect(refused!.details).toEqual({
      item: "Salt",
      app: "Shelf assistant",
      mcp: previewed!.details!.mcp,
      reason: "token",
    });
    await client.close();
  });

  it("checks the input against the schema before anything runs", async () => {
    const client = await as(lea);
    const r = await client.callTool({ name: "shelf_add", arguments: { item: "" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("The input does not fit");
    const extra = await client.callTool({ name: "shelf_list", arguments: { secret: "x" } });
    expect(text(extra)).toBe("2 × Rice");
    expect(await toolCalls()).toEqual(["shelf.list ok"]);
    // A read keeps no result in the log.
    const [read] = await log.read(ada, { action: "tool.call" });
    expect(read!.details).toEqual({
      app: "Shelf assistant",
      mcp: expect.stringMatching(/^2025 /u),
      ms: expect.any(Number),
    });
    await client.close();
  });

  it("logs a failing tool without its message and answers in the person's language", async () => {
    const client = await as({ ...lea, locale: "de" });
    const r = await client.callTool({ name: "shelf_break", arguments: {} });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Das Werkzeug ist fehlgeschlagen. Der Fehler steht im Protokoll der App.");
    const [entry] = await log.read(ada, { action: "tool.call" });
    expect(entry!.result).toBe("failed");
    expect(JSON.stringify(entry!.details)).not.toContain("made-up failure");
    expect((await client.listTools()).tools[0]!.title).toBe("Regal ansehen");
    await client.close();
  });

  it("adds and removes tools while running", async () => {
    const client = await as(lea);
    tools.remove("shelf.break");
    expect(rights.list().map((t) => t.name)).not.toContain("shelf.break");
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual([
      "shelf_list",
      "shelf_add",
    ]);
    const r = await client.callTool({ name: "shelf_break", arguments: {} });
    expect(text(r)).toBe("There is no such tool.");
    await client.close();
  });

  it("serves clients of the 2025 protocol revisions: the 1.x client lists and calls tools", async () => {
    signIn(lea);
    const client = new Client1({ name: "legacy", version: "0.0.0" });
    await client.connect(new Transport1(new URL(`${base}/mcp`)));
    expect((await client.listTools()).tools.map((t) => t.name)).toContain("shelf_list");
    expect(text(await client.callTool({ name: "shelf_list", arguments: {} }))).toBe("2 × Rice");
    await client.close();
  });

  it("maintenance turns away connected assistants too, and lets them go on afterwards (#557)", async () => {
    const lock = new Maintenance({ settings: memorySettings(), endOtherSessions: async () => 0 });
    locked = (req) => lock.checkRequest(req, null) ?? null;
    signIn(lea);
    const legacy = new Client1({ name: "legacy", version: "0.0.0" });
    await legacy.connect(new Transport1(new URL(`${base}/mcp`)));
    const modern = await as(lea);
    const call = { name: "shelf_list", arguments: {} };
    const sam = { id: "a1", email: "sam@example.org", role: "admin" };
    await lock.lockNow({ text: "New set-up" }, sam, null);
    await expect(legacy.callTool(call)).rejects.toThrow(/New set-up/u);
    await expect(modern.callTool(call)).rejects.toThrow();
    expect(await toolCalls()).toEqual([]);
    await lock.switchOff(sam);
    expect(text(await legacy.callTool(call))).toBe("2 × Rice");
    expect(text(await modern.callTool(call))).toBe("2 × Rice");
    await legacy.close();
    await modern.close();
  });

  it("tells a 2026 client when the tool list changes (#283)", async () => {
    signIn(lea);
    const seen: string[][] = [];
    const client = new Client(
      { name: "test", version: "0.0.0" },
      {
        listChanged: {
          tools: { onChanged: (_error, list) => seen.push((list ?? []).map((t) => t.name)) },
        },
      },
    );
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    await client.listTools();
    await new Promise((r) => setTimeout(r, 100));
    tools.remove("shelf.break");
    await vi.waitFor(() => expect(seen.at(-1)).toEqual(["shelf_list", "shelf_add"]), {
      timeout: 3000,
    });
    await client.close();
  });

  it("gives a 2025 client a session of its connection and tells it when the tool list changes (#283)", async () => {
    signIn(lea);
    let changed = 0;
    const client = new Client1({ name: "legacy", version: "0.0.0" }, { capabilities: {} });
    client.fallbackNotificationHandler = async (n) => {
      if (n.method === "notifications/tools/list_changed") changed += 1;
    };
    const transport = new Transport1(new URL(`${base}/mcp`));
    await client.connect(transport);
    expect(transport.sessionId).toMatch(/^[0-9a-f-]{36}$/u);
    expect(client.getServerCapabilities()?.tools?.listChanged).toBe(true);
    await client.listTools();
    await new Promise((r) => setTimeout(r, 100));
    tools.remove("shelf.break");
    tools.remove("shelf.add");
    await vi.waitFor(() => expect(changed).toBe(1), { timeout: 3000 });

    // Another connection cannot use this session.
    access = { ...access!, grant: { id: "g2" } as OAuthAccess["grant"] };
    const other = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-session-id": transport.sessionId!,
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }),
    });
    expect(other.status).toBe(404);
    signIn(lea);
    await client.close();
  });

  it("names the protocol and the session of each call in the log, the session only hashed (#429)", async () => {
    const latest = async () =>
      (await log.read(ada, { action: "tool.call" }))[0]!.details as Record<string, unknown>;
    // 2026 has no sessions; a 2025 call without one names only the revision.
    expect(sessionLabel({ protocol: "2026" })).toBe("2026");
    expect(sessionLabel({ protocol: "2025" })).toBe("2025");
    signIn(lea);
    // 2025 with a session: the same short hash for every call of it, never the id.
    const client = new Client1({ name: "legacy", version: "0.0.0" });
    const transport = new Transport1(new URL(`${base}/mcp`));
    await client.connect(transport);
    await client.callTool({ name: "shelf_list", arguments: {} });
    const first = (await latest()).mcp;
    expect(first).toMatch(/^2025 [0-9a-f]{8}$/u);
    expect(first).toBe(sessionLabel({ protocol: "2025", id: transport.sessionId! }));
    expect(JSON.stringify(await latest())).not.toContain(transport.sessionId!);
    await client.callTool({ name: "shelf_list", arguments: {} });
    expect((await latest()).mcp).toBe(first);
    await client.close();
    // A second session of the same connection gets another name.
    const again = new Client1({ name: "legacy", version: "0.0.0" });
    await again.connect(new Transport1(new URL(`${base}/mcp`)));
    await again.callTool({ name: "shelf_list", arguments: {} });
    expect((await latest()).mcp).not.toBe(first);
    await again.close();
  });

  it.each(["2025-03-26", "2025-06-18", "2025-11-25"])(
    "answers an initialize of revision %s with the newest revision both know",
    async (version) => {
      signIn(lea);
      const res = await fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: version,
            capabilities: {},
            clientInfo: { name: "connector", version: "0.0.0" },
          },
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { protocolVersion: string } };
      expect(body.result.protocolVersion).toBe(version);
    },
  );

  it("refuses tools that cannot work", () => {
    expect(() => tools.add({ ...LIST, name: "other.list", mcpName: "shelf_list" })).toThrow(
      /taken/u,
    );
    expect(() => tools.add({ ...LIST, name: "x.y", mcpName: "has space" })).toThrow(
      /Bad MCP tool name/u,
    );
    expect(() => tools.add({ ...LIST, name: "shelf.write", kind: "write" })).toThrow(
      /needs a preview/u,
    );
    expect(() =>
      tools.add({
        ...LIST,
        name: "shelf.write",
        kind: "write",
        preview: async () => "",
        inputSchema: { type: "object", properties: { confirmation: { type: "string" } } },
      }),
    ).toThrow(/confirmation/u);
  });
});

describe("McpTools with hideSecrets", () => {
  const radio = "0a".repeat(16);
  const leaky: McpTool = {
    name: "radio.change",
    title: { en: "Radio", de: "Funk" },
    description: "Answers with keys.",
    kind: "write",
    preview: async () => `Now:\n  networkKeys: ${radio}`,
    run: async () => ({ text: `networkKeys:\n  S0: ${radio}`, data: { networkKeys: [radio] } }),
  };
  const rightsOf = () => {
    const store = memoryStore();
    return new Rights(store, new AuditLog(store, Date.now), Date.now);
  };

  it("hides them in text, data and preview of every tool, whenever it was added", async () => {
    const tools = new McpTools(rightsOf(), [], { hideSecrets: true });
    tools.add(leaky);
    for (const tool of [
      tools.get("radio.change")!,
      tools.byMcp("radio_change")!,
      ...tools.list(),
    ]) {
      expect(await tool.run({}, {} as never)).toEqual({
        text: "networkKeys:\n  S0: (hidden)",
        data: { networkKeys: ["(hidden)"] },
      });
      expect(await tool.preview!({}, {} as never)).toBe("Now:\n  networkKeys: (hidden)");
    }
  });

  it("changes nothing without it", () => {
    expect(new McpTools(rightsOf(), [leaky]).get("radio.change")).toBe(leaky);
  });
});
