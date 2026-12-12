import { DatabaseSync } from "node:sqlite";
import { type RecycleBinRepo, memoryRecycleBinRepo } from "./repo.js";
import { RECYCLE_BIN_MIGRATION, sqliteRecycleBinRepo } from "./sqlite.js";
import type { RecycleBinEntry } from "./types.js";

/** A database with just enough of the store for the foreign key, and the bin's table. */
function openTestDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY) STRICT");
  for (const id of ["lea", "sam", "admin"]) db.prepare("INSERT INTO accounts VALUES (?)").run(id);
  db.exec(RECYCLE_BIN_MIGRATION);
  return db;
}

const repos: [string, () => { repo: RecycleBinRepo; db?: DatabaseSync }][] = [
  ["memory", () => ({ repo: memoryRecycleBinRepo() })],
  [
    "sqlite",
    () => {
      const db = openTestDatabase();
      return { repo: sqliteRecycleBinRepo(db), db };
    },
  ],
];

const entry = (over: Partial<RecycleBinEntry> & { id: string }): RecycleBinEntry => ({
  batchId: "b1",
  kind: "note",
  itemId: over.id,
  deletedBy: "lea",
  deletedAt: 1000,
  expiresAt: 2000,
  ...over,
});

describe.each(repos)("%s recycle bin repo", (_name, open) => {
  it("adds, reads, filters, reschedules and removes entries", async () => {
    const { repo } = open();
    await repo.add([entry({ id: "e1" }), entry({ id: "e2" })]);
    await repo.add([
      entry({
        id: "e3",
        batchId: "b2",
        kind: "file",
        deletedBy: "sam",
        deletedAt: 3000,
        expiresAt: 4000,
      }),
    ]);
    expect((await repo.list()).map((e) => e.id)).toEqual(["e3", "e1", "e2"]);
    expect(await repo.get("e3")).toEqual(
      entry({
        id: "e3",
        batchId: "b2",
        kind: "file",
        deletedBy: "sam",
        deletedAt: 3000,
        expiresAt: 4000,
      }),
    );
    expect(await repo.get("nope")).toBeNull();
    expect((await repo.findItem("note", "e2"))?.id).toBe("e2");
    expect(await repo.findItem("file", "e2")).toBeNull();
    expect(await repo.count({ deletedBy: "lea" })).toBe(2);
    expect(await repo.count({ kind: "file" })).toBe(1);
    expect(await repo.count({ batchIds: ["b1", "b2"] })).toBe(3);
    expect(await repo.count({ batchIds: [] })).toBe(0);
    expect(await repo.count({ since: 1000, until: 3000 })).toBe(2);
    expect(await repo.count({ expiredAt: 2000 })).toBe(2);
    await repo.reschedule(5000);
    expect((await repo.get("e1"))?.expiresAt).toBe(6000);
    expect(await repo.remove(["e1", "e3", "gone"])).toBe(2);
    expect((await repo.list()).map((e) => e.id)).toEqual(["e2"]);
  });

  it("keeps an item at most once and adds a batch all or nothing", async () => {
    const { repo } = open();
    await repo.add([entry({ id: "e1" })]);
    await expect(
      repo.add([entry({ id: "e2" }), entry({ id: "e3", itemId: "e1" })]),
    ).rejects.toThrow();
    expect(await repo.count()).toBe(1);
  });

  it("drops the entries of a removed account (sqlite: ON DELETE CASCADE)", async () => {
    const { repo, db } = open();
    if (!db) return;
    await repo.add([
      entry({ id: "e1" }),
      entry({ id: "e2", deletedBy: "sam" }),
      entry({ id: "e3", deletedBy: null }),
    ]);
    db.prepare("DELETE FROM accounts WHERE id = ?").run("lea");
    expect((await repo.list()).map((e) => e.id)).toEqual(["e2", "e3"]);
  });
});

describe("recycle bin table in the store", () => {
  it("is created by the store's migrations", async () => {
    const { sqliteStore } = await import("../store/sqlite.js");
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "recycle-bin-"));
    const file = join(dir, "store.db");
    const store = await sqliteStore({ path: file });
    await store.close();
    const db = new DatabaseSync(file);
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'recycle_bin'")
      .get();
    db.close();
    rmSync(dir, { recursive: true, force: true });
    expect(table).toEqual({ name: "recycle_bin" });
  });
});
