// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GB } from "./health.js";
import { readMounts } from "./mounts.js";
import { createStorageWatch } from "./storage.js";

const INFO = String.raw`500 400 0:60 / / rw,relatime master:1 - overlay overlay rw
501 500 0:61 / /proc rw - proc proc rw
502 500 0:62 / /tmp rw - tmpfs tmpfs rw
503 500 8:1 /demo/app/data /data rw,relatime - ext4 /dev/sda1 rw
504 500 8:1 /var/lib/docker/hosts /etc/hosts rw - ext4 /dev/sda1 rw
505 500 0:70 / /media/my\040photos ro master:2 - nfs4 nas.invalid:/photos ro
506 500 8:1 /demo/app/config.yaml /config.yaml ro - ext4 /dev/sda1 rw`;

const store = { get: async () => null, set: async () => {} };

describe("mounted folders", () => {
  it("finds what a person mounted, not what belongs to the container", () => {
    expect(readMounts(INFO)).toEqual([
      { path: "/config.yaml", readOnly: true },
      { path: "/data", readOnly: false },
      { path: "/media/my photos", readOnly: true },
    ]);
    expect(readMounts(null)).toEqual([]);
  });

  it("shows them besides the app's own, but they never stop the app", async () => {
    const watch = createStorageWatch({
      folders: [{ id: "data", path: "/data/" }],
      store,
      mounts: () => [
        { path: "/", readOnly: false },
        { path: "/data", readOnly: false },
        { path: "/tmp", readOnly: true },
      ],
      measurer: async (path) => ({ total: 100 * GB, free: path === "/data/" ? 50 * GB : 0 }),
      device: async (path) => path,
    });
    expect((await watch.measure()).folders.map((f) => f.path)).toEqual(["/data/"]);
    const all = await watch.measure(true);
    expect(all.folders.map((f) => [f.path, f.mounted, f.level])).toEqual([
      ["/data/", undefined, "ok"],
      ["/", true, "limit"],
      // Full, but only to read: nothing to warn about.
      ["/tmp", true, null],
    ]);
    expect(all.level).toBe("ok");
  });

  it("does not wait for a drive that is gone, and does not ask it twice", async () => {
    let asked = 0;
    const watch = createStorageWatch({
      folders: [{ id: "data", path: "/gone" }],
      store,
      patience: 10,
      measurer: () => {
        asked += 1;
        return new Promise(() => {});
      },
      device: async () => null,
    });
    expect((await watch.measure()).folders[0]?.total).toBeNull();
    await watch.measure();
    expect(asked).toBe(1);
  });
});
