import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryStore } from "./memory.js";
import { sqliteStore } from "./sqlite.js";
import { type Store, StoreConflict } from "./types.js";

/** Every store runs the same tests (ADR 0001, decision 2). Made-up people only. */
const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore(), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      const store = sqliteStore({ path: join(dir, "test.db") });
      return { store, done: () => rmSync(dir, { recursive: true, force: true }) };
    },
  ],
];

describe.each(stores)("%s store: accounts", (_name, open) => {
  let store: Store;
  let done: () => void;
  beforeEach(() => ({ store, done } = open()));
  afterEach(async () => {
    await store.close();
    done();
  });

  const ada = {
    id: "a1",
    email: " Ada@Example.org ",
    name: "Ada Demo",
    role: "admin",
    locked: false,
    locale: "de",
  };
  const bo = {
    id: "b2",
    email: "bo@example.org",
    name: "Bo Demo",
    role: "person",
    locked: false,
    locale: null,
  };

  it("creates, reads and finds an account by e-mail in any case", async () => {
    const created = await store.accounts.create(ada, 1000);
    expect(created).toEqual({
      ...ada,
      email: "ada@example.org",
      lastSignInAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    });
    expect(await store.accounts.get("a1")).toEqual(created);
    expect(await store.accounts.findByEmail("ADA@example.org")).toEqual(created);
    expect(await store.accounts.get("nobody")).toBeNull();
  });

  it("refuses a second account with the same e-mail address", async () => {
    await store.accounts.create(ada, 1000);
    await expect(store.accounts.create({ ...bo, email: "ada@example.org" }, 1000)).rejects.toThrow(
      StoreConflict,
    );
  });

  it("lists accounts by name", async () => {
    await store.accounts.create(bo, 1000);
    await store.accounts.create(ada, 1000);
    expect((await store.accounts.list()).map((a) => a.id)).toEqual(["a1", "b2"]);
  });

  it("updates only the given fields and keeps e-mail addresses unique", async () => {
    await store.accounts.create(ada, 1000);
    await store.accounts.create(bo, 1000);
    const changed = await store.accounts.update("b2", { locked: true }, 2000);
    expect(changed).toMatchObject({
      locked: true,
      name: "Bo Demo",
      createdAt: 1000,
      updatedAt: 2000,
    });
    expect(await store.accounts.get("b2")).toEqual(changed);
    await expect(store.accounts.update("b2", { email: "ADA@example.org" }, 3000)).rejects.toThrow(
      StoreConflict,
    );
    expect(await store.accounts.update("nobody", { locked: true }, 3000)).toBeNull();
  });

  it("deletes an account", async () => {
    await store.accounts.create(ada, 1000);
    expect(await store.accounts.delete("a1")).toBe(true);
    expect(await store.accounts.delete("a1")).toBe(false);
    expect(await store.accounts.get("a1")).toBeNull();
  });
});

describe("sqlite store: file", () => {
  it("keeps accounts across a reopen and does not migrate twice", async () => {
    const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
    try {
      const path = join(dir, "test.db");
      const first = sqliteStore({ path });
      await first.accounts.create(
        {
          id: "c3",
          email: "cy@example.org",
          name: "Cy Demo",
          role: "person",
          locked: false,
          locale: null,
        },
        1,
      );
      await first.close();
      const second = sqliteStore({ path });
      expect(await second.accounts.get("c3")).toMatchObject({ email: "cy@example.org" });
      await second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.each(stores)("%s store: settings", (_name, open) => {
  let store: Store;
  let done: () => void;
  beforeEach(() => ({ store, done } = open()));
  afterEach(async () => {
    await store.close();
    done();
  });

  it("keeps a value and removes it with undefined or null", async () => {
    await store.settings.set("demo.key", { on: true });
    expect(await store.settings.get("demo.key")).toEqual({ on: true });
    await store.settings.set("demo.key", undefined);
    expect(await store.settings.get("demo.key")).toBeNull();
    await store.settings.set("demo.key", 3);
    await store.settings.set("demo.key", null);
    expect(await store.settings.get("demo.key")).toBeNull();
    // Removing what is not there is no error.
    await store.settings.set("demo.missing", undefined);
  });
});
