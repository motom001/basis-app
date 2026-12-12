// From Ablago (motom001/dms), server/test/papierkorb.test.ts: folders and documents are examples here only.
import { DatabaseSync } from "node:sqlite";
import { RecycleBin } from "./recycle-bin.js";
import { type RecycleBinRepo, memoryRecycleBinRepo } from "./repo.js";
import { memorySettings } from "./settings.js";
import { RECYCLE_BIN_MIGRATION, sqliteRecycleBinRepo } from "./sqlite.js";
import { type Actor, type ItemKind, RecycleBinError, type SettingsPort } from "./types.js";

const DAY = 24 * 60 * 60 * 1000;
const lea: Actor = { id: "lea", email: "lea@example.org", role: "member" };
const sam: Actor = { id: "sam", email: "sam@example.org", role: "member" };
const admin: Actor = { id: "admin", email: "admin@example.org", role: "admin" };

/** A tiny made-up app: folders with a unique number, documents that belong to a folder and go with it. */
function exampleApp() {
  const folders = new Map<string, { number: string; hidden: boolean }>();
  const documents = new Map<string, { folder: string; name: string; hidden: boolean }>();
  const calls: string[] = [];
  const takeNumber = (id: string, number: string) => {
    for (const [other, f] of folders)
      if (other !== id && !f.hidden && f.number === number) throw new Error("number taken");
    folders.set(id, { number, hidden: false });
  };
  const visibleFolders = () => [...folders].filter(([, f]) => !f.hidden).map(([id]) => id);
  const folder: ItemKind = {
    kind: "folder",
    async moveToBin(ids) {
      calls.push(`folder.moveToBin ${ids}`);
      for (const id of ids) folders.get(id)!.hidden = true;
    },
    async restore(ids) {
      calls.push(`folder.restore ${ids}`);
      for (const id of ids) folders.get(id)!.hidden = false;
    },
    async purge(ids) {
      calls.push(`folder.purge ${ids}`);
      for (const id of ids) folders.delete(id);
    },
    async related(id) {
      return [...documents]
        .filter(([, d]) => d.folder === id && !d.hidden)
        .map(([d]) => ({ kind: "document", id: d }));
    },
    async describe(ids) {
      return new Map(ids.map((id) => [id, { title: `Invoice ${folders.get(id)?.number}` }]));
    },
  };
  const document: ItemKind = {
    kind: "document",
    async moveToBin(ids) {
      for (const id of ids) documents.get(id)!.hidden = true;
    },
    async restore(ids) {
      for (const id of ids) {
        const d = documents.get(id)!;
        if (folders.get(d.folder)?.hidden) throw new RecycleBinError(409, "notRestored");
        d.hidden = false;
      }
    },
    async purge(ids) {
      for (const id of ids) documents.delete(id);
    },
    async describe(ids) {
      return new Map(ids.map((id) => [id, { title: documents.get(id)?.name ?? "" }]));
    },
  };
  takeNumber("f1", "R-1");
  takeNumber("f2", "R-2");
  takeNumber("f3", "R-3");
  documents.set("d1", { folder: "f1", name: "scan-one.pdf", hidden: false });
  documents.set("d2", { folder: "f1", name: "scan-two.pdf", hidden: false });
  return { folders, documents, calls, takeNumber, visibleFolders, kinds: [folder, document] };
}

function openSqlite(): RecycleBinRepo {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY) STRICT");
  for (const id of ["lea", "sam", "admin"]) db.prepare("INSERT INTO accounts VALUES (?)").run(id);
  db.exec(RECYCLE_BIN_MIGRATION);
  return sqliteRecycleBinRepo(db);
}

const repos: [string, () => RecycleBinRepo][] = [
  ["memory", memoryRecycleBinRepo],
  ["sqlite", openSqlite],
];

describe.each(repos)("recycle bin (%s)", (_name, openRepo) => {
  let now: number;
  let app: ReturnType<typeof exampleApp>;
  let settings: SettingsPort;
  let log: Array<{ action: string; actor?: string | null; details?: Record<string, unknown> }>;
  let bin: RecycleBin;
  let n: number;

  beforeEach(() => {
    now = Date.UTC(2026, 0, 10);
    n = 0;
    app = exampleApp();
    settings = memorySettings();
    log = [];
    bin = new RecycleBin({
      repo: openRepo(),
      settings,
      kinds: app.kinds,
      log: { record: (e) => void log.push(e) },
      clock: () => now,
      newId: () => `id${++n}`,
      onError: () => {},
    });
  });

  const status = (s: number) => (e: unknown) => e instanceof RecycleBinError && e.status === s;

  it("moves to the bin, hides there and frees unique values; each person sees only their own", async () => {
    expect(await bin.retentionDays()).toBe(30);
    const r = await bin.delete([{ kind: "folder", id: "f1" }], lea);
    expect(r).toEqual({
      batchId: "id1",
      final: false,
      items: [
        { kind: "folder", id: "f1" },
        { kind: "document", id: "d1" },
        { kind: "document", id: "d2" },
      ],
    });
    expect(app.visibleFolders()).toEqual(["f2", "f3"]);
    app.takeNumber("f9", "R-1"); // unique value is free while f1 is in the bin

    const mine = await bin.list(lea);
    expect(mine.map((e) => [e.kind, e.itemId, e.title, e.batchSize, e.deletedBy])).toEqual([
      ["folder", "f1", "Invoice R-1", 3, "lea"],
      ["document", "d1", "scan-one.pdf", 3, "lea"],
      ["document", "d2", "scan-two.pdf", 3, "lea"],
    ]);
    expect(mine[0]!.expiresAt).toBe(now + 30 * DAY);
    expect(await bin.list(sam)).toEqual([]);
    expect(await bin.list(admin)).toEqual([]);
    expect((await bin.list(admin, { all: true })).length).toBe(3);
    await expect(bin.list(sam, { all: true })).rejects.toSatisfy(status(403));
    await expect(bin.get(mine[0]!.id, sam)).rejects.toSatisfy(status(404));
    expect((await bin.get(mine[0]!.id, admin, { all: true })).itemId).toBe("f1");
    await expect(bin.delete([{ kind: "folder", id: "f1" }], lea)).rejects.toSatisfy(status(409));
    await expect(bin.delete([{ kind: "nope", id: "x" }], lea)).rejects.toSatisfy(status(409));
    await expect(bin.delete([], lea)).rejects.toSatisfy(status(422));
  });

  it("restores a whole batch together, also from one of its parts; others only through the admin", async () => {
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    await bin.delete(
      [
        { kind: "folder", id: "f2" },
        { kind: "folder", id: "f3" },
      ],
      sam,
    );
    const doc = (await bin.list(lea)).find((e) => e.itemId === "d2")!;

    const denied = await bin.restore([doc.id], sam);
    expect(denied.done).toEqual([]);
    expect(denied.failed).toEqual([{ id: doc.id, status: 404, key: "notInBin", values: {} }]);

    const r = await bin.restore([doc.id], lea);
    expect(r.failed).toEqual([]);
    expect(r.done.map((i) => i.id).sort()).toEqual(["d1", "d2", "f1"]);
    expect(app.calls).toContain("folder.restore f1");
    expect(await bin.list(lea)).toEqual([]);

    const samEntries = await bin.list(admin, { all: true, deletedBy: "sam" });
    expect(samEntries.map((e) => e.batchSize)).toEqual([2, 2]);
    const back = await bin.restore([samEntries[0]!.id, samEntries[1]!.id], admin, { all: true });
    expect(back.done.map((i) => i.id)).toEqual(["f2", "f3"]);
    expect(app.visibleFolders().sort()).toEqual(["f1", "f2", "f3"]);
  });

  it("keeps what a kind refuses to restore in the bin, with the reason", async () => {
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    app.folders.get("f1")!.hidden = true; // stays hidden after its own restore in this made-up app
    const kinds = app.kinds;
    const original = kinds[0]!.restore;
    kinds[0]!.restore = async () => {};
    const r = await bin.restore([(await bin.list(lea))[0]!.id], lea);
    kinds[0]!.restore = original;
    expect(r.failed.map((f) => [f.status, f.key])).toEqual([[409, "notRestored"]]);
    expect((await bin.list(lea)).map((e) => e.kind)).toEqual(["document", "document"]);
  });

  it("brings back what already moved when a kind fails to move", async () => {
    app.kinds[1]!.moveToBin = async () => {
      throw new Error("disk full");
    };
    await expect(bin.delete([{ kind: "folder", id: "f1" }], lea)).rejects.toThrow("disk full");
    expect(app.visibleFolders()).toContain("f1");
    expect(await bin.list(lea)).toEqual([]);
  });

  it("deletes for good by hand, empties one bin or the whole bin", async () => {
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    await bin.delete([{ kind: "folder", id: "f2" }], lea);
    await bin.delete([{ kind: "folder", id: "f3" }], sam);
    const f2 = (await bin.list(lea)).find((e) => e.itemId === "f2")!;
    expect((await bin.purge([f2.id], lea)).done).toEqual([{ kind: "folder", id: "f2" }]);
    expect(app.folders.has("f2")).toBe(false);

    expect(await bin.empty(lea)).toBe(3);
    expect(app.folders.has("f1")).toBe(false);
    expect(app.documents.size).toBe(0);
    expect((await bin.list(admin, { all: true })).length).toBe(1);
    await expect(bin.empty(sam, { all: true })).rejects.toSatisfy(status(403));
    expect(await bin.empty(admin, { all: true })).toBe(1);
    expect(await bin.summary()).toEqual({ count: 0, oldest: null, retentionDays: 30 });
  });

  it("deletes what has passed its retention, also on the hourly timer", async () => {
    vi.useFakeTimers();
    try {
      await bin.delete([{ kind: "folder", id: "f2" }], lea);
      now += 10 * DAY;
      await bin.delete([{ kind: "folder", id: "f3" }], lea);
      now += 20 * DAY - 1;
      expect(await bin.purgeExpired()).toBe(0);
      now += 1;
      bin.start();
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      bin.stop();
      expect(app.folders.has("f2")).toBe(false);
      expect(app.folders.has("f3")).toBe(true);
      expect(log.at(-1)).toEqual({
        action: "recycle-bin.expired",
        actor: null,
        details: { count: 1 },
      });

      // A shorter retention applies to what is in the bin already.
      const r = await bin.setRetentionDays(5, admin);
      expect(r).toEqual({ retentionDays: 5, purged: 1 });
      expect(app.folders.has("f3")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("0 days switches the bin off: confirm while items are in it, then deleting is final at once", async () => {
    await expect(bin.setRetentionDays(3651, admin)).rejects.toSatisfy(status(422));
    await expect(bin.setRetentionDays(1.5, admin)).rejects.toSatisfy(status(422));
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    const refused = await bin.setRetentionDays(0, admin).catch((e: RecycleBinError) => e);
    expect(refused).toMatchObject({ status: 409, code: "confirm", values: { count: 3 } });
    expect(await bin.retentionDays()).toBe(30);

    expect(await bin.setRetentionDays("0", admin, { confirm: true })).toEqual({
      retentionDays: 0,
      purged: 3,
    });
    expect(app.folders.has("f1")).toBe(false);
    const r = await bin.delete([{ kind: "folder", id: "f2" }], lea);
    expect(r).toEqual({ batchId: null, final: true, items: [{ kind: "folder", id: "f2" }] });
    expect(app.folders.has("f2")).toBe(false);
    expect(await bin.list(admin, { all: true })).toEqual([]);
    expect(await bin.setRetentionDays(0, admin)).toEqual({ retentionDays: 0, purged: 0 });
  });

  it("empties a person's bin on sign-out when they chose so, and before their account goes", async () => {
    await bin.delete([{ kind: "folder", id: "f2" }], lea);
    await bin.delete([{ kind: "folder", id: "f3" }], sam);
    expect(await bin.emptyOnSignOut("lea")).toBe(false);
    expect(await bin.onSignOut("lea")).toBe(0);
    await bin.setEmptyOnSignOut("lea", true);
    await expect(bin.setEmptyOnSignOut("lea", "yes")).rejects.toSatisfy(status(422));
    expect(await bin.onSignOut("lea")).toBe(1);
    expect(app.folders.has("f2")).toBe(false);
    expect(app.folders.has("f3")).toBe(true);
    expect(log.at(-1)).toEqual({
      action: "recycle-bin.emptied",
      actor: "lea",
      details: { way: "sign-out", count: 1 },
    });
    expect(await bin.onAccountRemoved("sam")).toBe(1);
    expect(app.folders.has("f3")).toBe(false);
  });

  it("searches and filters; the log holds every step without titles", async () => {
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    now += DAY;
    await bin.delete([{ kind: "folder", id: "f2" }], sam);
    expect((await bin.list(admin, { all: true, search: "scan-T" })).map((e) => e.itemId)).toEqual([
      "d2",
    ]);
    expect((await bin.list(admin, { all: true, kind: "folder" })).map((e) => e.itemId)).toEqual([
      "f2",
      "f1",
    ]);
    expect((await bin.list(admin, { all: true, since: now })).map((e) => e.itemId)).toEqual(["f2"]);
    expect((await bin.list(admin, { all: true, until: now })).length).toBe(3);
    expect((await bin.list(lea, { deletedBy: "sam" })).length).toBe(3); // ignored outside `all`

    const f1 = (await bin.list(lea))[0]!;
    await bin.restore([f1.id], lea);
    await bin.delete([{ kind: "folder", id: "f1" }], lea);
    await bin.purge([(await bin.list(lea))[0]!.id], lea);
    await bin.empty(admin, { all: true });
    expect(log.map((e) => e.action)).toEqual([
      "recycle-bin.moved",
      "recycle-bin.moved",
      "recycle-bin.restored",
      "recycle-bin.moved",
      "recycle-bin.purged",
      "recycle-bin.emptied",
    ]);
    expect(log[0]).toEqual({
      action: "recycle-bin.moved",
      actor: "lea",
      details: { batch: "id1", count: 3, items: { folder: ["f1"], document: ["d1", "d2"] } },
    });
    const all = JSON.stringify(log);
    for (const secret of ["R-1", "R-2", "Invoice", "scan-one"]) expect(all).not.toContain(secret);
  });
});
