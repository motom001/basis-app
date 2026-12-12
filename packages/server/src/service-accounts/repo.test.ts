import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import { type ServiceAccountRepo, type Store, StoreConflict } from "../store/types.js";
import { memoryServiceAccountRepo } from "./memory.js";
import { SERVICE_ACCOUNTS_MIGRATION, sqliteServiceAccountRepo } from "./sqlite.js";

const repos: [string, () => ServiceAccountRepo][] = [
  ["memory", () => memoryServiceAccountRepo()],
  [
    "sqlite",
    () => {
      const db = new DatabaseSync(":memory:");
      db.exec(SERVICE_ACCOUNTS_MIGRATION);
      return sqliteServiceAccountRepo(db);
    },
  ],
];

describe.each(repos)("%s service account repo", (_name, open) => {
  it("creates, lists, updates, touches and deletes", async () => {
    const repo = open();
    const notes = await repo.create(
      {
        id: "package:org.example.notes",
        owner: "package",
        ownerId: "org.example.notes",
        name: "Notes",
        rights: ["notes.read"],
      },
      1000,
    );
    expect(notes).toEqual({
      id: "package:org.example.notes",
      owner: "package",
      ownerId: "org.example.notes",
      name: "Notes",
      rights: ["notes.read"],
      paused: false,
      pausedAt: null,
      pausedBy: null,
      createdAt: 1000,
      updatedAt: 1000,
      lastActiveAt: null,
    });
    await repo.create(
      { id: "program:cli", owner: "program", ownerId: "cli", name: "Alpha CLI", rights: [] },
      1000,
    );
    await repo.create(
      { id: "package:b", owner: "package", ownerId: "b", name: "Backup", rights: [] },
      1000,
    );
    await expect(
      repo.create(
        { id: "package:b", owner: "package", ownerId: "b", name: "Again", rights: [] },
        1000,
      ),
    ).rejects.toBeInstanceOf(StoreConflict);
    expect((await repo.list()).map((a) => a.id)).toEqual([
      "package:b",
      "package:org.example.notes",
      "program:cli",
    ]);

    const paused = await repo.update(
      notes.id,
      { paused: true, pausedAt: 2000, pausedBy: "adm", rights: ["notes.read", "notes.write"] },
      2000,
    );
    expect(paused).toMatchObject({
      paused: true,
      pausedAt: 2000,
      pausedBy: "adm",
      rights: ["notes.read", "notes.write"],
      updatedAt: 2000,
      name: "Notes",
    });
    expect(await repo.update("package:none", { name: "X" }, 2000)).toBeNull();
    await repo.touch(notes.id, 3000);
    expect((await repo.get(notes.id))!.lastActiveAt).toBe(3000);
    expect(await repo.delete(notes.id)).toBe(true);
    expect(await repo.delete(notes.id)).toBe(false);
    expect(await repo.get(notes.id)).toBeNull();
  });
});

const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      const store = sqliteStore({ path: join(dir, "test.db") });
      return {
        store,
        done: () => {
          void store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

describe.each(stores)("%s store", (_name, open) => {
  it("keeps service accounts and filters the log by via and viaId", async () => {
    const { store, done } = open();
    try {
      expect(store.serviceAccounts).toBeDefined();
      const log = new AuditLog(store, () => 1000);
      const base = { action: "x.do", target: null, result: "ok" as const, details: {} };
      await log.record({ ...base, actor: "adm", via: "session", viaId: "s1" });
      await log.record({ ...base, actor: "package:a", via: "service", viaId: "a" });
      await log.record({ ...base, actor: "package:b", via: "service", viaId: "b" });
      expect((await store.log.query({ via: "service" })).map((e) => e.actor)).toEqual([
        "package:b",
        "package:a",
      ]);
      expect((await store.log.query({ via: "service", viaId: "a" })).map((e) => e.actor)).toEqual([
        "package:a",
      ]);
    } finally {
      done();
    }
  });
});
