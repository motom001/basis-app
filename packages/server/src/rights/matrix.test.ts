import { Accounts, type Actor } from "../accounts/accounts.js";
import { NotFresh, Refused } from "../errors.js";
import { AuditLog } from "../log/audit.js";
import type { ApiKeys } from "../api-keys/api-keys.js";
import type { OAuthServer } from "../oauth/server.js";
import { memoryStore } from "../store/memory.js";
import type { Account, Store } from "../store/types.js";
import { type Level, MATRIX_RULE_NAMES, Rights, type Through, lookUp, rowPath } from "./rights.js";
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

  it("caps an API key by its own column, else only by its level (#321)", async () => {
    const key: Through = { scopes: [], cap: "write", app: "key:k1" };
    expect(await decide(lea, "docker.containers.restart", key)).toBe("confirm");
    await rights.setMany(fresh, [
      { column: { kind: "key", id: "k1" }, row: "docker", level: "read" },
    ]);
    expect(await decide(lea, "docker.containers.list", key)).toBe("allow");
    expect(await decide(lea, "docker.containers.restart", key)).toBe("deny");
    expect(await decide(lea, "docker.containers.restart", { ...key, app: "key:k2" })).toBe(
      "confirm",
    );
    // Letting a key write needs a fresh sign-in, like a connection.
    await expect(
      rights.setMany(admin, [{ column: { kind: "key", id: "k1" }, row: "docker", level: "write" }]),
    ).rejects.toBeInstanceOf(NotFresh);
    const matrix = await rights.matrix(admin, [
      { kind: "key", id: "k1" },
      { kind: "key", id: "k2", cap: "read", tools: ["docker.containers.list"] },
    ]);
    expect(matrix.cells["key:k1"]!["docker.containers.restart"]).toEqual({
      set: null,
      effective: "read",
    });
    expect(matrix.cells["key:k2"]!["docker.containers.list"]!.effective).toBe("read");
    expect(matrix.cells["key:k2"]!["docker.images"]!.effective).toBe("none");
    expect(matrix.cells["key:k2"]!["docker.images.list"]!.effective).toBe("none");
    expect(matrix.cells["key:k2"]!.docker!.effective).toBe("read");
    await rights.endKey("k1");
    expect(await decide(lea, "docker.containers.restart", key)).toBe("confirm");
  });

  it("keeps a tool locked for AI assistants until its own row allows it (#344)", async () => {
    const SCAN = {
      name: "omada.network.scan",
      title: { en: "Scan the network", de: "Netzwerk durchsuchen" },
      kind: "read" as const,
      assistant: "none" as const,
    };
    rights.register(SCAN);
    // People in the browser keep using it; an AI assistant inherits "none" whatever groups say.
    expect(await decide(lea, SCAN.name, null)).toBe("allow");
    expect(await decide(lea, SCAN.name, via("g1"))).toBe("deny");
    await rights.setMany(fresh, [
      { column: { kind: "connection", id: "g1" }, row: "omada", level: "write" },
      { column: { kind: "connection-default" }, row: "omada", level: "write" },
    ]);
    expect(await decide(lea, SCAN.name, via("g1"))).toBe("deny");
    expect(await decide(lea, "omada.clients.list", via("g1"))).toBe("allow");
    // API keys are no AI assistants.
    expect(await decide(lea, SCAN.name, { scopes: [], cap: "read", app: "key:k1" })).toBe("allow");
    let matrix = await rights.matrix(admin, [
      { kind: "connection", id: "g1" },
      { kind: "connection-default" },
      { kind: "role", id: "person" },
    ]);
    expect(matrix.rows.find((r) => r.name === SCAN.name)!.assistant).toBe("none");
    expect(matrix.cells["connection:g1"]![SCAN.name]!.effective).toBe("none");
    expect(matrix.cells["connection-default"]![SCAN.name]!.effective).toBe("none");
    expect(matrix.cells["role:person"]![SCAN.name]!.effective).toBe("read");
    // Lifted per AI assistant: the tool's own row in its column.
    await rights.setMany(fresh, [
      { column: { kind: "connection", id: "g1" }, row: SCAN.name, level: "read" },
    ]);
    expect(await decide(lea, SCAN.name, via("g1"))).toBe("allow");
    expect(await decide(lea, SCAN.name, via("g2"))).toBe("deny");
    // Or for every new one: the tool's own row in the column of new AI assistants.
    await rights.setMany(fresh, [
      { column: { kind: "connection-default" }, row: SCAN.name, level: "read" },
    ]);
    expect(await decide(lea, SCAN.name, via("g2"))).toBe("allow");
    matrix = await rights.matrix(admin, [{ kind: "connection", id: "g2" }]);
    expect(matrix.cells["connection:g2"]![SCAN.name]!.effective).toBe("read");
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
    await rights.setMany(fresh, [
      { column: { kind: "connection-default" }, row: "omada", level: "none" },
    ]);
    expect(await decide(lea, "omada.clients.list", via("g7"))).toBe("deny");
    await rights.setMany(fresh, [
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

    it("gates API keys by their app key:<id> too (#321)", async () => {
      await rights.setReadRules(
        fresh,
        "docker",
        {
          standard: { R: true },
          rules: [
            {
              id: "k",
              name: "Not the scanner",
              when: [{ kind: "app", value: "key:k1" }],
              does: { R: "deny" },
            },
          ],
        },
        [],
      );
      const key = (id: string): Through => ({ scopes: [], cap: "read", app: `key:${id}` });
      expect(await decide(lea, "docker.images.list", key("k1"))).toBe("deny");
      expect(await decide(lea, "docker.images.list", key("k2"))).toBe("allow");
      expect(await decide(lea, "omada.clients.list", key("k1"))).toBe("allow");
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

    describe("moving None of the matrix into read rules", () => {
      const ALL = [...TOOLS.map((t) => t.name), RESTART.name];
      const APPS = ["g1", "g2", "g3"];
      const decisions = async () => {
        const out: Record<string, string> = {};
        for (const app of APPS)
          for (const tool of ALL) out[`${app} ${tool}`] = await decide(lea, tool, via(app));
        return out;
      };
      const set = (column: string, row: string, level: Level) =>
        rights.setMany(fresh, [
          {
            column:
              column === "default"
                ? { kind: "connection-default" }
                : { kind: "connection", id: column },
            row,
            level,
          },
        ]);

      it("keeps what every app may do, shows it as rules and takes None out of the matrix", async () => {
        await set("default", "docker.containers.logs", "none");
        await set("default", "omada", "none");
        await set("g1", "docker", "none");
        await set("g1", "docker.images", "read");
        await set("g2", "docker.containers", "confirm");
        await set("g2", "omada.clients", "read");
        await set("g3", "docker.images", "write");
        const before = await decisions();

        expect(await rights.moveNoneToReadRules(["g1", "g2", "g3"], MATRIX_RULE_NAMES.de)).toEqual([
          "docker",
          "omada",
        ]);
        expect(await decisions()).toEqual(before);

        const docker = (await rights.readRules("docker"))!;
        expect(docker.standard).toEqual({ R: true });
        expect(
          docker.rules.map((r) => [r.when.map((c) => c.value).join(" "), r.does.R ?? "="]),
        ).toEqual([
          ["g1 docker.images", "="],
          ["g1 docker", "deny"],
          ["g2 docker.containers", "="],
          ["docker.containers.logs", "deny"],
        ]);
        expect(docker.rules.every((r) => r.stop)).toBe(true);
        expect(docker.rules[1]!.name).toBe("Aus den Berechtigungen: Keins");
        // g3's own level for images stands in front of no None: not needed as a rule.
        expect((await rights.readRules("omada"))!.rules).toHaveLength(2);

        const matrix = await rights.matrix(admin, [
          { kind: "connection", id: "g1" },
          { kind: "connection-default" },
        ]);
        expect(matrix.cells["connection:g1"]!["docker"]!.set).toBeNull();
        expect(matrix.cells["connection:g1"]!["docker.images"]!.set).toBe("read");
        expect(matrix.cells["connection-default"]!["omada"]!.set).toBeNull();
        expect(
          (await log.read(ada, { limit: 50 })).filter(
            (e) => e.action === "rights.rules" && e.details?.from === "matrix",
          ),
        ).toHaveLength(2);
      });

      it("adds to rules that are there, at the end, and runs only once", async () => {
        await rights.setReadRules(fresh, "docker", DOCKER, ["g1", "g2"]);
        await set("g2", "docker.containers.list", "none");
        const before = await decisions();
        await rights.moveNoneToReadRules(["g1", "g2"]);
        expect(await decisions()).toEqual(before);
        const rules = (await rights.readRules("docker"))!.rules;
        expect(rules.map((r) => r.id)).toEqual(["r1", "r2", "matrix-1"]);
        expect(rules[2]!.name).toBe(MATRIX_RULE_NAMES.en.none);
        await expect(decide(lea, "docker.containers.list", via("g2"))).resolves.toBe("deny");

        await set("g1", "docker", "none");
        expect(await rights.moveNoneToReadRules(["g1", "g2"])).toEqual([]);
        expect((await rights.readRules("docker"))!.rules).toHaveLength(3);
      });

      it("keeps every decision for many made-up matrices", async () => {
        const rows = [
          "docker",
          "docker.containers",
          "docker.containers.logs",
          "docker.images",
          "omada",
        ];
        const levels: Level[] = ["none", "read", "confirm", "write"];
        let seed = 7;
        const pick = <T>(list: readonly T[]) => {
          seed = (seed * 48271) % 2147483647;
          return list[seed % list.length]!;
        };
        for (let round = 0; round < 40; round++) {
          await store.settings.set("rights.from-matrix", null);
          for (const column of ["default", ...APPS]) {
            await store.settings.set(
              column === "default" ? "rights.connection-default" : `rights.connection.${column}`,
              {},
            );
            for (let i = 0; i < 3; i++) await set(column, pick(rows), pick(levels));
          }
          await store.settings.set("rights.rules.docker", null);
          await store.settings.set("rights.rules.omada", null);
          const before = await decisions();
          await rights.moveNoneToReadRules(APPS);
          expect(await decisions()).toEqual(before);
        }
      });

      it("lets only rules hide tools from apps with hideByRules", async () => {
        const ruled = new Rights(store, log, Date.now, {
          tools: [...TOOLS, RESTART],
          connectionDefault: "read",
          hideByRules: true,
        });
        for (const column of [
          { kind: "connection", id: "g1" },
          { kind: "connection-default" },
        ] as const)
          await expect(
            ruled.setMany(fresh, [{ column, row: "docker", level: "none" }]),
          ).rejects.toBeInstanceOf(Refused);
        await ruled.setMany(fresh, [
          { column: { kind: "connection", id: "g1" }, row: "docker", level: "read" },
        ]);
        await ruled.setMany(admin, [
          { column: { kind: "role", id: "person" }, row: "docker", level: "none" },
        ]);
      });

      it("changes nothing without None", async () => {
        await set("g1", "docker", "confirm");
        expect(await rights.moveNoneToReadRules(["g1"])).toEqual([]);
        expect(await rights.readRules("docker")).toBeNull();
      });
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

    it("lists API keys as apps of the read rules and as columns, without role columns (#321)", async () => {
      actor = admin;
      const apiKeys = {
        list: async () => [
          {
            id: "k1",
            name: "Scanner",
            accountId: ada.id,
            level: "tool",
            tool: "docker.containers.list",
            expiresAt: null,
            createdAt: 1,
            lastUsedAt: null,
          },
        ],
        throughOf: () => ({ scopes: [], cap: "read", tools: ["docker.containers.list"] }),
      } as unknown as ApiKeys;
      const res = (await rightsRoutes({
        rights,
        oauth,
        store,
        apiKeys,
        authenticate: async () => actor,
      })(new Request("http://custos.example/api/rights")))!;
      const body = (await res.json()) as {
        columns: { key: string; cap?: string; keyLevel?: string; title: string }[];
        cells: Record<string, Record<string, { effective: string | null }>>;
        keys: unknown;
      };
      expect(body.columns.map((c) => c.key)).toEqual([
        "connection-default",
        "connection:g1",
        "key:k1",
      ]);
      expect(body.columns[2]).toMatchObject({ title: "Scanner", keyLevel: "tool", cap: "read" });
      expect(body.cells["key:k1"]!["docker.images.list"]!.effective).toBe("none");
      expect(body.cells["key:k1"]!["docker.containers.list"]!.effective).toBe("read");
      expect(body.keys).toEqual([
        { id: "key:k1", title: "Scanner", account: { id: ada.id, name: "Ada Demo" } },
      ]);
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
      expect(body.columns.map((c) => c.key)).toEqual(["connection-default", "connection:g1"]);
      expect(body.columns[1]!.title).toBe("Claude");
      expect(body.connectionDefault).toBe("read");
      expect(Object.keys(body.cells)).toHaveLength(2);
      const people = (await (await handle(undefined, "?people=1"))!.json()) as {
        columns: unknown[];
      };
      expect(people.columns).toHaveLength(4);
      const withRoles = (await (await rightsRoutes({
        rights,
        oauth,
        store,
        roles: ["person", "admin"],
        authenticate: async () => actor,
      })(new Request("http://custos.example/api/rights")))!.json()) as {
        columns: { key: string }[];
      };
      expect(withRoles.columns.map((c) => c.key)).toContain("role:admin");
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
