import { Accounts, type Actor } from "../accounts/accounts.js";
import { Approvals } from "../approvals/approvals.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { McpTools } from "../mcp/tools.js";
import { Confirmations } from "../rights/confirm.js";
import { Rights } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { type RestCaller, restRoutes } from "./routes.js";

/** The tools as a REST API with OpenAPI (ADR 0005). Made-up shelf and wallbox data only. */
const system: Actor = { account: null, via: "system", viaId: null };
const info: RequestInfo = { address: "127.0.0.1", origin: "https://home.example.org", https: true };

describe("restRoutes", () => {
  let store: Store;
  let log: AuditLog;
  let rights: Rights;
  let ada: Account;
  let lea: Account;
  let shelf: string[];
  let tools: McpTools;
  let caller: RestCaller | null;
  let handler: ReturnType<typeof restRoutes>;

  beforeEach(async () => {
    const clock = Date.now;
    store = memoryStore();
    log = new AuditLog(store, clock);
    const accounts = new Accounts(store, log, clock);
    rights = new Rights(store, log, clock, {
      groups: [{ name: "shelf", title: { en: "Shelf", de: "Regal" } }],
    });
    const confirmations = new Confirmations(store, log, clock, rights);
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea" });
    shelf = [];
    tools = new McpTools(rights, [
      {
        name: "shelf.list",
        title: { en: "See the shelf", de: "Regal ansehen" },
        description: "Lists the shelf.",
        descriptionDe: "Listet das Regal.",
        kind: "read",
        inputSchema: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, description: "At most this many." },
            full: { type: "boolean" },
          },
          additionalProperties: false,
        },
        run: async (input) => ({
          text: `${shelf.length} items`,
          data: { items: shelf.slice(0, Number(input.limit ?? 99)), full: input.full ?? false },
        }),
      },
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
          return `Put ${String(item)} on the shelf.`;
        },
      },
      {
        name: "wallbox.status",
        title: { en: "Wallbox status", de: "Zustand der Wallbox" },
        description: "Tells whether the car charges.",
        kind: "read",
        instances: [
          { id: "garage", name: "Garage" },
          { id: "carport", name: "Carport" },
        ],
        inputSchema: {
          type: "object",
          properties: { instance: { type: "string" } },
          required: ["instance"],
        },
        run: async (input) => `${String(input.instance)}: idle`,
      },
    ]);
    caller = null;
    handler = restRoutes({
      tools,
      rights,
      confirmations,
      log,
      authenticate: async () => caller,
      account: (id) => store.accounts.get(id),
      viewers: async () => ({
        people: [ada, lea].map((a) => ({ id: a.id, name: a.name })),
        assistants: [{ id: "g7", app: "Claude", accountId: lea.id, scopes: ["mcp:read"] }],
      }),
      info: { title: "Shelf", version: "1.0.0" },
      publicUrl: "https://home.example.org",
      writes: true,
    });
  });

  const asBrowser = (account: Account) => {
    caller = { account, actor: { account, via: "session", viaId: "s1" }, through: null };
  };
  const asKey = (account: Account, cap: "read" | "write") => {
    caller = {
      account,
      actor: { account, via: "api", viaId: "k1" },
      through: { scopes: [], cap },
      app: "API key Test",
    };
  };
  const send = async (path: string, init: RequestInit = {}) =>
    (await handler(new Request(`https://home.example.org${path}`, init), info))!;
  const spec = async (path = "/rest/v1/openapi.json") =>
    (await (await send(path)).json()) as {
      paths: Record<string, Record<string, Record<string, unknown>>>;
      servers: { url: string }[];
      tags: { name: string; description?: string }[];
    };

  it("answers only below its prefix and asks who calls", async () => {
    expect(await handler(new Request("https://home.example.org/api/x"), info)).toBeNull();
    const r = await send("/rest/v1/openapi.json");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe("Bearer");
  });

  it("describes every tool for an admin in the browser, one path per instance", async () => {
    asBrowser(ada);
    const doc = await spec();
    expect(doc.servers[0]!.url).toBe("https://home.example.org/rest/v1");
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/shelf/add",
      "/shelf/list",
      "/wallbox/@carport/status",
      "/wallbox/@garage/status",
    ]);
    const list = doc.paths["/shelf/list"]!.get!;
    expect(list.summary).toBe("See the shelf");
    expect(list.parameters).toEqual([
      {
        name: "limit",
        in: "query",
        required: false,
        description: "At most this many.",
        schema: { type: "integer", minimum: 1, description: "At most this many." },
      },
      { name: "full", in: "query", required: false, schema: { type: "boolean" } },
    ]);
    const add = doc.paths["/shelf/add"]!.post!;
    expect(add["x-decision"]).toBe("confirm");
    expect(String(add.description)).toContain("only after confirmation");
    expect(Object.keys(add.responses as object)).toContain("202");
    // The path names the instance; the input no longer asks for it.
    const garage = doc.paths["/wallbox/@garage/status"]!.get!;
    expect(garage.parameters).toBeUndefined();
    expect(garage["x-instance"]).toEqual({ id: "garage", name: "Garage" });
    expect(doc.tags).toEqual([{ name: "shelf", description: "Shelf" }, { name: "wallbox" }]);
  });

  it("leaves out what the caller may not read, and answers 404 for it", async () => {
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s0" },
      lea.id,
      "wallbox.@carport",
      "none",
    );
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s0" },
      lea.id,
      "shelf.add",
      "read",
    );
    asKey(lea, "write");
    const doc = await spec();
    expect(Object.keys(doc.paths).sort()).toEqual(["/shelf/list", "/wallbox/@garage/status"]);
    expect((await send("/rest/v1/wallbox/@carport/status")).status).toBe(404);
    expect((await send("/rest/v1/shelf/add", { method: "POST", body: "{}" })).status).toBe(404);
    expect((await send("/rest/v1/wallbox/@garage/status")).status).toBe(200);
  });

  it("caps an API key: a read key sees no write tool", async () => {
    asKey(ada, "read");
    expect(Object.keys((await spec()).paths)).not.toContain("/shelf/add");
  });

  it("lets an admin in the browser see the description as another person sees it", async () => {
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s0" },
      lea.id,
      "wallbox",
      "none",
    );
    asBrowser(ada);
    const doc = await spec(`/rest/v1/openapi.json?as=${lea.id}`);
    expect(Object.keys(doc.paths).sort()).toEqual(["/shelf/add", "/shelf/list"]);
    // Nobody else may look through another's eyes: neither a key nor a person who is no admin.
    asKey(ada, "write");
    expect((await send(`/rest/v1/openapi.json?as=${lea.id}`)).status).toBe(404);
    asBrowser(lea);
    expect((await send(`/rest/v1/openapi.json?as=${ada.id}`)).status).toBe(404);
  });

  it("reads with query parameters turned into the schema's types", async () => {
    shelf.push("Rice", "Beans");
    asKey(lea, "read");
    const r = await send("/rest/v1/shelf/list?limit=1&full=true");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ text: "2 items", data: { items: ["Rice"], full: true } });
    const bad = await send("/rest/v1/shelf/list?limit=zero");
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code: string }).code).toBe("input");
    expect((await send("/rest/v1/shelf/list", { method: "POST" })).status).toBe(405);
  });

  it("says and logs that a tool could not do its job, for a read and a confirmed change", async () => {
    const failing = async () => ({ text: "The shelf is out of reach.", failed: true as const });
    const about = { title: { en: "Reach", de: "Reichen" }, description: "Reaches the shelf." };
    tools.add({ name: "shelf.look", ...about, kind: "read", run: failing });
    tools.add({
      name: "shelf.clear",
      ...about,
      kind: "write",
      preview: async () => "Would clear the shelf.",
      run: failing,
    });
    asKey(lea, "write");
    const read = await send("/rest/v1/shelf/look");
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ text: "The shelf is out of reach.", failed: true });
    const first = await send("/rest/v1/shelf/clear", { method: "POST" });
    const { confirmation } = (await first.json()) as { confirmation: string };
    const done = await send("/rest/v1/shelf/clear", { method: "POST", headers: { confirmation } });
    expect(await done.json()).toEqual({ text: "The shelf is out of reach.", failed: true });
    const lines = await log.read(ada, { action: "tool.call" });
    expect(lines.map((l) => `${l.target} ${l.result}`)).toEqual([
      "shelf.clear failed",
      "shelf.clear previewed",
      "shelf.look failed",
    ]);
    expect(lines[0]!.details).toMatchObject({ result: "The shelf is out of reach." });
  });

  it("reads after a confirmation where reading is asked (#592)", async () => {
    shelf.push("Rice");
    const admin: Actor = { account: ada, via: "session", viaId: "s2", fresh: true };
    const column = { kind: "person", id: lea.id } as const;
    await rights.setGrant(admin, { column, row: "shelf.list", rights: ["R"], grant: "ask" });
    asKey(lea, "read");
    const op = (await spec()).paths["/shelf/list"]!.get!;
    expect(op["x-decision"]).toBe("confirm");
    expect(op.description).toContain("Reads only after confirmation");
    const first = await send("/rest/v1/shelf/list?limit=1");
    expect(first.status).toBe(202);
    const { confirmation, preview } = (await first.json()) as Record<string, string>;
    expect(preview).toBe("Only reads, changes nothing.");
    const headers = { confirmation: confirmation! };
    expect((await send("/rest/v1/shelf/list?limit=1", { headers })).status).toBe(200);
    expect((await send("/rest/v1/shelf/list?limit=1", { headers })).status).toBe(409);
  });

  it("writes after a preview and the confirmation, once, and logs both", async () => {
    asKey(lea, "write");
    const body = JSON.stringify({ item: "Rice" });
    const first = await send("/rest/v1/shelf/add", { method: "POST", body });
    expect(first.status).toBe(202);
    const preview = (await first.json()) as { preview: string; confirmation: string };
    expect(preview.preview).toBe("Would put Rice on the shelf.");
    expect(shelf).toEqual([]);
    // Other arguments do not fit the confirmation.
    const other = await send("/rest/v1/shelf/add", {
      method: "POST",
      body: JSON.stringify({ item: "Gold" }),
      headers: { confirmation: preview.confirmation },
    });
    expect(other.status).toBe(409);
    const again = await send("/rest/v1/shelf/add", { method: "POST", body });
    const token = ((await again.json()) as { confirmation: string }).confirmation;
    const done = await send("/rest/v1/shelf/add", {
      method: "POST",
      body,
      headers: { confirmation: token },
    });
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ text: "Put Rice on the shelf." });
    expect(shelf).toEqual(["Rice"]);
    const lines = await log.read(ada, { action: "tool.call" });
    expect(lines.map((l) => l.result)).toEqual(
      expect.arrayContaining(["previewed", "refused", "confirmed"]),
    );
    const confirmed = lines.find((l) => l.result === "confirmed")!;
    expect(confirmed.details).toMatchObject({ item: "Rice", app: "API key Test", api: "rest" });
  });

  it("asks the person itself when a key changes something, where the app has approvals", async () => {
    const approvals = new Approvals({
      store,
      log,
      clock: Date.now,
      url: "https://home.example.org/approvals",
      holdMs: 20,
      pollMs: 2,
    });
    handler = restRoutes({
      tools,
      rights,
      confirmations: new Confirmations(store, log, Date.now, rights, undefined, approvals),
      log,
      authenticate: async () => caller,
      account: (id) => store.accounts.get(id),
      info: { title: "Shelf", version: "1.0.0" },
      writes: true,
    });
    asKey(lea, "write");
    const add = (item: string, headers = {}) =>
      send("/rest/v1/shelf/add", { method: "POST", body: JSON.stringify({ item }), headers });
    const described = (await spec()).paths["/shelf/add"]!.post!;
    expect(described.parameters).toBeUndefined();
    expect(Object.keys(described.responses as object)).toEqual(
      expect.arrayContaining(["200", "202", "403"]),
    );
    expect(described.responses).not.toHaveProperty("409");

    const first = await add("Rice", { confirmation: "bas_cf_made-up" });
    expect(first.status).toBe(202);
    const waits = (await first.json()) as Record<string, unknown>;
    expect(waits).toMatchObject({
      status: "waiting",
      preview: "Would put Rice on the shelf.",
      url: "https://home.example.org/approvals",
    });
    expect(waits).not.toHaveProperty("confirmation");
    expect(shelf).toEqual([]);

    const person = { account: lea, via: "session", viaId: "s1" } as const;
    const answer = async (allow: boolean) => {
      const [asked] = await approvals.waiting(person);
      expect(asked!.app).toBe("API key Test");
      await approvals.answer(person, asked!.id, { allow });
    };
    await answer(true);
    expect((await add("Rice")).status).toBe(200);
    expect(shelf).toEqual(["Rice"]);
    // One yes, one call.
    expect((await add("Rice")).status).toBe(202);
    await answer(false);
    const no = await add("Rice");
    expect([no.status, ((await no.json()) as { code: string }).code]).toEqual([403, "person"]);
    expect(shelf).toEqual(["Rice"]);

    // The person at the browser confirms as before.
    asBrowser(lea);
    const own = await add("Salt", { origin: "https://home.example.org" });
    expect(await own.json()).toMatchObject({ status: "preview" });
    expect((await spec()).paths["/shelf/add"]!.post!.parameters).toHaveLength(1);
  });

  it("refuses a change from another site in the browser", async () => {
    asBrowser(ada);
    const r = await send("/rest/v1/shelf/add", {
      method: "POST",
      body: JSON.stringify({ item: "Rice" }),
      headers: { origin: "https://evil.example.net" },
    });
    expect(r.status).toBe(403);
    const ok = await send("/rest/v1/shelf/add", {
      method: "POST",
      body: JSON.stringify({ item: "Rice" }),
      headers: { origin: "https://home.example.org" },
    });
    expect(ok.status).toBe(202);
  });

  it("speaks German when asked", async () => {
    asBrowser(ada);
    const doc = await spec("/rest/v1/openapi.json?lang=de");
    expect(doc.paths["/shelf/list"]!.get!.summary).toBe("Regal ansehen");
    expect(doc.paths["/shelf/list"]!.get!.description).toBe("Listet das Regal.");
    // Without a German text the English one stands there.
    expect(String(doc.paths["/shelf/add"]!.post!.description)).toContain("Puts an item");
    const r = await send("/rest/v1/nothing", { headers: { "accept-language": "de-DE" } });
    expect(((await r.json()) as { error: string }).error).toContain("gibt es nicht");
  });

  it("shows an admin what an approved AI assistant sees, and reads through its eyes", async () => {
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s0" },
      lea.id,
      "wallbox.@carport",
      "none",
    );
    asBrowser(ada);
    const viewers = (await (await send("/rest/v1/viewers")).json()) as {
      assistants: { id: string; app: string; person: string }[];
    };
    expect(viewers.assistants).toEqual([{ id: "connection:g7", app: "Claude", person: "Lea" }]);
    // Read scope, its person's levels and the read-only start of connections.
    const doc = await spec("/rest/v1/openapi.json?as=connection:g7");
    expect(Object.keys(doc.paths).sort()).toEqual(["/shelf/list", "/wallbox/@garage/status"]);
    const seen = { "view-as": "connection:g7" };
    const r = await send("/rest/v1/wallbox/@garage/status", { headers: seen });
    expect(await r.json()).toEqual({ text: "garage: idle" });
    expect((await send("/rest/v1/wallbox/@carport/status", { headers: seen })).status).toBe(404);
    const [line] = await log.read(ada, { action: "tool.call" });
    expect(line!.actor).toBe(ada.id);
    expect(line!.details).toMatchObject({ viewedAs: "Claude (Lea)", api: "rest" });
    // A change through other eyes is refused, even where the other may write.
    const write = await send("/rest/v1/shelf/add", {
      method: "POST",
      body: JSON.stringify({ item: "Rice" }),
      headers: { "view-as": lea.id },
    });
    expect(write.status).toBe(403);
    // Only an admin in the browser.
    asKey(ada, "write");
    expect((await send("/rest/v1/viewers")).status).toBe(404);
    expect((await send("/rest/v1/shelf/list", { headers: seen })).status).toBe(404);
  });

  it("lets a tool ask what the caller may use: oneself, or through the eyes looked through (CustosHome ADR 0003)", async () => {
    tools.add({
      name: "home.ask",
      title: { en: "Ask every wallbox", de: "Jede Wallbox fragen" },
      description: "Names the wallboxes the caller may read.",
      kind: "read",
      run: async (_input, context) => {
        const open: string[] = [];
        for (const i of ["garage", "carport"])
          if ((await context.may?.(`wallbox.@${i}.status`)) === "allow") open.push(i);
        return open.join(", ");
      },
    });
    await rights.setForPerson(
      { account: ada, via: "session", viaId: "s0" },
      lea.id,
      "wallbox.@carport",
      "none",
    );
    asKey(lea, "read");
    expect(await (await send("/rest/v1/home/ask")).json()).toEqual({ text: "garage" });
    asBrowser(ada);
    expect(await (await send("/rest/v1/home/ask")).json()).toEqual({ text: "garage, carport" });
    const seen = { "view-as": "connection:g7" };
    expect(await (await send("/rest/v1/home/ask", { headers: seen })).json()).toEqual({
      text: "garage",
    });
  });

  it("offers only read tools unless writes are switched on", async () => {
    const tools = new McpTools(rights, [
      {
        name: "shelf.peek",
        title: { en: "Peek", de: "Gucken" },
        description: "Looks.",
        kind: "read",
        run: async () => "ok",
      },
      {
        name: "shelf.put",
        title: { en: "Put", de: "Legen" },
        description: "Puts.",
        kind: "write",
        preview: async () => "Would put.",
        run: async () => "Put.",
      },
    ]);
    handler = restRoutes({
      tools,
      rights,
      confirmations: new Confirmations(store, log, Date.now, rights),
      log,
      authenticate: async () => caller,
      account: (id) => store.accounts.get(id),
      info: { title: "Shelf", version: "1.0.0" },
    });
    asBrowser(ada);
    expect(Object.keys((await spec()).paths)).toEqual(["/shelf/peek"]);
    expect((await send("/rest/v1/shelf/put", { method: "POST" })).status).toBe(404);
  });

  it("offers only the open actions of a tool, and refuses the others before the preview (#481)", async () => {
    tools.add({
      name: "shelf.change",
      title: { en: "Change the shelf", de: "Regal ändern" },
      description: "Renames or empties the shelf.",
      kind: "write",
      rights: { by: "action", values: { rename: ["U"], empty: ["D"] } },
      inputSchema: {
        type: "object",
        properties: { action: { type: "string", enum: ["rename", "empty"] } },
        required: ["action"],
      },
      preview: async ({ action }) => `Would ${String(action)}.`,
      run: async ({ action }) => `Did ${String(action)}.`,
    });
    await rights.setGrant(
      { account: ada, via: "session", viaId: "s1", fresh: true },
      { column: { kind: "person", id: lea.id }, row: "shelf", rights: ["D"], grant: "no" },
    );
    asKey(lea, "write");
    expect(JSON.stringify((await spec()).paths["/shelf/change"])).toContain('"enum":["rename"]');
    const post = (action: string) =>
      send("/rest/v1/shelf/change", { method: "POST", body: JSON.stringify({ action }) });
    expect((await post("rename")).status).toBe(202);
    const refused = await post("empty");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "not-allowed" });
    expect((await post("burn")).status).toBe(400);
  });
});
