import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import type { OAuthServer } from "../oauth/server.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { Rights, type Through, lookUp, rowPath } from "./rights.js";
import { rightsRoutes } from "./routes.js";

/** Rights per connected app and per group of tools, and the matrix (#197). A made-up home only. */
const system: Actor = { account: null, via: "system", viaId: null };
const TOOLS = [
  { name: "docker.containers.list", title: { en: "List containers", de: "Container auflisten" } },
  { name: "docker.containers.logs", title: { en: "Read logs", de: "Logs lesen" } },
  { name: "docker.images.list", title: { en: "List images", de: "Images auflisten" } },
  { name: "omada.clients.list", title: { en: "List clients", de: "Geräte auflisten" } },
].map((t) => ({ ...t, kind: "read" as const }));
const RESTART = {
  name: "docker.containers.restart",
  title: { en: "Restart a container", de: "Container neu starten" },
  kind: "write" as const,
};

describe("rights per connection and group", () => {
  let store: Store;
  let log: AuditLog;
  let rights: Rights;
  let ada: Account;
  let lea: Account;
  let admin: Actor;
  let fresh: Actor;

  const via = (connection: string, scopes = ["mcp:read", "mcp:write"]): Through => ({
    scopes,
    connection,
  });
  const decide = (account: Account, tool: string, through: Through | null) =>
    rights.authorize({ account, tool, through });

  beforeEach(async () => {
    store = memoryStore();
    log = new AuditLog(store, Date.now);
    const accounts = new Accounts(store, log, Date.now);
    rights = new Rights(store, log, Date.now, {
      tools: [...TOOLS, RESTART],
      groups: [{ name: "docker", title: { en: "Docker", de: "Docker" } }],
      connectionDefault: "read",
    });
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    lea = await accounts.create(system, { email: "lea@example.org", name: "Lea Demo" });
    admin = { account: ada, via: "session", viaId: "s1" };
    fresh = { ...admin, fresh: true };
  });

  it("walks a name up its groups", () => {
    expect(rowPath("docker.containers.list")).toEqual([
      "docker.containers.list",
      "docker.containers",
      "docker",
    ]);
    expect(lookUp({ docker: "none", "docker.containers": "read" }, "docker.containers.logs")).toBe(
      "read",
    );
    expect(lookUp({ docker: "none" }, "docker.images.list")).toBe("none");
    expect(lookUp({}, "docker")).toBeUndefined();
  });

  it("lets a group's level hold for every tool below it, unless a deeper row sets its own", async () => {
    await rights.setForRole(admin, "person", "docker", "none");
    expect(await decide(lea, "docker.images.list", null)).toBe("deny");
    await rights.setForRole(admin, "person", "docker.containers.list", "read");
    expect(await decide(lea, "docker.containers.list", null)).toBe("allow");
    expect(await decide(lea, "docker.containers.logs", null)).toBe("deny");
    expect(await decide(lea, "omada.clients.list", null)).toBe("allow");
  });

  it("starts new connections read-only and caps them by their own levels", async () => {
    expect(await decide(lea, "docker.containers.list", via("g1"))).toBe("allow");
    expect(await decide(lea, "docker.containers.restart", via("g1"))).toBe("deny");
    await rights.setMany(fresh, [
      { column: { kind: "connection", id: "g1" }, row: "docker.containers", level: "write" },
    ]);
    // The person's own level (confirm, the default of a write tool) still caps the connection.
    expect(await decide(lea, "docker.containers.restart", via("g1"))).toBe("confirm");
    expect(await decide(lea, "docker.containers.restart", via("g2"))).toBe("deny");
    // And so do the scopes the person agreed to.
    expect(await decide(lea, "docker.containers.restart", via("g1", ["mcp:read"]))).toBe("deny");
    await rights.setMany(admin, [
      { column: { kind: "connection", id: "g1" }, row: "omada", level: "none" },
    ]);
    expect(await decide(lea, "omada.clients.list", via("g1"))).toBe("deny");
  });

  it("never gives a connection more than its person", async () => {
    await rights.setForPerson(admin, lea.id, "docker", "none");
    await rights.setMany(fresh, [
      { column: { kind: "connection", id: "g1" }, row: "docker", level: "write" },
    ]);
    expect(await decide(lea, "docker.containers.list", via("g1"))).toBe("deny");
  });

  it("applies the default column to every connection without its own level", async () => {
    await rights.setMany(admin, [
      { column: { kind: "connection-default" }, row: "omada", level: "none" },
    ]);
    expect(await decide(lea, "omada.clients.list", via("g7"))).toBe("deny");
    await rights.setMany(admin, [
      { column: { kind: "connection", id: "g7" }, row: "omada.clients.list", level: "read" },
    ]);
    expect(await decide(lea, "omada.clients.list", via("g7"))).toBe("allow");
    await rights.endConnection("g7");
    expect(await decide(lea, "omada.clients.list", via("g7"))).toBe("deny");
  });

  it("checks every change first: admins only, known rows, fresh sign-in to let an app write", async () => {
    const lower = {
      column: { kind: "connection", id: "g1" } as const,
      row: "docker",
      level: "none" as const,
    };
    await expect(
      rights.setMany({ account: lea, via: "session", viaId: "s2", fresh: true }, [lower]),
    ).rejects.toThrow(Refused);
    await expect(
      rights.setMany(admin, [lower, { ...lower, row: "nas", level: "read" }]),
    ).rejects.toThrow(/No such tool or group/u);
    await expect(rights.setMany(admin, [lower, { ...lower, level: "confirm" }])).rejects.toThrow(
      NotFresh,
    );
    // Nothing of a refused batch was written.
    expect(await rights.column(admin, { kind: "connection", id: "g1" })).toEqual({});
    await expect(
      rights.setMany(admin, [
        { column: { kind: "person", id: ada.id }, row: "docker", level: "none" },
      ]),
    ).rejects.toThrow(/self/u);
    await rights.setMany(admin, [lower]);
    const [entry] = await log.read(ada, { action: "rights.set" });
    expect(entry).toMatchObject({ target: "docker", details: { connection: "g1", level: "none" } });
  });

  it("builds the matrix as a tree with set and inherited levels per column", async () => {
    await rights.setForRole(admin, "person", "docker.containers", "none");
    await rights.setMany(admin, [
      { column: { kind: "connection-default" }, row: "omada", level: "none" },
      { column: { kind: "connection", id: "g1" }, row: "docker", level: "none" },
    ]);
    const m = await rights.matrix(admin, [
      { kind: "connection-default" },
      { kind: "connection", id: "g1" },
      { kind: "role", id: "person" },
      { kind: "person", id: lea.id },
    ]);
    expect(m.rows.map((r) => `${"  ".repeat(r.depth)}${r.name}`)).toEqual([
      "docker",
      "  docker.containers",
      "    docker.containers.list",
      "    docker.containers.logs",
      "    docker.containers.restart",
      "  docker.images",
      "    docker.images.list",
      "omada",
      "  omada.clients",
      "    omada.clients.list",
    ]);
    const restart = m.rows.find((r) => r.name === "docker.containers.restart")!;
    expect(restart).toMatchObject({
      kind: "tool",
      toolKind: "write",
      default: "confirm",
      parent: "docker.containers",
    });
    expect(m.rows[0]!.title.de).toBe("Docker");
    expect(m.rows.find((r) => r.name === "omada.clients")!.title.en).toBe("clients");

    const g1 = m.cells["connection:g1"]!;
    expect(g1.docker).toEqual({ set: "none", effective: "none" });
    expect(g1["docker.images.list"]).toEqual({ set: null, effective: "none" });
    expect(g1["omada.clients.list"]).toEqual({ set: null, effective: "none" });
    expect(m.cells["connection-default"]!["docker.images.list"]).toEqual({
      set: null,
      effective: "read",
    });
    expect(m.cells["role:person"]!["docker.containers.logs"]).toEqual({
      set: null,
      effective: "none",
    });
    expect(m.cells["role:person"]!.docker).toEqual({ set: null, effective: null });
    expect(m.cells[`person:${lea.id}`]!["docker.images.list"]).toEqual({
      set: null,
      effective: "read",
    });
    expect(m.cells[`person:${lea.id}`]!["docker.containers.list"]!.effective).toBe("none");
    await expect(
      rights.matrix({ account: lea, via: "session", viaId: "s2" }, []),
    ).rejects.toThrow();
  });

  describe("read rules (ADR 0003)", () => {
    const DOCKER = {
      standard: { R: false },
      rules: [
        {
          id: "r1",
          name: "Containers for all",
          when: [{ kind: "tool", value: "docker.containers" }],
          does: { R: "grant" },
        },
        {
          id: "r2",
          name: "Logs only for g1",
          when: [
            { kind: "tool", value: "docker.containers.logs" },
            { kind: "app", value: "g1", not: true },
          ],
          does: { R: "deny" },
          stop: true,
        },
      ],
    };

    it("does not gate a system without a rule set", async () => {
      expect(await rights.readRules("docker")).toBeNull();
      expect(await decide(lea, "docker.images.list", via("g1"))).toBe("allow");
    });

    it("hides what a connection may not read and lets the levels decide the rest", async () => {
      await rights.setReadRules(fresh, "docker", DOCKER, ["g1", "g2"]);
      expect(await decide(lea, "docker.containers.list", via("g2"))).toBe("allow");
      expect(await decide(lea, "docker.containers.logs", via("g2"))).toBe("deny");
      expect(await decide(lea, "docker.containers.logs", via("g1"))).toBe("allow");
      expect(await decide(lea, "docker.images.list", via("g1"))).toBe("deny");
      // R lets the tool be seen; writing still needs its level (read for new connections here).
      expect(await decide(lea, "docker.containers.restart", via("g1"))).toBe("deny");
      // Other systems and the browser are not touched.
      expect(await decide(lea, "omada.clients.list", via("g2"))).toBe("allow");
      expect(await decide(lea, "docker.images.list", null)).toBe("allow");
    });

    it("asks for a fresh sign-in only when a set lets an app read more, and logs every change", async () => {
      await rights.setReadRules(admin, "docker", { standard: { R: false }, rules: [] }, ["g1"]);
      await expect(rights.setReadRules(admin, "docker", DOCKER, ["g1"])).rejects.toBeInstanceOf(
        NotFresh,
      );
      await rights.setReadRules(fresh, "docker", DOCKER, ["g1"]);
      await rights.setReadRules(admin, "docker", { ...DOCKER, rules: [] }, ["g1"]);
      expect(await rights.allReadRules(admin)).toEqual({
        docker: { standard: { R: false }, rules: [] },
        omada: null,
      });
      await expect(rights.setReadRules(admin, "docker", null, ["g1"])).rejects.toBeInstanceOf(
        NotFresh,
      );
      await rights.setReadRules(fresh, "docker", null, ["g1"]);
      expect(await rights.readRules("docker")).toBeNull();
      const entries = (await log.read(ada, { limit: 50 })).filter(
        (e) => e.action === "rights.rules",
      );
      expect(entries).toHaveLength(4);
    });

    it("refuses unknown systems, groups instead of systems, bad sets and non-admins", async () => {
      await expect(rights.setReadRules(fresh, "nas", DOCKER, [])).rejects.toBeInstanceOf(Refused);
      await expect(
        rights.setReadRules(fresh, "docker.containers", DOCKER, []),
      ).rejects.toBeInstanceOf(Refused);
      await expect(
        rights.setReadRules(fresh, "docker", { standard: {}, rules: [] }, []),
      ).rejects.toBeInstanceOf(Refused);
      await expect(
        rights.setReadRules({ account: lea, via: "session", viaId: "s2" }, "docker", null, []),
      ).rejects.toThrow();
    });
  });

  describe("routes", () => {
    const oauth = {
      connections: async () => [
        {
          id: "g1",
          app: "Claude",
          host: "claude.ai",
          accountId: "",
          scopes: ["mcp:read"],
          createdAt: 1,
          lastUsedAt: 2,
        },
      ],
    } as unknown as OAuthServer;
    let actor: Actor | null;
    const handle = (init?: RequestInit, query = "") =>
      rightsRoutes({ rights, oauth, store, authenticate: async () => actor })(
        new Request(`http://custos.example/api/rights${query}`, init),
      );
    const put = (changes: unknown) =>
      handle({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ changes }),
      });

    it("serves the matrix with the connections as columns", async () => {
      actor = admin;
      const res = (await handle())!;
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        columns: { key: string; title: string }[];
        cells: Record<string, unknown>;
        connectionDefault: string;
      };
      expect(body.columns.map((c) => c.key)).toEqual([
        "connection-default",
        "connection:g1",
        "role:person",
        "role:admin",
      ]);
      expect(body.columns[1]!.title).toBe("Claude");
      expect(body.connectionDefault).toBe("read");
      expect(Object.keys(body.cells)).toHaveLength(4);
      const people = (await (await handle(undefined, "?people=1"))!.json()) as {
        columns: unknown[];
      };
      expect(people.columns).toHaveLength(6);
    });

    it("serves the read rules and saves them per system", async () => {
      actor = fresh;
      const rules = { standard: { R: true }, rules: [] };
      const save = (system: string, body: unknown) =>
        rightsRoutes({ rights, oauth, store, authenticate: async () => actor })(
          new Request(`http://custos.example/api/rights/rules/${system}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
      expect((await save("docker", { rules }))!.status).toBe(204);
      const body = (await (await handle())!.json()) as { rules: Record<string, unknown> };
      expect(body.rules).toEqual({ docker: rules, omada: null });
      expect((await save("docker", {}))!.status).toBe(400);
      expect((await save("nas", { rules }))!.status).toBe(404);
      actor = admin;
      const notFresh = (await save("omada", { rules: { standard: { R: false }, rules: [] } }))!;
      expect(notFresh.status).toBe(204);
      expect((await save("omada", { rules: null }))!.status).toBe(403);
    });

    it("changes cells, asks for a fresh sign-in to let an app write, refuses non-admins", async () => {
      actor = admin;
      expect((await put([{ column: "connection:g1", row: "docker", level: "none" }]))!.status).toBe(
        204,
      );
      expect(await decide(lea, "docker.images.list", via("g1"))).toBe("deny");
      const notFresh = (await put([{ column: "connection:g1", row: "docker", level: "write" }]))!;
      expect(notFresh.status).toBe(403);
      expect(((await notFresh.json()) as { code: string }).code).toBe("not-fresh");
      expect((await put([{ column: "nonsense", row: "docker", level: "none" }]))!.status).toBe(400);
      expect((await put([{ column: "connection:g1", row: "nas", level: "none" }]))!.status).toBe(
        404,
      );
      actor = { account: lea, via: "session", viaId: "s2" };
      expect((await handle())!.status).toBe(403);
      actor = null;
      expect((await handle())!.status).toBe(401);
    });
  });
});
