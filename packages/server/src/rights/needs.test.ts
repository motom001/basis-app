import { beforeEach, describe, expect, it } from "vitest";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { type McpTool, McpTools, withOpenValues } from "../mcp/tools.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { Confirmations } from "./confirm.js";
import { bothNeeded, type Grant, neededFor, type NeededRights, type Right } from "./grants.js";
import { Rights, type RightsColumn } from "./rights.js";

/** What a call of a tool needs, by its input, and updates that say something else (ADR 0006, #481). */
const system: Actor = { account: null, via: "system", viaId: null };
const CLAUDE: RightsColumn = { kind: "connection", id: "g1" };
const BY_ACTION: NeededRights = {
  by: "action",
  values: { rename: ["U"], remove: ["D"], save: ["C", "U"] },
};

describe("what one call needs", () => {
  it("goes by the value, and is strict for a value nobody named", () => {
    expect(neededFor(BY_ACTION, { action: "rename" })).toEqual(["U"]);
    expect(neededFor(BY_ACTION, { action: "wipe" })).toEqual(["C", "U", "D", "X"]);
    expect(neededFor(BY_ACTION, { action: "constructor" })).toEqual(["C", "U", "D", "X"]);
    expect(neededFor(BY_ACTION, {})).toEqual(["C", "U", "D", "X"]);
    expect(neededFor(BY_ACTION, null)).toEqual(["C", "U", "D", "X"]);
    expect(neededFor(BY_ACTION)).toEqual(["C", "U", "D"]);
  });

  it("joins what an update says with what was there before", () => {
    const now = { by: "action", values: { rename: ["U"], remove: ["U"], wipe: ["U"] } } as const;
    expect(bothNeeded(now, BY_ACTION)).toEqual({
      by: "action",
      values: { rename: ["U"], remove: ["U", "D"], wipe: ["C", "U", "D", "X"] },
    });
    expect(bothNeeded(["X"], ["C", "U", "D", "X"])).toEqual(["C", "U", "D", "X"]);
    expect(bothNeeded({ by: "method", values: { POST: ["C"] } }, BY_ACTION)).toEqual({
      by: "method",
      values: { POST: ["C", "U", "D", "X"] },
    });
  });
});

describe("rights by the input of a call", () => {
  let store: Store;
  let rights: Rights;
  let tools: McpTools;
  let lea: Account;
  let admin: Actor;
  let stale: Actor;
  const ran: unknown[] = [];

  const tool = (needs?: NeededRights, more: Partial<McpTool> = {}): McpTool => ({
    name: "net.devices.change",
    title: { en: "Change devices", de: "Geräte ändern" },
    description: "Changes devices.",
    kind: "write",
    ...(needs ? { rights: needs } : {}),
    inputSchema: {
      type: "object",
      properties: { action: { type: "string", enum: ["rename", "remove", "save"] } },
      required: ["action"],
    },
    preview: async () => "would change",
    run: async (input) => {
      ran.push(input);
      return "changed";
    },
    ...more,
  });
  const through = { scopes: ["mcp:read", "mcp:write"], connection: "g1" };
  const decide = (action?: string, name = "net.devices.change") =>
    rights.authorize({
      account: lea,
      tool: name,
      through,
      ...(action ? { args: { action } } : {}),
    });
  const set = (row: string, r: string, grant: Grant, column = CLAUDE) =>
    rights.setGrant(admin, { column, row, rights: [...r] as Right[], grant });
  const row = async () =>
    (await rights.matrix(admin, [CLAUDE])).rows.find((r) => r.name === "net.devices.change")!;

  beforeEach(async () => {
    ran.length = 0;
    store = memoryStore();
    const log = new AuditLog(store, Date.now);
    const accounts = new Accounts(store, log, Date.now);
    rights = new Rights(store, log, Date.now, { connectionDefault: "read" });
    tools = new McpTools(rights);
    const ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
    await store.oauth.putClient({
      id: "c1",
      name: "Claude",
      redirectUris: ["https://claude.example/back"],
      auth: "none",
      secretHash: null,
      source: "fixed",
      createdAt: 0,
      fetchedAt: null,
    });
    await store.oauth.createGrant({
      id: "g1",
      clientId: "c1",
      accountId: lea.id,
      scopes: ["mcp:read", "mcp:write"],
      resource: "https://home.example.org/mcp",
      createdAt: 0,
      lastUsedAt: null,
      accessHash: "a",
      accessUntil: 0,
      refreshHash: "r",
      refreshUntil: Number.MAX_SAFE_INTEGER,
      previousRefreshHash: null,
    });
    stale = { account: ada, via: "session", viaId: "s1" };
    admin = { ...stale, fresh: true };
    await rights.moveToTable({ connections: ["g1"] });
  });

  it("allows one action and refuses another, before any preview", async () => {
    tools.add(tool(BY_ACTION));
    await set("net", "U", "ask");
    expect(await decide("rename")).toBe("confirm");
    expect(await decide("remove")).toBe("deny");
    expect(await decide("save")).toBe("deny");
    // Without the arguments the answer holds for every call.
    expect(await decide()).toBe("deny");
    const offer = await rights.offer({ account: lea, tool: "net.devices.change", through });
    expect(offer).toEqual({
      decision: "confirm",
      only: { input: "action", values: ["rename"] },
    });
    expect(withOpenValues(tool().inputSchema!, [offer]).properties!.action).toMatchObject({
      enum: ["rename"],
    });
    const confirmations = new Confirmations(store, new AuditLog(store, Date.now), Date.now, rights);
    let previews = 0;
    const call = (action: string) =>
      confirmations.run({
        actor: { account: lea, via: "session", viaId: "s2" },
        tool: "net.devices.change",
        through,
        args: { action },
        preview: async () => ++previews,
        run: async () => "changed",
      });
    expect(await call("remove")).toEqual({ status: "denied", reason: "rights" });
    expect(previews).toBe(0);
    expect(await call("rename")).toMatchObject({ status: "preview" });
  });

  it("shows each right of such a tool for itself", async () => {
    tools.add(tool(BY_ACTION));
    await set("net", "U", "yes");
    const cells = await rights.cells(admin, [CLAUDE]);
    expect(cells["connection:g1"]!["net.devices.change"]).toEqual({
      has: { C: "no", U: "yes", D: "no" },
    });
    expect(await row()).toMatchObject({ needs: ["C", "U", "D"], by: BY_ACTION });
  });

  it("does not let an update do more by calling a deletion a change", async () => {
    tools.add(tool(BY_ACTION));
    await set("net", "U", "ask");
    tools.add(tool({ by: "action", values: { rename: ["U"], remove: ["U"], save: ["C", "U"] } }));
    expect(await decide("rename")).toBe("confirm");
    expect(await decide("remove")).toBe("deny");
    expect(await row()).toMatchObject({
      reclassified: true,
      by: { values: { remove: ["U", "D"] } },
    });
    // Another click does not take it over by the way.
    await set("net", "C", "ask");
    expect(await decide("remove")).toBe("deny");
    await expect(rights.acceptNeeds(stale, "net.devices.change", ["U"])).rejects.toMatchObject({
      code: "not-fresh",
    });
    await rights.acceptNeeds(admin, "net.devices.change", (await row()).update!.now);
    expect(await decide("remove")).toBe("confirm");
    expect((await row()).reclassified).toBeUndefined();
  });

  it("shows old and new, and refuses to accept what was not shown", async () => {
    tools.add(tool(BY_ACTION));
    await set("net", "U", "ask");
    const now = { by: "action", values: { rename: ["U"], remove: ["U"], save: ["U"] } } as const;
    tools.add(tool(now));
    expect((await row()).update).toEqual({ before: BY_ACTION, now });
    // Meanwhile another version is installed, with an action more.
    tools.add(tool({ ...now, values: { ...now.values, wipe: ["U"] } }));
    await expect(rights.acceptNeeds(admin, "net.devices.change", now)).rejects.toMatchObject({
      code: "conflict",
    });
    expect(await decide("remove")).toBe("deny");
    expect(await row()).toMatchObject({ reclassified: true });
  });

  it("does not let an update do more by naming fewer rights, a new action or reading", async () => {
    tools.add(tool());
    await set("net", "XR", "yes");
    tools.add(tool(["X"]));
    expect(await decide()).toBe("deny");
    tools.add(tool({ by: "action", values: { rename: ["X"], remove: ["D"] } }));
    expect(await decide("rename")).toBe("deny");
    const { preview: _, ...reads } = tool();
    tools.add({ ...reads, kind: "read" });
    expect(await decide()).toBe("deny");
  });

  it("takes a new saying over by itself where nobody can do more by it", async () => {
    tools.add(tool());
    await set("net", "CUDX", "no");
    tools.add(tool(["X"]));
    expect((await row()).reclassified).toBeUndefined();
    expect(await row()).toMatchObject({ needs: ["X"] });
    await set("net", "X", "ask");
    expect(await decide()).toBe("confirm");
  });

  it("holds for every connection of a package, also one added later", async () => {
    const named = (needs: NeededRights, ...ids: string[]) =>
      tool(needs, { instances: ids.map((id) => ({ id, name: id })) });
    tools.add(named(["D"], "attic"));
    await set("net", "U", "ask");
    tools.add(named(["U"], "attic", "cellar"));
    expect(await decide(undefined, "net.@attic.devices.change")).toBe("deny");
    expect(await decide(undefined, "net.@cellar.devices.change")).toBe("deny");
    await rights.acceptNeeds(admin, "net.@attic.devices.change", ["U"]);
    expect(await decide(undefined, "net.@cellar.devices.change")).toBe("confirm");
  });
});
