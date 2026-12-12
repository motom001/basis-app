import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { Forbidden } from "../errors.js";
import { AuditLog } from "./audit.js";

const admin: Account = {
  id: "adm",
  email: "ada@example.org",
  name: "Ada Demo",
  role: "admin",
  locked: false,
  locale: null,
  lastSignInAt: null,
  createdAt: 0,
  updatedAt: 0,
};
const person: Account = {
  ...admin,
  id: "per",
  email: "bo@example.org",
  name: "Bo Demo",
  role: "person",
};

const stores: [string, () => { store: Store; path?: string; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      const path = join(dir, "test.db");
      return {
        store: sqliteStore({ path }),
        path,
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

describe.each(stores)("%s store: log", (name, open) => {
  let store: Store;
  let path: string | undefined;
  let done: () => void;
  let now: number;
  let log: AuditLog;
  beforeEach(() => {
    ({ store, path, done } = open());
    now = 1000;
    log = new AuditLog(store, () => now);
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  const entry = (actor: string, action: string) =>
    ({
      actor,
      via: "session",
      viaId: "s1",
      action,
      target: null,
      result: "ok",
      details: { b: 1, a: [2] },
    }) as const;

  it("chains entries and reads them newest first", async () => {
    const first = await log.record(entry("adm", "account.create"));
    now = 2000;
    const second = await log.record(entry("per", "tool.call"));
    expect(first).toMatchObject({ seq: 1, at: 1000, prevHash: "0".repeat(64) });
    expect(second).toMatchObject({ seq: 2, at: 2000, prevHash: first.hash });
    expect((await log.read(admin)).map((e) => e.seq)).toEqual([2, 1]);
    expect(await log.verify()).toBeNull();
  });

  it("lets a person read only their own entries", async () => {
    await log.record(entry("adm", "account.create"));
    await log.record(entry("per", "tool.call"));
    expect((await log.read(person)).map((e) => e.actor)).toEqual(["per"]);
    expect((await log.read(person, { actor: "adm" })).map((e) => e.actor)).toEqual(["per"]);
  });

  it("filters by action prefix, target and page", async () => {
    await log.record(entry("adm", "signin.password"));
    await log.record({ ...entry("adm", "account.lock"), target: "per" });
    await log.record(entry("adm", "signin.totp"));
    expect((await log.read(admin, { action: "signin." })).map((e) => e.seq)).toEqual([3, 1]);
    expect((await log.read(admin, { target: "per" })).map((e) => e.seq)).toEqual([2]);
    expect((await log.read(admin, { before: 3, limit: 1 })).map((e) => e.seq)).toEqual([2]);
  });

  it("trims old entries for admins only, keeps the newest and logs the trimming", async () => {
    await log.record(entry("adm", "a"));
    now = 5000;
    await log.record(entry("adm", "b"));
    await expect(log.trim(person, 4000, "session", null)).rejects.toThrow(Forbidden);
    expect(await log.trim(admin, 4000, "session", null)).toBe(1);
    expect((await log.read(admin)).map((e) => e.action)).toEqual(["log.trim", "b"]);
    expect(await log.verify()).toBeNull();
  });

  if (name === "sqlite") {
    it("finds an entry changed in the file", async () => {
      await log.record(entry("adm", "a"));
      await log.record(entry("adm", "b"));
      await log.record(entry("adm", "c"));
      const db = new DatabaseSync(path!);
      db.prepare("UPDATE log SET result = 'refused' WHERE seq = 2").run();
      db.close();
      expect(await log.verify()).toBe(2);
    });
  }
});
