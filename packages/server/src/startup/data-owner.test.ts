import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDataWritable, chooseDataOwner, dataNotWritable, socketGroups } from "./data-owner.js";

const image = { uid: 1000, gid: 1000 };

describe("data folder owner (#238)", () => {
  it("runs as the owner of a folder of a normal user, unchanged", () => {
    expect(chooseDataOwner({ uid: 1026, gid: 100 }, image)).toEqual({
      user: { uid: 1026, gid: 100 },
      handOver: false,
    });
  });

  it("hands a folder of root to the image's user, and never takes group root", () => {
    expect(chooseDataOwner({ uid: 0, gid: 0 }, image)).toEqual({ user: image, handOver: true });
    expect(chooseDataOwner({ uid: 1026, gid: 0 }, image)).toEqual({ user: image, handOver: true });
  });

  it("explains a folder it cannot write, with the fix", () => {
    const e = dataNotWritable("Ablago", "/data", image, new Error("EACCES"));
    expect(e.message).toContain("Ablago cannot write its data folder /data (EACCES)");
    expect(e.message).toContain("sudo chown -R 1000:1000");
  });

  it.skipIf(process.getuid?.() === 0)("refuses a folder without write rights", () => {
    const dir = mkdtempSync(join(tmpdir(), "basis-ro-"));
    chmodSync(dir, 0o500);
    try {
      expect(() => checkDataWritable("App", dir, image)).toThrow(/sudo chown/u);
    } finally {
      chmodSync(dir, 0o700);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes a folder it may write, and creates a missing one", () => {
    const dir = mkdtempSync(join(tmpdir(), "basis-rw-"));
    try {
      expect(() => checkDataWritable("App", join(dir, "data"), image)).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("adds the group of a mounted socket, never group root", async () => {
    expect(socketGroups(1000, [undefined, "off", "/nowhere.sock"])).toEqual([1000]);
    const dir = mkdtempSync(join(tmpdir(), "basis-sock-"));
    const path = join(dir, "x.sock");
    const server = createServer();
    await new Promise<void>((done) => server.listen(path, done));
    try {
      const own = process.getgid!();
      expect(socketGroups(own === 0 ? 1000 : own + 1, [path])).toEqual(
        own === 0 ? [1000] : [own + 1, own],
      );
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
