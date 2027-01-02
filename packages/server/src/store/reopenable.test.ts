import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sqliteSource } from "../backup/sources.js";
import { memoryStore } from "./memory.js";
import { StoreClosed, reopenableStore } from "./reopenable.js";
import { sqliteStore } from "./sqlite.js";

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "basis-reopen-"));
  const path = join(root, "app.db");
  const database = reopenableStore(() => sqliteStore({ path }));
  const source = sqliteSource({ path, close: database.close, reopen: database.reopen });
  /** A backup of what is in the database now, laid out as a restore gets it. */
  const backup = async () => {
    const dir = join(root, "staged");
    await mkdir(dir);
    const dump = await source.dump({ tempDir: join(root, "temp") });
    for await (const item of dump.items) await writeFile(join(dir, item.path), item.data);
    await dump.release?.();
    return { name: source.name, dir, info: {}, counts: {}, facts: {}, test: false };
  };
  return { database, source, backup };
}

describe("reopenableStore", () => {
  it("reaches the restored file, and the old one after an undo, through parts taken before", async () => {
    const { database, source, backup } = await setup();
    const { settings } = database.store;
    const { get } = settings;
    await settings.set("colour", "green");
    const staged = await backup();
    await settings.set("colour", "blue");

    const handle = await source.restore(staged);
    expect(await settings.get("colour")).toBe("green");
    expect(await get("colour")).toBe("green");

    await handle.undo();
    expect(await settings.get("colour")).toBe("blue");
    await database.close();
  });

  it("fails with StoreClosed in between, and closing or opening twice does no harm", async () => {
    const { database } = await setup();
    const { settings } = database.store;
    await settings.set("colour", "green");
    await database.close();
    await database.close();
    await expect(settings.get("colour")).rejects.toThrow(StoreClosed);
    expect(() => database.store.accounts).toThrow(StoreClosed);
    database.reopen();
    database.reopen();
    expect(await settings.get("colour")).toBe("green");
    await database.store.close();
    await expect(settings.get("colour")).rejects.toThrow(StoreClosed);
  });

  it("goes back to the database before when the restored one does not open", async () => {
    const { database, source, backup } = await setup();
    await database.store.settings.set("colour", "green");
    const staged = await backup();
    const newer = new DatabaseSync(join(staged.dir, "database.sqlite"));
    newer.exec("PRAGMA user_version = 9999");
    newer.close();

    await expect(source.restore(staged)).rejects.toThrow("newer version");
    expect(await database.store.settings.get("colour")).toBe("green");
    await database.close();
  });

  it("leaves out what the store does not have", () => {
    const { store } = reopenableStore(memoryStore);
    expect(store.requests).toBeUndefined();
    expect("accounts" in store).toBe(true);
    expect("list" in store.accounts).toBe(true);
  });
});
