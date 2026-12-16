import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { ApiKey, Store } from "../store/types.js";

const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db") }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

const key = (id: string, accountId: string, createdAt: number): ApiKey => ({
  id,
  accountId,
  name: `Key ${id}`,
  prefix: "bas_key_abcdef…",
  level: "read",
  tool: null,
  extras: [],
  expiresAt: null,
  createdAt,
  lastUsedAt: null,
});

describe.each(stores)("%s store: API keys", (_name, open) => {
  let store: Store;
  let done: () => void;
  beforeEach(async () => {
    ({ store, done } = open());
    for (const id of ["sam", "lea"])
      await store.accounts.create(
        { id, email: `${id}@example.org`, name: id, role: "person", locked: false, locale: null },
        1,
      );
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  it("keeps the extra rights of a key (#349), and none for a key without", async () => {
    await store.apiKeys.create({ ...key("x", "sam", 10), extras: ["passwords"] }, "hash-x", 50);
    await store.apiKeys.create(key("y", "sam", 20), "hash-y", 50);
    expect((await store.apiKeys.get("x"))?.extras).toEqual(["passwords"]);
    expect((await store.apiKeys.findByHash("hash-x"))?.extras).toEqual(["passwords"]);
    expect((await store.apiKeys.list("sam")).map((k) => k.extras)).toEqual([["passwords"], []]);
    expect((await store.apiKeys.update("x", { name: "Renamed" }))?.extras).toEqual(["passwords"]);
  });

  it("adds, finds by hash and lists oldest first", async () => {
    expect(await store.apiKeys.create(key("b", "sam", 20), "hash-b", 50)).toBe(true);
    expect(await store.apiKeys.create(key("a", "sam", 10), "hash-a", 50)).toBe(true);
    expect(await store.apiKeys.create(key("c", "lea", 30), "hash-c", 50)).toBe(true);
    expect((await store.apiKeys.findByHash("hash-b"))?.id).toBe("b");
    expect(await store.apiKeys.findByHash("nope")).toBeNull();
    expect((await store.apiKeys.list("sam")).map((k) => k.id)).toEqual(["a", "b"]);
    expect((await store.apiKeys.list()).map((k) => k.id)).toEqual(["a", "b", "c"]);
    expect(await store.apiKeys.get("a")).toEqual(key("a", "sam", 10));
  });

  it("keeps the limit per account and refuses a hash twice or an unknown account", async () => {
    expect(await store.apiKeys.create(key("a", "sam", 1), "h1", 2)).toBe(true);
    expect(await store.apiKeys.create(key("b", "sam", 2), "h2", 2)).toBe(true);
    expect(await store.apiKeys.create(key("c", "sam", 3), "h3", 2)).toBe(false);
    expect(await store.apiKeys.create(key("d", "lea", 3), "h4", 2)).toBe(true);
    await expect(store.apiKeys.create(key("e", "lea", 4), "h1", 9)).rejects.toThrow();
    await expect(store.apiKeys.create(key("f", "nobody", 4), "h5", 9)).rejects.toThrow();
  });

  it("changes name and end, notes the last use, deletes", async () => {
    await store.apiKeys.create(key("a", "sam", 1), "h1", 50);
    expect(await store.apiKeys.update("a", { name: "Scanner", expiresAt: 99 })).toMatchObject({
      name: "Scanner",
      expiresAt: 99,
    });
    expect((await store.apiKeys.update("a", { expiresAt: null }))?.expiresAt).toBeNull();
    expect(await store.apiKeys.update("x", { name: "y" })).toBeNull();
    await store.apiKeys.touch("a", 77);
    expect((await store.apiKeys.get("a"))?.lastUsedAt).toBe(77);
    expect(await store.apiKeys.delete("a")).toBe(true);
    expect(await store.apiKeys.delete("a")).toBe(false);
  });

  it("ends the keys of an account, also when the account is deleted", async () => {
    await store.apiKeys.create(key("a", "sam", 1), "h1", 50);
    await store.apiKeys.create(key("b", "sam", 2), "h2", 50);
    await store.apiKeys.create(key("c", "lea", 3), "h3", 50);
    expect(await store.apiKeys.deleteByAccount("sam")).toBe(2);
    await store.accounts.delete("lea");
    expect(await store.apiKeys.list()).toEqual([]);
    expect(await store.apiKeys.findByHash("h3")).toBeNull();
  });
});
