/** The names of an app that wrote backups before, the ZIP of a download, and one backup at a time (#512). */
import { randomBytes } from "node:crypto";
import type * as fsPromises from "node:fs/promises";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { Backups, type BackupsOptions } from "./backups.js";
import type { BackupFormat } from "./file-format.js";
import { collect, deriveKey, readArchive, readHeader } from "./format.js";
import { backupRoutes } from "./http.js";
import { KEYS, type ListEntry, type Metadata } from "./plan.js";
import { memorySettings, type Actor, type HeldLock } from "./ports.js";
import { folderSource, type BackupSource } from "./sources.js";

const ADMIN: Actor = { id: "a1", email: "sam@example.org", role: "admin" };

/** Another app's names: first line, extension, header, entries, metadata and the words in file names. */
const NOTEBOOK: BackupFormat = {
  firstLine: "NOTEBOOK 1\n",
  version: 1,
  purpose: "notebook-archive",
  derivation: "HKDF-SHA256 notebook-archive",
  extension: ".notebook",
  kinds: { manual: "byhand", automatic: "nightly", "before-restore": "safety-copy" },
  header: {
    write: (h) => ({ v: h.format, algorithm: h.method, finger: h.fingerprint, iv: h.nonce }),
    read: (r) =>
      typeof r.finger === "string" && typeof r.iv === "string"
        ? {
            format: Number(r.v),
            method: String(r.algorithm),
            derivation: "",
            compression: "gzip",
            fingerprint: r.finger,
            nonce: r.iv,
          }
        : null,
  },
  entry: {
    write: ({ kind, head }) => {
      if (kind === "D" && head.source === "tables")
        return { kind: "T", head: { table: head.path, columns: head.columns } };
      if (kind === "D") return { kind: "F", head: { file: head.path } };
      return { kind, head: { ...head, book: "b1" } };
    },
    read: ({ kind, head }) => {
      if (kind === "T")
        return { kind: "D", head: { source: "tables", path: head.table, columns: head.columns } };
      if (kind === "F") return { kind: "D", head: { source: "files", path: head.file } };
      return kind === "M" || kind === "E" ? { kind, head } : null;
    },
  },
  metadata: {
    write: ({ file, reason, ...m }) => ({ archive: file, ...(reason ? { why: reason } : {}), m }),
    read: (r) =>
      typeof r.archive === "string" && r.m
        ? ({
            ...(r.m as Omit<Metadata, "file">),
            file: r.archive,
            ...(typeof r.why === "string" ? { reason: r.why } : {}),
          } as Metadata)
        : null,
  },
};

async function setup(o: Partial<BackupsOptions> = {}, root?: string) {
  root ??= await mkdtemp(join(tmpdir(), "basis-own-format-"));
  const files = join(root, "files");
  await mkdir(files, { recursive: true });
  await writeFile(join(files, "one"), "first");
  let rows = 0;
  const tables: BackupSource = {
    name: "tables",
    size: async () => 4,
    async dump() {
      rows = 0;
      const counts: Record<string, number> = { rows };
      return {
        counts,
        items: (async function* () {
          for (const [path, text] of [["notes", "1\n2\n"]] as const) {
            counts.rows = ++rows;
            yield { path, facts: { columns: ["id"] }, data: Buffer.from(text) };
          }
        })(),
      };
    },
    verify: async () => {},
    restore: async () => ({ undo: async () => {}, commit: async () => null }),
  };
  const key = randomBytes(32);
  const events: Array<{ action: string; details?: Record<string, unknown> }> = [];
  const backups = new Backups({
    folder: join(root, "backups"),
    sources: [tables, folderSource({ path: files })],
    settings: memorySettings(),
    backupKey: async () => key,
    emergencySheetDownloaded: async () => true,
    versions: async () => ({ app: "1.2.0" }),
    log: { record: (e) => void events.push(e) },
    timeZone: "Europe/Berlin",
    ...o,
  });
  const make = async (reason?: string) =>
    (await (
      await backups.create("manual", ADMIN, { reason })
    ).finished)!;
  return { root, files, key, backups, events, make };
}

/** Files the storage refuses to delete, like write-once storage. */
const writeOnce = vi.hoisted(() => new Set<string>());
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof fsPromises>();
  const rm: typeof fs.rm = async (path, options) => {
    if (writeOnce.has(String(path))) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
    return fs.rm(path, options);
  };
  return { ...fs, rm };
});

describe("a file format of the app's own", () => {
  it("writes and reads its names everywhere: file, header, entries, metadata, file name", async () => {
    const t = await setup({ format: NOTEBOOK });
    const m = await t.make("Moving house");
    expect(m.file).toMatch(/^\d{4}-\d\d-\d\d_\d{4}-byhand\.notebook$/);
    const path = join(t.backups.folder, m.file);
    const raw = await readFile(path);
    expect(raw.subarray(0, 11).toString()).toBe("NOTEBOOK 1\n");
    const { header } = await readHeader(path, NOTEBOOK);
    expect(raw.subarray(15, 15 + raw.readUInt32BE(11)).toString()).toContain('"finger"');
    expect(header.fingerprint).toBe(m.encryption.fingerprint);
    // As the app's own reader sees it, and as this package does.
    const read = async (format: BackupFormat) => {
      const all: unknown[] = [];
      const key = deriveKey(t.key, NOTEBOOK);
      for await (const e of readArchive(path, key, undefined, format))
        all.push([
          e.kind,
          e.head.path ?? e.head.table ?? e.head.file,
          String(await collect(e.data)),
        ]);
      return all.slice(1, -1);
    };
    expect(await read(NOTEBOOK)).toEqual([
      ["D", "notes", "1\n2\n"],
      ["D", "one", "first"],
    ]);
    const bare: BackupFormat = { ...NOTEBOOK };
    delete bare.entry;
    await expect(read(bare)).rejects.toThrow(/unknown entry/);
    const json = JSON.parse(
      await readFile(join(t.backups.folder, m.file.replace(".notebook", ".json")), "utf8"),
    ) as Record<string, unknown>;
    expect(json).toMatchObject({ archive: m.file, why: "Moving house" });
    // Counts that grew while the items were handed out are in the metadata.
    expect(m.sources[0]!.counts).toEqual({ rows: 1, items: 1 });
    const [entry] = await t.backups.list();
    expect(entry).toMatchObject({ metadata: { reason: "Moving house", kind: "manual" } });
    // Check and test restore read the same names.
    expect((await t.backups.check(entry!.name, ADMIN).finished)?.ok).toBe(true);
    expect(await (await t.backups.restorer.startTest(null, ADMIN)).finished).toBe(true);
  });

  it("changing “What for?” keeps what an earlier version wrote into the metadata", async () => {
    const t = await setup({ format: NOTEBOOK });
    const m = await t.make("Old");
    const name = t.backups.nameOf(m.file);
    const file = join(t.backups.folder, `${name}.json`);
    const json = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
    await writeFile(file, JSON.stringify({ ...json, before: { kept: true } }));
    expect(await t.backups.setReason(name, "New", ADMIN)).toBe("New");
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
      ...json,
      why: "New",
      before: { kept: true },
    });
    await t.backups.setReason(name, "", ADMIN);
    expect(JSON.parse(await readFile(file, "utf8"))).not.toHaveProperty("why");
  });

  it("the metadata of an earlier version names nobody after the next start", async () => {
    const t = await setup({ format: NOTEBOOK });
    const m = await t.make("Old");
    const name = t.backups.nameOf(m.file);
    const file = join(t.backups.folder, `${name}.json`);
    const json = JSON.parse(await readFile(file, "utf8")) as { m: object };
    await writeFile(
      file,
      JSON.stringify({ ...json, m: { ...json.m, startedBy: "sam@example.org" }, before: 1 }),
    );
    await t.backups.removeLeftovers();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ ...json, before: 1 });
    expect((await t.backups.check(name, ADMIN).finished)?.ok).toBe(true);
  });
});

describe("a backup as a ZIP with instructions", () => {
  const region = (r: string) => ({ envelope: { app: "Notebook", region: () => r } });

  it("holds the unchanged backup, facts without a person and a readable text", async () => {
    const t = await setup(region("de-DE"));
    const m = await t.make("Vor dem Umzug nach Köln");
    const name = t.backups.nameOf(m.file);
    const api = backupRoutes({ backups: t.backups, authenticate: async () => ADMIN });
    const get = (headers = {}) =>
      api.handle(new Request(`http://x/api/backup/${name}/zip`, { headers }));
    const r = (await get())!;
    expect(r.headers.get("content-type")).toBe("application/zip");
    expect(r.headers.get("content-disposition")).toContain(
      `${name}-Vor-dem-Umzug-nach-Koeln-1.2.0.zip`,
    );
    const whole = Buffer.from(await r.arrayBuffer());
    expect(whole.length).toBe(Number(r.headers.get("content-length")));
    expect(whole.includes(await readFile(join(t.backups.folder, m.file)))).toBe(true);
    const readable = whole.toString("utf8");
    expect(readable).toContain("LIESMICH.txt");
    expect(readable).toContain("Sicherung von Notebook vom");
    expect(readable).toContain("Wozu: Vor dem Umzug nach Köln");
    expect(readable).toContain(m.encryption.fingerprint);
    expect(readable).not.toContain(ADMIN.email);
    // Continue after an interruption.
    const etag = r.headers.get("etag")!;
    const rest = (await get({ range: "bytes=500-", "if-range": etag }))!;
    expect(rest.status).toBe(206);
    expect(Buffer.from(await rest.arrayBuffer())).toEqual(whole.subarray(500));
    // Another "What for?" is another ZIP.
    await t.backups.setReason(name, "Etwas anderes", ADMIN);
    expect((await get({ range: "bytes=500-", "if-range": etag }))!.status).toBe(200);
  });

  it("in English with the app's help; without the option there is no ZIP", async () => {
    const t = await setup({
      envelope: { app: "Notebook", help: (l) => [`Manual (${l}): https://example.org/manual`] },
    });
    const name = t.backups.nameOf((await t.make()).file);
    const z = (await t.backups.zip(name))!;
    const text = Buffer.concat(await z.open({ start: 0, end: 3000 }).toArray()).toString("utf8");
    expect(text).toContain("README.txt");
    expect(text).toContain("- Manual (en): https://example.org/manual");
    const none = await setup();
    expect(await none.backups.zip(none.backups.nameOf((await none.make()).file))).toBeNull();
  });

  it("put into the folder of a new installation, it is checked, tested and restored in place", async () => {
    const t = await setup(region("en"));
    const m = await t.make();
    const name = t.backups.nameOf(m.file);
    const z = (await t.backups.zip(name))!;
    const body = Buffer.concat(await z.open({ start: 0, end: z.size - 1 }).toArray());
    await rm(join(t.backups.folder, m.file));
    await rm(join(t.backups.folder, `${name}.json`));
    async function* upload() {
      yield body;
    }
    const entry = await t.backups.receive(`${name} (1).zip`, upload(), body.length, ADMIN);
    expect(entry).toMatchObject({
      name,
      bytes: m.sizes.archiveBytes,
      zip: { file: `${name}-1-.zip` },
    });
    expect(await t.backups.list()).toEqual([]);
    expect((await t.backups.check(name, ADMIN).finished)?.checksum).toBe("ok");
    expect(await (await t.backups.restorer.startTest(name, ADMIN)).finished).toBe(true);
    await writeFile(join(t.files, "one"), "changed");
    const { finished } = await t.backups.restorer.restore({ name }, null, { fresh: true });
    expect(await finished).toBe(true);
    expect(await readFile(join(t.files, "one"), "utf8")).toBe("first");
    // Retention never touches it, and it does not count as a backup of this installation.
    expect(await t.backups.cleanUp()).toEqual([]);
    expect((await readdir(t.backups.folder)).filter((n) => n.endsWith(".zip"))).toHaveLength(1);
  });

  it("says why a ZIP can't be restored: packed anew, cut off, or no backup in it", async () => {
    const t = await setup(region("en"));
    const m = await t.make();
    const name = t.backups.nameOf(m.file);
    const z = (await t.backups.zip(name))!;
    const body = Buffer.concat(await z.open({ start: 0, end: z.size - 1 }).toArray());
    await rename(join(t.backups.folder, m.file), join(t.root, m.file));
    await writeFile(join(t.backups.folder, "cut.zip"), body.subarray(0, body.length - 50));
    // One entry with method 8 (compressed): header, data, directory, end.
    const packed = deflateRawSync(Buffer.from("x"));
    const file = Buffer.from("again.backup");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(1, 24);
    central.writeUInt16LE(file.length, 28);
    const start = local.length + file.length + packed.length;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length + file.length, 12);
    end.writeUInt32LE(start, 16);
    await writeFile(
      join(t.backups.folder, "packed.zip"),
      Buffer.concat([local, file, packed, central, file, end]),
    );
    await writeFile(join(t.backups.folder, "photos.zip"), "no zip at all, but long enough");
    const found = await t.backups.inZips();
    expect(found.map((x) => [x.name, x.zip?.problem?.key])).toEqual([
      ["cut.zip", "zip.incomplete"],
      ["again", "zip.packed"],
    ]);
    await expect(
      t.backups.receive("photos.zip", (async function* () {})(), 0, ADMIN),
    ).rejects.toThrow(/already in the folder/);
    await expect(
      t.backups.restorer.startTest("again", ADMIN).then((r) => r.finished),
    ).resolves.toBe(false);
  });
});

describe("several processes on one folder", () => {
  function sharedLock() {
    let held = false;
    return {
      held: () => held,
      lock: async (): Promise<HeldLock | null> => {
        if (held) return null;
        held = true;
        return {
          release: async () => {
            held = false;
          },
        };
      },
    };
  }

  it("only one backs up, checks or restores at a time; the lock is free again afterwards", async () => {
    const shared = sharedLock();
    const a = await setup({ lock: shared.lock });
    const b = await setup({ lock: shared.lock }, a.root);
    const first = await a.backups.create("manual", ADMIN);
    await expect(b.backups.create("manual", ADMIN)).rejects.toMatchObject({
      key: "error.busyElsewhere",
    });
    await expect(b.backups.restorer.startTest(null, ADMIN)).rejects.toMatchObject({
      key: "error.busyElsewhere",
    });
    const m = (await first.finished)!;
    expect(shared.held()).toBe(false);
    const name = a.backups.nameOf(m.file);
    expect((await a.backups.check(name, ADMIN).finished)?.ok).toBe(true);
    expect(shared.held()).toBe(false);
    // A restore holds the lock for itself and the backup before it.
    const { finished } = await a.backups.restorer.restore({ name, confirmed: true }, ADMIN);
    expect(await finished).toBe(true);
    expect(shared.held()).toBe(false);
    // Refused starts leave it free, too.
    await expect(a.backups.restorer.restore({ name: "none" }, ADMIN)).rejects.toThrow();
    expect(shared.held()).toBe(false);
  });

  it("a due backup and a due test restore run once, however many processes look at the clock", async () => {
    const shared = sharedLock();
    const settings = memorySettings({ [KEYS.lastAuto]: "2026-10-30" });
    // Saturday 02:00 in Berlin; the test restore is due on Sunday.
    let now = Date.parse("2026-10-31T01:00:20Z");
    // Both processes belong to one app, so they have one key.
    const key = randomBytes(32);
    const o = { lock: shared.lock, settings, clock: () => now, backupKey: async () => key };
    const a = await setup(o);
    const b = await setup(o, a.root);
    await a.backups.savePlan({ active: true }, ADMIN);
    const idle = async () => {
      while (shared.held()) await new Promise((r) => setTimeout(r, 5));
    };
    const both = await Promise.all([a.backups.tick(), b.backups.tick()]);
    expect(both.toSorted()).toEqual(["nothing", "started"]);
    await idle();
    expect(await b.backups.tick()).toBe("nothing");
    expect(await a.backups.list()).toHaveLength(1);
    now = Date.parse("2026-11-01T03:00:20Z");
    await a.backups.settings.set(KEYS.lastAuto, "2026-11-01");
    await Promise.all([a.backups.tick(), b.backups.tick()]);
    await idle();
    const tests = [...a.events, ...b.events].filter((e) => e.action === "backup.test_succeeded");
    expect(tests).toHaveLength(1);
  });

  it("tidying up at the start leaves the half-written file of another process alone", async () => {
    const shared = sharedLock();
    const t = await setup({ lock: shared.lock });
    await mkdir(t.backups.folder, { recursive: true });
    const half = join(t.backups.folder, ".2026-10-31_0200-automatic.backup.part");
    await writeFile(half, "half");
    const lock = await shared.lock();
    await t.backups.removeLeftovers();
    expect(await readFile(half, "utf8")).toBe("half");
    await lock!.release();
    await t.backups.removeLeftovers();
    await expect(readFile(half)).rejects.toThrow();
    // An aborted run is in the log – it left no backup behind.
    expect(t.events).toContainEqual({
      action: "backup.aborted",
      actor: null,
      details: { name: "2026-10-31_0200-automatic", kind: "automatic" },
    });
  });
});

describe("what the log and the off-site part hear", () => {
  it("the cause of a failed backup in one word", async () => {
    const none = await setup({ backupKey: async () => null });
    await expect(none.backups.create("automatic", null)).rejects.toThrow(/key/);
    const failing = (code: string): BackupSource => ({
      name: "broken",
      size: async () => 0,
      dump: async () => {
        throw Object.assign(new Error("write /secret/path"), { code });
      },
      restore: async () => ({ undo: async () => {}, commit: async () => null }),
    });
    const full = await setup({ sources: [failing("ENOSPC")] });
    expect(await full.make()).toBeNull();
    const other = await setup({ sources: [failing("EIO")] });
    expect(await other.make()).toBeNull();
    const cause = (t: { events: Array<{ action: string; details?: Record<string, unknown> }> }) =>
      t.events.find((e) => e.action === "backup.failed")?.details;
    expect(cause(none)).toEqual({ kind: "automatic", reason: "error.noKey", cause: "key" });
    expect(cause(full)).toEqual({ kind: "manual", reason: "error.other", cause: "space" });
    expect(cause(other)).toEqual({ kind: "manual", reason: "error.other", cause: "error" });
  });

  it("which backups are gone, and who removed them", async () => {
    const gone: Array<[string[], string]> = [];
    let now = Date.parse("2026-10-29T01:00:00Z");
    const t = await setup({
      clock: () => now,
      offsite: {
        backupCreated: async () => {},
        backupsRemoved: async (list: ListEntry[], by) => {
          gone.push([list.map((x) => x.metadata!.kind), by]);
        },
      },
    });
    const none = { daily: 1, weekly: 0, monthly: 0 };
    await t.backups.savePlan({ active: true, retention: none }, ADMIN);
    for (let i = 0; i < 2; i++, now += 86_400_000)
      await (
        await t.backups.create("automatic", null)
      ).finished;
    expect(gone).toEqual([[["automatic"], "retention"]]);
    const names = (await t.backups.list()).map((x) => x.name);
    await t.backups.remove([...names, "2020-01-01_0000-manual"], ADMIN);
    expect(gone[1]).toEqual([["automatic"], "person"]);
  });
});

describe("a source that keeps something outside the staging folder", () => {
  it("gets the facts of its items, and is told when its copy is not used", async () => {
    const calls: unknown[] = [];
    let refuse = false;
    const source: BackupSource = {
      name: "tables",
      size: async () => 4,
      dump: async () => ({
        items: (async function* () {
          yield { path: "notes", size: 2, facts: { columns: ["id"] }, data: Buffer.from("1\n") };
          yield { path: "plain", data: Buffer.from("2\n") };
        })(),
      }),
      verify: async (staged) => {
        calls.push(["verify", staged.facts]);
        // As a package without this one would: a key of ours, no class of ours.
        if (refuse)
          throw Object.assign(new Error("newer"), {
            key: "restore.newerDatabase",
            values: { file: "9" },
          });
      },
      restore: async () => ({ undo: async () => {}, commit: async () => null }),
      discard: async ({ test }) => void calls.push(["discard", test]),
      removeLeftovers: async () => void calls.push(["leftovers"]),
    };
    const t = await setup({ sources: [source] });
    const m = await t.make();
    const verified = ["verify", { notes: { columns: ["id"] } }];
    expect(await (await t.backups.restorer.startTest(null, ADMIN)).finished).toBe(true);
    expect(calls.splice(0)).toEqual([verified, ["discard", true]]);
    const restore = async () =>
      (
        await t.backups.restorer.restore(
          { name: m.file.replace(".backup", ""), confirmed: true, backupFirst: false },
          ADMIN,
        )
      ).finished;
    expect(await restore()).toBe(true);
    expect(calls.splice(0)).toEqual([verified]);
    refuse = true;
    expect(await restore()).toBe(false);
    expect(calls.splice(0)).toEqual([verified, ["discard", false]]);
    expect(t.backups.restorer.currentRun()?.error).toEqual({
      key: "restore.newerDatabase",
      values: { file: "9" },
    });
    await t.backups.removeLeftovers();
    expect(calls).toEqual([["leftovers"]]);
  });

  it("takes its items while the backup is read, with the facts from inside the backup", async () => {
    const calls: unknown[] = [];
    let damaged = false;
    const source = (name: string, own: Partial<BackupSource> = {}): BackupSource => ({
      name,
      size: async () => 4,
      dump: async () => ({
        info: { version: "7" },
        items: (async function* () {
          yield { path: "a", size: 1, facts: { columns: ["id"] }, data: Buffer.from("1") };
          yield { path: "b", data: Buffer.from("2") };
        })(),
      }),
      receive: async ({ info, test, dir }) => {
        calls.push([name, "receive", info, test]);
        return async ({ path, size, facts, data }) => {
          if (damaged) throw new Error("no room");
          const text: Uint8Array[] = [];
          for await (const c of data) text.push(c);
          calls.push([name, path, size, facts, Buffer.concat(text).toString()]);
          await expect(readdir(dir)).rejects.toThrow("ENOENT");
        };
      },
      restore: async () => {
        calls.push([name, "restore"]);
        return { undo: async () => {}, commit: async () => null };
      },
      discard: async () => void calls.push([name, "discard"]),
      ...own,
    });
    const t = await setup({ sources: [source("first"), source("second")] });
    const m = await t.make();
    // Someone changed the readable file next to the backup.
    const json = join(t.backups.folder, m.file.replace(".backup", ".json"));
    await writeFile(json, (await readFile(json, "utf8")).replaceAll('"7"', '"8"'));
    const run = async () =>
      (
        await t.backups.restorer.restore(
          { name: m.file.replace(".backup", ""), confirmed: true, backupFirst: false },
          ADMIN,
        )
      ).finished;
    expect(await run()).toBe(true);
    const items = (name: string) => [
      [name, "a", 1, { columns: ["id"] }, "1"],
      [name, "b", undefined, {}, "2"],
    ];
    expect(calls.splice(0)).toEqual([
      ["first", "receive", { version: "7" }, false],
      ["second", "receive", { version: "7" }, false],
      ...items("first"),
      ...items("second"),
      // What others point to comes first.
      ["second", "restore"],
      ["first", "restore"],
    ]);
    damaged = true;
    expect(await run()).toBe(false);
    expect(calls.slice(-2)).toEqual([
      ["first", "discard"],
      ["second", "discard"],
    ]);
  });

  it("an app keeps the results of its tests itself; failing to save one is no failed test", async () => {
    const saved: unknown[] = [];
    let full = false;
    const t = await setup({
      saveTestResult: async (result) => {
        if (full) throw new Error("full");
        saved.push(result);
      },
    });
    const m = await t.make();
    const name = m.file.replace(".backup", "");
    expect(await (await t.backups.restorer.startTest(null, ADMIN)).finished).toBe(true);
    expect(saved).toEqual([{ name, ok: true, info: { key: "restore.testOk" } }]);
    expect((await t.backups.list())[0]!.test).toBeUndefined();
    full = true;
    expect(await (await t.backups.restorer.startTest(null, ADMIN)).finished).toBe(false);
    const run = t.backups.restorer.currentRun()!;
    expect(run).toMatchObject({ status: "failed", resultNotSaved: true });
    expect(run.error?.values?.message).toBe("full");
    expect(run.steps.every((s) => s.status === "ok")).toBe(true);
  });

  it("an app that carries its notes itself finds them untouched", async () => {
    for (const carriesNotes of [true, false]) {
      const written: string[] = [];
      const settings = memorySettings();
      const t = await setup({
        carriesNotes,
        settings: {
          get: (key) => settings.get(key),
          set: async (key, value) => {
            written.push(key);
            await settings.set(key, value);
          },
        },
      });
      const m = await t.make();
      written.length = 0;
      const { finished } = await t.backups.restorer.restore(
        { name: m.file.replace(".backup", ""), confirmed: true, backupFirst: false },
        ADMIN,
      );
      expect(await finished).toBe(true);
      expect(written.includes("backup.lastAuto")).toBe(!carriesNotes);
    }
  });

  it("an old backup that cannot be deleted does not make the new one fail", async () => {
    let now = Date.parse("2026-10-29T01:00:00Z");
    const t = await setup({ clock: () => now });
    await t.backups.savePlan(
      { active: true, retention: { daily: 1, weekly: 0, monthly: 0 } },
      ADMIN,
    );
    const first = await (await t.backups.create("automatic", null)).finished;
    writeOnce.add(join(t.backups.folder, first!.file));
    now += 86_400_000;
    expect(await (await t.backups.create("automatic", null)).finished).not.toBeNull();
    expect(await t.backups.list()).toHaveLength(2);
    const actions = t.events.map((e) => e.action);
    expect(actions).toContain("backup.retention_failed");
    expect(actions).not.toContain("backup.failed");
  });
});
