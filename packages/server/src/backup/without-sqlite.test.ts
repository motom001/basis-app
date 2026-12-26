/** An app without SQLite uses the backup without loading `node:sqlite` (#518). */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ count: 0 }));
vi.mock("node:sqlite", async (original) => {
  loaded.count++;
  return original();
});

const dir = await mkdtemp(join(tmpdir(), "without-sqlite-"));
afterAll(() => rm(dir, { recursive: true, force: true }));

it("loads node:sqlite only when a SQLite source reads its database", async () => {
  const { folderSource, sqliteSource } = await import("./index.js");
  await folderSource({ path: dir }).dump({ tempDir: dir });
  const source = sqliteSource({ path: join(dir, "missing.sqlite") });
  await source.size();
  expect(loaded.count).toBe(0);
  await expect(source.dump({ tempDir: dir })).rejects.toThrow();
  expect(loaded.count).toBe(1);
});
