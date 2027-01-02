import { beforeEach, describe, expect, it } from "vitest";
import type { Rule, RuleSet } from "@basis-app/rules";
import { Accounts, type Actor } from "../accounts/accounts.js";
import type { ApiKeys } from "../api-keys/api-keys.js";
import { NotFresh } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import type { OAuthServer } from "../oauth/server.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import type { Grant, Right } from "./grants.js";
import {
  CHANGES_KEPT,
  type Level,
  type ReadRight,
  Rights,
  type RightsColumn,
  type Through,
  type ToolInfo,
} from "./rights.js";
import { rightsRoutes } from "./routes.js";

/** The one table of rights: C, R, U, D and X (ADR 0006, #481). A made-up home only. */
const system: Actor = { account: null, via: "system", viaId: null };
const tool = (name: string, kind: "read" | "write", more: Partial<ToolInfo> = {}): ToolInfo => ({
  name,
  kind,
  title: { en: name, de: name },
  ...more,
});
const TOOLS = [
  tool("docker.containers.list", "read"),
  tool("docker.containers.logs", "read"),
  tool("docker.containers.restart", "write", { rights: ["X"] }),
  tool("docker.images.list", "read"),
  tool("home.lights.see", "read"),
  tool("home.lights.change", "write"),
  tool("home.scenes.add", "write", { rights: ["C"] }),
  tool("home.scenes.remove", "write", { rights: ["D"] }),
  tool("net.hosts.list", "read"),
  tool("net.hosts.scan", "read", { assistant: "none" }),
  tool("net.hosts.block", "write", { assistant: "none" }),
];
const CLAUDE: RightsColumn = { kind: "connection", id: "g1" };
const NEW: RightsColumn = { kind: "connection-default" };

describe("one table of rights", () => {
  let store: Store;
  let log: AuditLog;
  let rights: Rights;
  let ada: Account;
  let lea: Account;
  let stale: Actor;
  let admin: Actor;

  const via = (connection: string): Through => ({
    scopes: ["mcp:read", "mcp:write"],
    connection,
  });
  const key = (id: string): Through => ({ scopes: [], cap: "write", app: `key:${id}` });
  const decide = (name: string, through: Through | null = via("g1")) =>
    rights.authorize({ account: lea, tool: name, through });
  const set = (column: RightsColumn, row: string, r: string, grant: Grant, actor: Actor = admin) =>
    rights.setGrant(actor, { column, row, rights: [...r] as Right[], grant });

  beforeEach(async () => {
    store = memoryStore();
    log = new AuditLog(store, Date.now);
    const accounts = new Accounts(store, log, Date.now);
    rights = new Rights(store, log, Date.now, { tools: TOOLS, connectionDefault: "read" });
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
    stale = { account: ada, via: "session", viaId: "s1" };
    admin = { ...stale, fresh: true };
  });

  it("tells the rights apart, for a whole group", async () => {
    await set(CLAUDE, "home.scenes", "C", "ask");
    expect(await decide("home.scenes.add")).toBe("confirm");
    expect(await decide("home.scenes.remove")).toBe("deny");
    await rights.setForPerson(admin, lea.id, "home.scenes", "write");
    await set(CLAUDE, "home", "D", "yes");
    expect(await decide("home.scenes.remove")).toBe("allow");
    expect(await decide("home.scenes.add")).toBe("confirm");
  });

  it("asks before reading where the table says so (#592)", async () => {
    await set(CLAUDE, "docker", "R", "ask");
    expect(await decide("docker.images.list")).toBe("confirm");
    expect(await decide("home.lights.change")).toBe("deny");
    await set(CLAUDE, "docker.images", "R", "yes");
    expect(await decide("docker.images.list")).toBe("allow");
    expect(await decide("docker.containers.logs")).toBe("confirm");
    // Several rights allowed at once for a group are about the others: reading stays asked.
    await set(CLAUDE, "docker", "RU", "yes");
    expect(await decide("docker.containers.logs")).toBe("confirm");
    await set(CLAUDE, "docker", "R", "yes");
    expect(await decide("docker.containers.logs")).toBe("allow");
    // No fresh sign-in to ask more often, one to ask less.
    await set(CLAUDE, "docker", "R", "ask", stale);
    await expect(set(CLAUDE, "docker", "R", "yes", stale)).rejects.toBeInstanceOf(NotFresh);
  });

  it("needs C, U, D and X for a tool that does not say what it does", async () => {
    await set(CLAUDE, "home.lights", "CUD", "ask");
    expect(await decide("home.lights.change")).toBe("deny");
    await set(CLAUDE, "home.lights", "X", "ask");
    expect(await decide("home.lights.change")).toBe("confirm");
  });

  it("holds for everything below, also where a row had its own", async () => {
    await set(CLAUDE, "docker.containers.logs", "R", "no");
    await set(CLAUDE, "docker", "R", "no");
    await set(CLAUDE, "docker", "R", "yes");
    expect(await decide("docker.containers.logs")).toBe("allow");
    await set(CLAUDE, "docker.containers", "R", "no");
    expect(await decide("docker.containers.logs")).toBe("deny");
    expect(await decide("docker.images.list")).toBe("allow");
  });

  it("opens a tool locked for API keys with its package, and the table shows what holds", async () => {
    const KEY: RightsColumn = { kind: "key", id: "k1" };
    const block = "net.hosts.block";
    const holds = async (grant: Grant, decision: string) => {
      const cells = await rights.cells(admin, [KEY, { kind: "key-default" }]);
      expect(cells["key:k1"]![block]!.has.U).toBe(grant);
      expect(await decide(block, key("k1"))).toBe(decision);
      const level = (await rights.matrix(admin, [KEY])).cells["key:k1"]![block]!.effective;
      expect(["none", "read"].includes(level!)).toBe(grant === "no");
    };
    // By default the lock is about AI assistants alone.
    await holds("yes", "confirm");
    rights = new Rights(store, log, Date.now, {
      tools: TOOLS,
      connectionDefault: "read",
      lockKeys: true,
    });
    // No row says anything: closed, while reading and other changes stay as they are.
    await holds("no", "deny");
    expect(await decide("net.hosts.scan", key("k1"))).toBe("allow");
    expect(await decide("home.scenes.add", key("k1"))).toBe("confirm");
    // Allowing other rights of the package does not open it, allowing it does, and needs a fresh sign-in.
    await set(KEY, "net", "R", "yes");
    await holds("no", "deny");
    await expect(set(KEY, "net", "CUDX", "ask", stale)).rejects.toBeInstanceOf(NotFresh);
    await set(KEY, "net", "CUDX", "ask");
    await holds("ask", "confirm");
    // Closed in its own row, it opens again with its group.
    await set(KEY, block, "CUDX", "no");
    await holds("no", "deny");
    await set(KEY, "net.hosts", "CUDX", "ask");
    await holds("ask", "confirm");
    // An AI assistant still needs the tool's own row.
    await set(CLAUDE, "net", "CUDX", "ask");
    expect(await decide(block)).toBe("deny");
  });

  it("opens a locked tool with its package for AI assistants too, where the app says so", async () => {
    const [block, scan] = ["net.hosts.block", "net.hosts.scan"];
    rights = new Rights(store, log, Date.now, {
      tools: TOOLS,
      connectionDefault: "read",
      groupsOpenLocked: true,
    });
    const shown = async (name: string, right: Right) =>
      (await rights.cells(admin, [CLAUDE]))["connection:g1"]![name]!.has[right];
    const { rows } = await rights.matrix(admin, [CLAUDE]);
    expect(rows.find((r) => r.name === block)?.opensWithGroup).toBe(true);
    expect(rows.find((r) => r.name === "net.hosts.list")?.opensWithGroup).toBeUndefined();
    // What a new assistant may do without any row leaves it closed, reading too.
    expect(await decide(block)).toBe("deny");
    expect(await decide(scan)).toBe("deny");
    await expect(set(CLAUDE, "net", "CUDX", "ask", stale)).rejects.toBeInstanceOf(NotFresh);
    await set(CLAUDE, "net", "CUDX", "ask");
    expect(await decide(block)).toBe("confirm");
    expect(await shown(block, "U")).toBe("ask");
    expect(await decide(scan)).toBe("deny");
    await set(CLAUDE, "net", "R", "yes");
    expect(await decide(scan)).toBe("allow");
    // Closed in its own row, it opens again with its group.
    await set(CLAUDE, block, "CUDX", "no");
    expect(await decide(block)).toBe("deny");
    await set(CLAUDE, "net.hosts", "CUDX", "ask");
    expect(await decide(block)).toBe("confirm");
    // A new assistant starts with what the column of new ones allows.
    await set(NEW, "net", "CUDX", "ask");
    expect(await decide(block, via("g2"))).toBe("confirm");
    expect(await decide(scan, via("g2"))).toBe("deny");
  });

  it("opens a locked tool only in its own row, and closes it with its group", async () => {
    await set(CLAUDE, "net", "CRUDX", "ask");
    expect(await decide("net.hosts.list")).toBe("allow");
    expect(await decide("net.hosts.scan")).toBe("deny");
    expect(await decide("net.hosts.block")).toBe("deny");
    await set(CLAUDE, "net.hosts.block", "CUDX", "ask");
    expect(await decide("net.hosts.block")).toBe("confirm");
    await set(CLAUDE, "net", "CUDX", "ask");
    expect(await decide("net.hosts.block")).toBe("confirm");
    await set(CLAUDE, "net", "CUDX", "no");
    expect(await decide("net.hosts.block")).toBe("deny");
  });

  describe("allowing an app something without asking", () => {
    const X: RightsColumn = { kind: "key", id: "k1" };
    const restart = "docker.containers.restart";
    beforeEach(() => rights.moveToTable({ connections: ["g1"], keys: ["k1", "k2"] }));

    it("counts where only the default of the tool asks the person", async () => {
      expect(await decide(restart, key("k1"))).toBe("confirm");
      expect(await set(X, restart, "X", "yes")).toMatchObject({ tools: 1, grant: "yes" });
      expect(await decide(restart, key("k1"))).toBe("allow");
      // Nobody else gets anything by it, and the person is asked as before.
      expect(await decide(restart, key("k2"))).toBe("confirm");
      expect(await decide(restart, null)).toBe("confirm");
      const cells = await rights.cells(admin, [X], { "key:k1": { account: lea, cap: "write" } });
      expect(cells["key:k1"]![restart]).toEqual({ has: { X: "yes" } });
    });

    it("holds for an AI assistant and a whole group, until a row below asks", async () => {
      await set(CLAUDE, "home", "CUDX", "yes");
      expect(await decide("home.scenes.remove")).toBe("allow");
      await set(CLAUDE, "home.scenes", "D", "ask");
      expect(await decide("home.scenes.remove")).toBe("confirm");
      expect(await decide("home.scenes.add")).toBe("allow");
      await set(CLAUDE, "home", "D", "no");
      expect(await decide("home.scenes.remove")).toBe("deny");
    });

    it("never goes beyond a choice made for the person, the sign-in or the key", async () => {
      await set(X, restart, "X", "yes");
      await rights.setForPerson(admin, lea.id, restart, "confirm");
      expect(await decide(restart, key("k1"))).toBe("confirm");
      await rights.setForPerson(admin, lea.id, restart, "none");
      expect(await decide(restart, key("k1"))).toBe("deny");
      await rights.setForPerson(admin, lea.id, restart, null);
      expect(await decide(restart, { ...key("k1"), cap: "read" })).toBe("deny");
    });

    it("needs a fresh sign-in, and can be taken back", async () => {
      await expect(set(X, restart, "X", "yes", stale)).rejects.toThrow(NotFresh);
      const change = await set(X, restart, "X", "yes");
      await rights.undo(stale, change!.id);
      expect(await decide(restart, key("k1"))).toBe("confirm");
    });

    it("does not widen what a column said before", async () => {
      await store.settings.set("rights.key.k1", { "*": "write", docker: { X: "yes" } });
      expect(await decide(restart, key("k1"))).toBe("confirm");
      expect(await set(X, "docker", "X", "yes")).not.toBeNull();
      expect(await decide(restart, key("k1"))).toBe("allow");
    });

    it("shows in the column of new keys what a new key's call does", async () => {
      const shown = async () =>
        (await rights.cells(admin, [{ kind: "key-default" }]))["key-default"]![restart]!.has.X;
      expect(await shown()).toBe("ask");
      expect(await decide(restart, key("k3"))).toBe("confirm");
      await set({ kind: "key-default" }, restart, "X", "yes");
      expect(await shown()).toBe("yes");
      expect(await decide(restart, key("k4"))).toBe("allow");
      // One that was used before stays as it was.
      expect(await decide(restart, key("k3"))).toBe("confirm");
    });

    it("does not let an update of the tool end the questions", async () => {
      const edit = (r: Right) => tool("docker.containers.edit", "write", { rights: [r] });
      rights.register(edit("D"));
      await set({ kind: "key-default" }, "docker.containers.edit", "U", "yes");
      expect(await decide("docker.containers.edit", key("k9"))).toBe("confirm");
      rights.register(edit("U"));
      await set(X, "home.scenes.add", "C", "ask");
      expect(await decide("docker.containers.edit", key("k9"))).toBe("confirm");
      await rights.acceptNeeds(admin, "docker.containers.edit", ["U"]);
      expect(await decide("docker.containers.edit", key("k9"))).toBe("allow");
    });

    it("says whether it would end the questions", async () => {
      const ask = (through: Through) =>
        rights.neededUnasked({ account: lea, tool: restart, through, args: {} });
      expect(await ask(key("k1"))).toEqual(["X"]);
      expect(await ask({ ...key("k1"), cap: "confirm" })).toBeNull();
      expect(await ask({ scopes: [], cap: "write" })).toBeNull();
      await rights.setForPerson(admin, lea.id, "docker", "confirm");
      expect(await ask(key("k1"))).toBeNull();
    });
  });

  it("asks for a fresh sign-in to allow, not to take away", async () => {
    await set(CLAUDE, "docker", "R", "no", stale);
    await expect(set(CLAUDE, "docker", "R", "yes", stale)).rejects.toBeInstanceOf(NotFresh);
    await expect(set(CLAUDE, "docker", "X", "ask", stale)).rejects.toBeInstanceOf(NotFresh);
    expect(await decide("docker.images.list")).toBe("deny");
  });

  it("refuses unknown rows, rights and grants, other people than admins and one's own person", async () => {
    await expect(set(CLAUDE, "nas", "R", "no")).rejects.toMatchObject({ code: "not-found" });
    await expect(set(CLAUDE, "docker", "Z", "no")).rejects.toMatchObject({ code: "invalid" });
    await expect(set(CLAUDE, "docker", "R", "maybe" as Grant)).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(set({ kind: "person", id: ada.id }, "docker", "R", "no")).rejects.toMatchObject({
      code: "self",
    });
    const person: Actor = { account: lea, via: "session", viaId: "s2", fresh: true };
    await expect(set(CLAUDE, "docker", "R", "no", person)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(rights.undo(person, "x")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("takes a change back exactly, until a later one touched the same rows", async () => {
    await set(CLAUDE, "docker.containers.logs", "R", "no");
    const all = (await set(CLAUDE, "docker", "R", "no"))!;
    expect(all.tools).toBe(2);
    await expect(rights.undo(stale, all.id)).rejects.toBeInstanceOf(NotFresh);
    await rights.undo(admin, all.id);
    expect(await decide("docker.images.list")).toBe("allow");
    expect(await decide("docker.containers.logs")).toBe("deny");
    await expect(rights.undo(admin, all.id)).rejects.toMatchObject({ code: "conflict" });

    const first = (await set(CLAUDE, "docker.containers", "R", "no"))!;
    await set(CLAUDE, "docker", "R", "yes");
    await expect(rights.undo(admin, first.id)).rejects.toMatchObject({ code: "conflict" });
    expect((await rights.changes(admin)).map((c) => c.state)).toEqual([
      "open",
      "changed",
      "undone",
      "changed",
    ]);
    expect((await log.read(ada, { limit: 50 })).map((e) => e.action)).toContain("rights.undo");
  });

  it("says nothing changed when it did not, and keeps the last changes only", async () => {
    await set(CLAUDE, "docker", "R", "no");
    expect(await set(CLAUDE, "docker", "R", "no")).toBeNull();
    for (let i = 0; i < CHANGES_KEPT; i++) await set(CLAUDE, "docker", "R", i % 2 ? "no" : "yes");
    expect(await rights.changes(admin)).toHaveLength(CHANGES_KEPT);
  });

  it("loses no change when several come at once", async () => {
    await Promise.all([
      set(CLAUDE, "docker.images", "R", "no"),
      set(CLAUDE, "docker.containers", "R", "no"),
      set(CLAUDE, "home", "R", "no"),
    ]);
    for (const name of ["docker.images.list", "docker.containers.list", "home.lights.see"])
      expect(await decide(name)).toBe("deny");
    expect(await rights.changes(admin)).toHaveLength(3);
  });

  it("sets the rights of a person", async () => {
    await set({ kind: "person", id: lea.id }, "home.scenes", "D", "no");
    expect(await decide("home.scenes.remove", null)).toBe("deny");
    expect(await decide("home.scenes.add", null)).toBe("confirm");
  });

  it("shows what holds in the end, and where person or sign-in allow less", async () => {
    await rights.setForPerson(admin, lea.id, "home.scenes.add", "confirm");
    await set(CLAUDE, "home.scenes", "CD", "yes");
    await set({ kind: "person", id: lea.id }, "home.scenes.remove", "D", "no");
    const cells = await rights.cells(admin, [CLAUDE, NEW], {
      "connection:g1": { account: lea, scopes: ["mcp:read", "mcp:write"] },
    });
    // For this person somebody chose to be asked.
    expect(cells["connection:g1"]!["home.scenes.add"]).toEqual({
      has: { C: "ask" },
      limited: ["C"],
    });
    expect(cells["connection:g1"]!["home.scenes.remove"]).toEqual({
      has: { D: "no" },
      limited: ["D"],
    });
    expect(cells["connection:g1"]!["home.lights.change"]).toEqual({
      has: { C: "no", U: "no", D: "no", X: "no" },
    });
    expect(cells["connection-default"]!["net.hosts.scan"]).toEqual({ has: { R: "no" } });
  });

  it("names only the right that is allowed less, where they go by an input", async () => {
    rights.register(
      tool("home.setup.change", "write", {
        rights: { by: "action", values: { add: ["C"], edit: ["U"], remove: ["D"] } },
      }),
    );
    const limits = {
      "connection:g1": { account: lea, scopes: ["mcp:read", "mcp:write"] },
    };
    const cell = async () =>
      (await rights.cells(admin, [CLAUDE], limits))["connection:g1"]!["home.setup.change"];
    await rights.acceptNeeds(admin, "home.setup.change", {
      by: "action",
      values: { add: ["C"], edit: ["U"], remove: ["D"] },
    });
    await rights.setForPerson(admin, lea.id, "home.setup.change", "confirm");
    await set(CLAUDE, "home.setup.change", "C", "yes");
    expect(await cell()).toEqual({ has: { C: "ask", U: "no", D: "no" }, limited: ["C"] });
    // The others can still be allowed.
    await set(CLAUDE, "home.setup.change", "U", "ask");
    expect(await cell()).toEqual({ has: { C: "ask", U: "ask", D: "no" }, limited: ["C"] });
  });

  describe("moving the rules and levels", () => {
    const APPS = { connections: ["g1", "g2", "g3"], keys: ["k1", "k2"] };
    const decisions = async () => {
      const out: Record<string, string> = {};
      const callers = [...["g1", "g2", "g3", "later"].map(via), ...["k1", "k2", "later"].map(key)];
      for (const through of callers)
        for (const t of TOOLS)
          out[`${through.connection ?? through.app} ${t.name}`] = await decide(t.name, through);
      return out;
    };

    it("keeps what holds, drops the rules and keeps them to look at", async () => {
      const rules: RuleSet<ReadRight> = {
        standard: { R: true },
        rules: [
          {
            id: "r1",
            name: "Only Claude reads logs",
            when: [
              { kind: "app", value: "g1", not: true },
              { kind: "tool", value: "docker.containers.logs" },
            ],
            does: { R: "deny" },
          },
        ],
      };
      await rights.setReadRules(admin, "docker", rules, []);
      const before = await decisions();
      expect(await rights.moveToTable(APPS)).toEqual(["docker"]);
      expect(await decisions()).toEqual(before);
      expect(before["later docker.containers.logs"]).toBe("deny");
      expect(before["key:later docker.containers.logs"]).toBe("deny");
      expect(await rights.readRules("docker")).toBeNull();
      expect(await rights.beforeTable(admin)).toMatchObject([{ rules: { docker: rules } }]);
      expect(await rights.moveToTable(APPS)).toEqual([]);

      // Rules set afterwards, by an older page, are taken in too.
      await rights.setReadRules(admin, "home", { standard: { R: false }, rules: [] }, []);
      expect(await rights.moveToTable(APPS)).toEqual(["home"]);
      expect(await decide("home.lights.see")).toBe("deny");
      await set(CLAUDE, "home", "R", "yes");
      expect(await decide("home.lights.see")).toBe("allow");
    });

    it("gives a new app a copy of the column of new ones, at its first use", async () => {
      await rights.moveToTable(APPS);
      await set(NEW, "docker", "R", "no");
      expect(await decide("docker.images.list", via("g1"))).toBe("allow");
      expect(await decide("docker.images.list", via("later"))).toBe("deny");
      await set(NEW, "docker", "R", "yes");
      expect(await decide("docker.images.list", via("later"))).toBe("deny");
      expect(await decide("docker.images.list", via("latest"))).toBe("allow");
      await rights.endConnection("later");
      expect(await decide("docker.images.list", via("later"))).toBe("allow");
    });

    it("keeps every decision for many made-up rules and levels", async () => {
      const rows = [
        "docker",
        "docker.containers",
        "docker.containers.logs",
        "home",
        "home.scenes.add",
        "net",
        "net.hosts",
        "net.hosts.scan",
        "net.hosts.block",
      ];
      const levels: Level[] = ["none", "read", "confirm", "write"];
      let seed = 11;
      const pick = <T>(list: readonly T[]) => {
        seed = (seed * 48271) % 2147483647;
        return list[seed % list.length]!;
      };
      for (let round = 0; round < 60; round++) {
        for (const name of ["table", "before-table", "changes", "key-default"])
          await store.settings.set(`rights.${name}`, null);
        for (const column of [
          "connection-default",
          ...["g1", "g2", "g3", "later"].map((id) => `connection.${id}`),
          ...["k1", "k2", "later"].map((id) => `key.${id}`),
        ]) {
          const table: Record<string, Level> = {};
          if (!column.endsWith("later"))
            for (let i = 0; i < 3; i++) table[pick(rows)] = pick(levels);
          await store.settings.set(`rights.${column}`, table);
        }
        for (const name of ["docker", "home", "net"]) {
          const rules: Rule<ReadRight>[] = [0, 1, 2].map((i) => ({
            id: `r${i}`,
            name: `Rule ${i}`,
            when: [
              { kind: "tool", value: pick(rows), ...(pick([0, 1, 2]) ? {} : { not: true }) },
              ...(pick([0, 1])
                ? [
                    {
                      kind: "app",
                      value: pick(["g1", "g2", "key:k1"]),
                      ...(pick([0, 1]) ? {} : { not: true as const }),
                    },
                  ]
                : []),
            ],
            does: { R: pick(["grant", "deny"] as const) },
            ...(pick([0, 1]) ? { stop: true } : {}),
          }));
          await store.settings.set(
            `rights.rules.${name}`,
            pick([0, 1, 2]) ? { standard: { R: pick([true, false]) }, rules } : null,
          );
        }
        const before = await decisions();
        await rights.moveToTable(APPS);
        expect(await decisions()).toEqual(before);
      }
    });

    it("keeps the own row of a tool whose package is not loaded", async () => {
      const scan = TOOLS.find((t) => t.name === "net.hosts.scan")!;
      // The own row says the same as the group; only the own row opens a tool its package locks.
      await store.settings.set("rights.connection.g1", { net: "read", "net.hosts.scan": "read" });
      expect(await decide(scan.name)).toBe("allow");
      rights.unregister(scan.name);
      await rights.moveToTable(APPS);
      rights.register(scan);
      expect(await decide(scan.name)).toBe("allow");
      expect(await decide(scan.name, via("g2"))).toBe("deny");
      expect(await rights.closedByMove(admin)).toEqual([]);
    });

    it("never opens a tool that was not loaded, and reports what only a rule had opened", async () => {
      const scan = TOOLS.find((t) => t.name === "net.hosts.scan")!;
      const list = TOOLS.find((t) => t.name === "net.hosts.list")!;
      const open = (id: string, tool: string) => ({
        id,
        name: id,
        when: [{ kind: "tool", value: tool }],
        does: { R: "grant" as const },
      });
      await rights.setReadRules(
        admin,
        "net",
        { standard: { R: false }, rules: [open("r1", scan.name), open("r2", list.name)] },
        ["g1"],
      );
      expect(await decide(scan.name)).toBe("deny");
      for (const t of [scan, list]) rights.unregister(t.name);
      await rights.moveToTable(APPS);
      expect(await rights.closedByMove(admin)).toEqual([]);
      for (const t of [scan, list]) rights.register(t);
      expect(await decide(scan.name)).toBe("deny");
      expect(await rights.closedByMove(admin)).toContainEqual({
        column: "connection:g1",
        row: list.name,
      });
      await set(CLAUDE, "net.hosts", "R", "yes");
      expect((await rights.closedByMove(admin)).map((c) => c.column)).not.toContain(
        "connection:g1",
      );
    });

    it("never allows more when tools are missing, and names what it closed", async () => {
      const rows = TOOLS.map((t) => t.name).concat("docker", "docker.containers", "home", "net");
      const levels: Level[] = ["none", "read", "confirm", "write"];
      let seed = 5;
      const pick = <T>(list: readonly T[]) => {
        seed = (seed * 48271) % 2147483647;
        return list[seed % list.length]!;
      };
      const order = ["deny", "confirm", "allow"];
      for (let round = 0; round < 60; round++) {
        for (const name of ["table", "before-table", "changes", "key-default", "closed"])
          await store.settings.set(`rights.${name}`, null);
        for (const column of ["connection-default", "connection.g1", "connection.g2", "key.k1"])
          await store.settings.set(
            `rights.${column}`,
            Object.fromEntries([0, 1, 2].map(() => [pick(rows), pick(levels)])),
          );
        for (const column of ["connection.g3", "connection.later", "key.k2", "key.later"])
          await store.settings.set(`rights.${column}`, {});
        for (const name of ["docker", "home", "net"])
          await store.settings.set(
            `rights.rules.${name}`,
            pick([0, 1])
              ? {
                  standard: { R: pick([true, false]) },
                  rules: [0, 1].map((i) => ({
                    id: `r${i}`,
                    name: `Rule ${i}`,
                    when: [{ kind: "tool", value: pick(rows) }],
                    does: { R: pick(["grant", "deny"]) },
                  })),
                }
              : null,
          );
        const before = await decisions();
        const missing = TOOLS.filter(() => pick([0, 1, 2]) === 0);
        for (const t of missing) rights.unregister(t.name);
        await rights.moveToTable(APPS);
        for (const t of missing) rights.register(t);
        await rights.moveToTable(APPS);
        const after = await decisions();
        const closed = new Set((await rights.closedByMove(admin)).map((c) => c.row));
        for (const [call, was] of Object.entries(before)) {
          expect(order.indexOf(after[call]!), call).toBeLessThanOrEqual(order.indexOf(was));
          if (after[call] !== was)
            expect(
              [...closed].some((row) => call.includes(` ${row}`)),
              call,
            ).toBe(true);
        }
      }
    });
  });

  describe("routes", () => {
    let actor: Actor | null;
    const oauth = {
      connections: async () => [
        {
          id: "g1",
          app: "Claude",
          host: "claude.ai",
          accountId: lea.id,
          scopes: ["mcp:read", "mcp:write"],
          createdAt: 1,
          lastUsedAt: null,
        },
      ],
    } as unknown as OAuthServer;
    const apiKeys = { list: async () => [], throughOf: () => ({}) } as unknown as ApiKeys;
    const call = (path = "", method = "GET", body?: unknown) =>
      rightsRoutes({ rights, oauth, store, apiKeys, authenticate: async () => actor })(
        new Request(`http://custos.example/api/rights${path}`, {
          method,
          ...(body === undefined
            ? {}
            : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
        }),
      ) as Promise<Response>;
    const change = (row: string, r: Right[], grant: string) =>
      call("", "PUT", { change: { column: "connection:g1", row, rights: r, grant } });

    it("changes at once, takes back, and moves the rules first", async () => {
      actor = admin;
      await rights.setReadRules(admin, "docker", { standard: { R: false }, rules: [] }, []);
      const res = await change("docker", ["R"], "yes");
      expect(res.status).toBe(200);
      const { change: made } = (await res.json()) as { change: { id: string } };
      expect(await decide("docker.images.list")).toBe("allow");
      const body = (await (await call()).json()) as {
        columns: { key: string }[];
        rows: { name: string; needs?: string[] }[];
        table: {
          moved: boolean;
          cells: Record<string, Record<string, { has: Record<string, string> }>>;
          changes: { id: string; byName: string; state: string }[];
        };
      };
      expect(body.table.moved).toBe(true);
      expect(body.columns.map((c) => c.key)).toContain("key-default");
      expect(body.rows.find((r) => r.name === "home.lights.change")!.needs).toEqual([
        "C",
        "U",
        "D",
        "X",
      ]);
      expect(body.table.cells["connection:g1"]!["docker.images.list"]!.has).toEqual({ R: "yes" });
      expect(body.table.changes).toMatchObject([
        { id: made.id, byName: "Ada Demo", state: "open" },
      ]);
      expect((await call("/undo", "POST", { id: made.id })).status).toBe(204);
      expect(await decide("docker.images.list")).toBe("deny");
      expect((await call("/undo", "POST", { id: made.id })).status).toBe(409);
      const old = await call("/before");
      expect(old.headers.get("content-disposition")).toContain("rights-before.json");
      expect(await old.json()).toHaveLength(1);
    });

    it("refuses what does not fit", async () => {
      actor = stale;
      expect((await change("docker", ["X"], "ask")).status).toBe(403);
      expect((await change("docker", ["R"], "maybe")).status).toBe(400);
      expect((await change("nas", ["R"], "no")).status).toBe(404);
      expect((await call("/undo", "POST", {})).status).toBe(400);
      expect((await call("/undo", "POST", { id: "x" })).status).toBe(404);
      expect((await call("/undo")).status).toBe(404);
      actor = { account: lea, via: "session", viaId: "s2" };
      expect((await call("/before")).status).toBe(403);
    });
  });
});
