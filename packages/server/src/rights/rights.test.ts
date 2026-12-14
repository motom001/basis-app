import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { CONFIRM_MS, Confirmations, LOGGED_TEXT_MAX } from "./confirm.js";
import { type Decision, type Level, Rights, type Through } from "./rights.js";

const system: Actor = { account: null, via: "system", viaId: null };
const session = (account: Account): Actor => ({ account, via: "session", viaId: "s1" });
const connection = (account: Account, id = "g1"): Actor => ({
  account,
  via: "connection",
  viaId: id,
});
const READ: Through = { scopes: ["mcp:read"] };
const WRITE: Through = { scopes: ["mcp:read", "mcp:write"] };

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

describe.each(stores)("%s store: rights and confirmation", (_name, open) => {
  let now: number;
  let store: Store;
  let done: () => void;
  let rights: Rights;
  let confirm: Confirmations;
  let accounts: Accounts;
  let ada: Account;
  let bo: Account;

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 1, 9);
    const clock = () => now;
    ({ store, done } = open(clock));
    const log = new AuditLog(store, clock);
    accounts = new Accounts(store, log, clock);
    rights = new Rights(store, log, clock, {
      tools: [
        {
          name: "pantry.list",
          title: { en: "List the pantry", de: "Vorrat zeigen" },
          kind: "read",
        },
        {
          name: "pantry.add",
          title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
          kind: "write",
        },
        {
          name: "pantry.clear",
          title: { en: "Empty the pantry", de: "Vorrat leeren" },
          kind: "write",
          level: "none",
        },
      ],
    });
    confirm = new Confirmations(store, log, clock, rights);
    ada = await accounts.create(system, {
      email: "ada@example.org",
      name: "Ada Demo",
      role: "admin",
    });
    bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  const ask = (account: Account, tool: string, through: Through | null) =>
    rights.authorize({ account, tool, through });

  it("uses the tools' defaults", async () => {
    expect(await ask(bo, "pantry.list", null)).toBe("allow");
    expect(await ask(bo, "pantry.add", null)).toBe("confirm");
    expect(await ask(bo, "pantry.clear", null)).toBe("deny");
    await expect(ask(bo, "unknown", null)).rejects.toThrow();
  });

  // Every combination of role level, person override and connection scope for the write tool.
  const cases: [Level | null, Level | null, Through | null, Decision][] = [];
  const levels: (Level | null)[] = [null, "none", "read", "confirm", "write"];
  const effective = (role: Level | null, person: Level | null): Level =>
    person ?? role ?? "confirm";
  const rank = (l: Level) => ["none", "read", "confirm", "write"].indexOf(l);
  for (const role of levels) {
    for (const person of levels) {
      for (const through of [null, READ, WRITE, { scopes: [] }]) {
        let level = effective(role, person);
        const cap: Level =
          through === null
            ? "write"
            : through.scopes.includes("mcp:write")
              ? "write"
              : through.scopes.includes("mcp:read")
                ? "read"
                : "none";
        if (rank(cap) < rank(level)) level = cap;
        cases.push([
          role,
          person,
          through,
          level === "write" ? "allow" : level === "confirm" ? "confirm" : "deny",
        ]);
      }
    }
  }
  it.each(cases)("role %s, person %s, connection %j: %s", async (role, person, through, want) => {
    await rights.setForRole(session(ada), "person", "pantry.add", role);
    await rights.setForPerson(session(ada), bo.id, "pantry.add", person);
    expect(await ask(bo, "pantry.add", through)).toBe(want);
  });

  it("gives admins no admin rights through a connection", async () => {
    await rights.setForRole(session(ada), "admin", "pantry.clear", "write");
    expect(await ask(ada, "pantry.clear", null)).toBe("allow");
    expect(await ask(ada, "pantry.clear", WRITE)).toBe("deny");
  });

  it("lets only admins set rights, never for themselves, and logs it", async () => {
    await expect(rights.setForRole(session(bo), "person", "pantry.add", "write")).rejects.toThrow();
    await expect(
      rights.setForRole(connection(ada), "person", "pantry.add", "write"),
    ).rejects.toThrow();
    await expect(
      rights.setForPerson(session(ada), ada.id, "pantry.add", "write"),
    ).rejects.toThrow();
    await rights.setForPerson(session(ada), bo.id, "pantry.add", "write");
    expect((await store.log.query({ action: "rights.set" })).length).toBe(1);
  });

  it("denies everything to a locked account", async () => {
    await accounts.lock(session(ada), bo.id);
    const locked = (await store.accounts.get(bo.id))!;
    expect(await ask(locked, "pantry.list", null)).toBe("deny");
  });

  describe("confirmation", () => {
    let runs: number;
    const call = (actor: Actor, args: unknown, token?: string, through: Through | null = WRITE) =>
      confirm.run({
        actor,
        tool: "pantry.add",
        through,
        args,
        ...(token !== undefined && { token }),
        preview: async () => ({ adds: args }),
        run: async () => {
          runs += 1;
          return "added";
        },
      });
    beforeEach(() => {
      runs = 0;
    });

    it("previews first, runs once with the token, and logs both steps", async () => {
      const first = await call(connection(bo), { item: "rice", amount: 2 });
      expect(first.status).toBe("preview");
      expect(runs).toBe(0);
      const token = first.status === "preview" ? first.token : "";
      const second = await call(connection(bo), { amount: 2, item: "rice" }, token);
      expect(second).toEqual({ status: "done", result: "added" });
      expect(runs).toBe(1);
      const again = await call(connection(bo), { item: "rice", amount: 2 }, token);
      expect(again).toEqual({ status: "denied", reason: "token" });
      const results = (await store.log.query({ action: "tool.call" })).map((e) => e.result);
      expect(results).toEqual(["refused", "confirmed", "previewed"]);
    });

    it("keeps preview and result in the log when asked, cut to a length (#293)", async () => {
      const logged = (args: unknown, token?: string) =>
        confirm.run({
          actor: connection(bo),
          tool: "pantry.add",
          through: WRITE,
          args,
          ...(token !== undefined && { token }),
          preview: async () => "x".repeat(LOGGED_TEXT_MAX + 10),
          run: async () => "added rice",
          logged: { preview: (p) => p, result: (r) => r },
        });
      const first = await logged({ item: "rice" });
      await logged({ item: "rice" }, first.status === "preview" ? first.token : "");
      const [confirmed, previewed] = await store.log.query({ action: "tool.call" });
      const shown = `${"x".repeat(LOGGED_TEXT_MAX)}…`;
      expect(previewed!.details).toEqual({ preview: shown });
      expect(confirmed!.details).toEqual({ preview: shown, result: "added rice", ms: 0 });
    });

    it("refuses other arguments, another connection, another person and an old token", async () => {
      const token = async () => {
        const r = await call(connection(bo), { item: "rice" });
        return r.status === "preview" ? r.token : "";
      };
      expect((await call(connection(bo), { item: "salt" }, await token())).status).toBe("denied");
      expect((await call(connection(bo, "g2"), { item: "rice" }, await token())).status).toBe(
        "denied",
      );
      await rights.setForPerson(session(ada), bo.id, "pantry.add", "confirm");
      const t = await token();
      now += CONFIRM_MS + 1;
      expect((await call(connection(bo), { item: "rice" }, t)).status).toBe("denied");
      expect(runs).toBe(0);
    });

    it("runs at once with write, and never without the right", async () => {
      await rights.setForPerson(session(ada), bo.id, "pantry.add", "write");
      expect((await call(connection(bo), { item: "rice" })).status).toBe("done");
      expect((await call(connection(bo), { item: "rice" }, undefined, READ)).status).toBe("denied");
      expect(runs).toBe(1);
    });
  });
});
