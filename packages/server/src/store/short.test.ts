import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryStore } from "./memory.js";
import { sqliteStore } from "./sqlite.js";
import type { Store } from "./types.js";

let now = 0;
const clock = () => now;
const stores: [string, () => { store: Store; done: () => void }][] = [
  ["memory", () => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "basis-server-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

describe.each(stores)("%s store: short-lived state", (_name, open) => {
  let store: Store;
  let done: () => void;
  beforeEach(() => {
    now = 1000;
    ({ store, done } = open());
  });
  afterEach(async () => {
    await store.close();
    done();
  });

  it("counts in a fixed window", async () => {
    expect(await store.short.count("c", "k", 100)).toEqual({ count: 1, until: 1100 });
    now = 1050;
    expect(await store.short.count("c", "k", 100)).toEqual({ count: 2, until: 1100 });
    now = 1100;
    expect(await store.short.count("c", "k", 100)).toEqual({ count: 1, until: 1200 });
  });

  it("counts in a sliding window", async () => {
    await store.short.count("c", "k", 100, { sliding: true });
    now = 1090;
    expect(await store.short.count("c", "k", 100, { sliding: true })).toEqual({
      count: 2,
      until: 1190,
    });
    now = 1180;
    expect((await store.short.count("c", "k", 100, { sliding: true })).count).toBe(3);
  });

  it("adds to a valid entry, never below zero", async () => {
    expect(await store.short.add("c", "k", -1)).toBeNull();
    await store.short.count("c", "k", 100);
    expect(await store.short.add("c", "k", -5)).toBe(0);
  });

  it("claims once until the claim expires, and takes once", async () => {
    expect(await store.short.claim("once", "a", 100, { by: "x" })).toBe(true);
    expect(await store.short.claim("once", "a", 100)).toBe(false);
    expect(await store.short.get("once", "a")).toEqual({
      key: "a",
      count: 0,
      value: { by: "x" },
      until: 1100,
    });
    now = 1100;
    expect(await store.short.claim("once", "a", null)).toBe(true);
    expect((await store.short.take("once", "a"))?.until).toBeNull();
    expect(await store.short.take("once", "a")).toBeNull();
  });

  it("lists and deletes by prefix, with characters that LIKE would read as patterns", async () => {
    await store.short.set("k", "10.0.0.1|ada@example.org", 1, null);
    await store.short.set("k", "10.0.0.1|bo_x@example.org", 2, null);
    await store.short.set("k", "10.0.0.10|cy@example.org", 3, null);
    await store.short.set("k", "10%0", 4, 500);
    expect((await store.short.list("k", "10.0.0.1|")).map((e) => e.value)).toEqual([1, 2]);
    expect((await store.short.list("k")).map((e) => e.key)).toHaveLength(3);
    expect(await store.short.delete("k", "10.0.0.1|", { prefix: true })).toBe(2);
    expect(await store.short.delete("k")).toBe(2);
  });

  it("cleans up expired entries", async () => {
    await store.short.set("k", "a", null, 1500);
    await store.short.set("k", "b", null, null);
    now = 2000;
    expect(await store.short.cleanUp()).toBe(1);
  });
});
