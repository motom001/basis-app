import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryStore } from "./memory.js";
import { sqliteStore } from "./sqlite.js";
import { type Store, StoreConflict, type StoredPasskey } from "./types.js";

/** Passkeys (#44) behave the same in every store. Made-up people only. */
const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-passkeys-"));
      const store = sqliteStore({ path: join(dir, "test.db") });
      return { store, done: () => rmSync(dir, { recursive: true, force: true }) };
    },
  ],
];

describe.each(stores)("%s store: passkeys", (_name, open) => {
  let store: Store;
  let done: () => void;
  beforeEach(async () => {
    ({ store, done } = open());
    await store.accounts.create(
      {
        id: "a1",
        email: "ada@example.org",
        name: "Ada",
        role: "admin",
        locked: false,
        locale: null,
      },
      1,
    );
    await store.accounts.create(
      {
        id: "b2",
        email: "bo@example.org",
        name: "Bo",
        role: "person",
        locked: false,
        locale: null,
      },
      1,
    );
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  const key = (id: string, accountId: string, createdAt = 10): StoredPasskey => ({
    id,
    accountId,
    credentialId: `cred-${id}`,
    publicKey: "pk",
    counter: 0,
    name: `Key ${id}`,
    rpId: "app.example.org",
    transports: ["internal"],
    multiDevice: true,
    createdAt,
    lastUsedAt: null,
  });

  it("adds, lists oldest first and finds by credential id", async () => {
    expect(await store.passkeys.add(key("k2", "a1", 20), 20)).toBe(true);
    expect(await store.passkeys.add(key("k1", "a1", 10), 20)).toBe(true);
    expect((await store.passkeys.listByAccount("a1")).map((p) => p.id)).toEqual(["k1", "k2"]);
    expect(await store.passkeys.findByCredential("cred-k2")).toEqual(key("k2", "a1", 20));
    expect(await store.passkeys.findByCredential("cred-none")).toBeNull();
  });

  it("refuses a known credential id and more than the limit", async () => {
    await store.passkeys.add(key("k1", "a1"), 2);
    await expect(
      store.passkeys.add({ ...key("k9", "b2"), credentialId: "cred-k1" }, 2),
    ).rejects.toThrow(StoreConflict);
    expect(await store.passkeys.add(key("k2", "a1"), 2)).toBe(true);
    expect(await store.passkeys.add(key("k3", "a1"), 2)).toBe(false);
    expect(await store.passkeys.listByAccount("a1")).toHaveLength(2);
  });

  it("moves the counter only from the expected value", async () => {
    await store.passkeys.add(key("k1", "a1"), 20);
    expect(await store.passkeys.use("k1", 0, 5, 99)).toBe(true);
    expect(await store.passkeys.use("k1", 0, 6, 100)).toBe(false);
    const p = (await store.passkeys.listByAccount("a1"))[0]!;
    expect([p.counter, p.lastUsedAt]).toEqual([5, 99]);
  });

  it("renames and removes only within the account; removes all; goes with the account", async () => {
    await store.passkeys.add(key("k1", "a1"), 20);
    await store.passkeys.add(key("k2", "a1"), 20);
    await store.passkeys.add(key("k3", "b2"), 20);
    expect(await store.passkeys.rename("b2", "k1", "Phone")).toBe(false);
    expect(await store.passkeys.rename("a1", "k1", "Phone")).toBe(true);
    expect((await store.passkeys.listByAccount("a1"))[0]!.name).toBe("Phone");
    expect(await store.passkeys.remove("b2", "k1")).toBe(false);
    expect(await store.passkeys.remove("a1", "k1")).toBe(true);
    expect(await store.passkeys.removeAll("a1")).toBe(1);
    await store.accounts.delete("b2");
    expect(await store.passkeys.findByCredential("cred-k3")).toBeNull();
  });
});
