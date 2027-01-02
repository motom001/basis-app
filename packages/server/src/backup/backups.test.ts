// From Ablago (motom001/dms), server/test/sicherung.test.ts, sicherung-ablauf.test.ts, sicherung-herunterladen.test.ts, speicherplatz.test.ts.
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Backups } from "./backups.js";
import { checkBackup, listBackups, startBackup } from "./cli.js";
import { collect, deriveKey, readArchive } from "./format.js";
import { backupRoutes } from "./http.js";
import { KEYS, PLAN_DEFAULT, type Metadata } from "./plan.js";
import { BackupError, memorySettings, type Actor, type AdminNotice } from "./ports.js";
import { folderSource, sqliteSource, type BackupSource } from "./sources.js";

const ADMIN: Actor = { id: "a1", email: "sam@example.org", role: "admin" };
const BERLIN = "Europe/Berlin";

export async function setup(
  o: {
    now?: () => number;
    maintenance?: () => boolean;
    key?: Buffer | null;
    sheet?: boolean;
    extra?: BackupSource[];
  } = {},
) {
  const root = await mkdtemp(join(tmpdir(), "basis-backup-"));
  const dbPath = join(root, "data", "app.db");
  const files = join(root, "data", "files");
  await mkdir(join(files, "ab"), { recursive: true });
  await writeFile(join(files, "ab", "abcdef"), "Content of a document");
  await writeFile(join(files, "logo"), "LOGO");
  await writeFile(join(files, "ab", "half.123.tmp"), "half written");
  let db: DatabaseSync | null = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT); PRAGMA journal_mode = WAL;");
  db.exec("INSERT INTO notes (title) VALUES ('first'), ('second')");
  const settings = memorySettings();
  const notices: AdminNotice[] = [];
  const events: string[] = [];
  let key: Buffer | null = o.key === undefined ? randomBytes(32) : o.key;
  const maintenance: boolean[] = [];
  let maintenanceOn = false;
  const restored: string[] = [];
  const backups = new Backups({
    folder: join(root, "backups"),
    sources: [
      sqliteSource({
        path: dbPath,
        countTables: ["notes"],
        close: () => {
          db?.close();
          db = null;
        },
        reopen: () => {
          db = new DatabaseSync(dbPath);
        },
      }),
      folderSource({ path: files }),
      ...(o.extra ?? []),
    ],
    settings,
    backupKey: async () => key,
    emergencySheetDownloaded: async () => o.sheet ?? true,
    maintenanceActive: () => o.maintenance?.() ?? maintenanceOn,
    setMaintenance: async (on) => {
      maintenanceOn = on;
      maintenance.push(on);
    },
    notifyAdmins: async (n) => {
      notices.push(n);
    },
    versions: async () => ({ app: "1.2.0" }),
    log: { record: (e) => void events.push(e.action) },
    ...(o.now ? { clock: o.now } : {}),
    timeZone: BERLIN,
    afterRestore: (s) => void restored.push(s.backup),
  });
  return {
    root,
    backups,
    settings,
    notices,
    events,
    maintenance,
    restored,
    files,
    dbPath,
    db: () => db!,
    setKey: (k: Buffer | null) => {
      key = k;
    },
    key: () => key!,
  };
}

const waitIdle = async (b: Backups) => {
  while (b.running() || b.restorer.busy()) await new Promise((r) => setTimeout(r, 5));
};

describe("Backups", () => {
  it("creates an encrypted backup with readable metadata: database and all files", async () => {
    const t = await setup();
    const { finished } = await t.backups.create("manual", ADMIN, { reason: "Before tidying up" });
    const m = (await finished)!;
    expect(m, JSON.stringify(t.backups.currentRun())).toBeTruthy();
    expect(m.kind).toBe("manual");
    expect(m.reason).toBe("Before tidying up");
    expect(m.startedBy).toBe("person");
    expect(m.versions).toMatchObject({ app: "1.2.0", node: process.versions.node });
    expect(m.sources.map((s) => [s.name, s.counts])).toEqual([
      ["database", { notes: 2, items: 1 }],
      ["files", { files: 2, items: 2 }],
    ]);
    const names = (await readdir(t.backups.folder)).filter((n) => !n.startsWith(".")).sort();
    expect(names).toHaveLength(2);
    const json = JSON.parse(
      await readFile(
        join(
          t.backups.folder,
          names.find((n) => n.endsWith(".json"))!,
        ),
        "utf8",
      ),
    ) as Metadata;
    expect(json.sha256).toBe(m.sha256);
    expect(JSON.stringify(json)).not.toContain("@");
    expect(JSON.stringify(json)).not.toContain(t.key().toString("base64url"));

    const paths: string[] = [];
    for await (const e of readArchive(join(t.backups.folder, m.file), deriveKey(t.key()))) {
      const d = await collect(e.data);
      if (e.kind === "D")
        paths.push(`${e.head.source}:${e.head.path}${e.head.source === "files" ? `=${d}` : ""}`);
    }
    expect(paths).toEqual([
      "database:database.sqlite",
      "files:ab/abcdef=Content of a document",
      "files:logo=LOGO",
    ]);
    expect(t.events).toContain("backup.started");
    expect(t.events).toContain("backup.finished");

    // List, check, change the reason, CLI
    const list = await t.backups.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.metadata?.kind).toBe("manual");
    expect((await checkBackup(t.backups, list[0]!.name)).result).toMatchObject({
      ok: true,
      checksum: "ok",
      decrypt: "ok",
    });
    expect(await t.backups.setReason(list[0]!.name, "Kept for the tax office", ADMIN)).toBe(
      "Kept for the tax office",
    );
    expect((await listBackups(t.backups))[0]).toMatchObject({
      reason: "Kept for the tax office",
      kind: "manual",
    });
    const file = join(t.backups.folder, m.file);
    const b = await readFile(file);
    b[b.length - 1]! ^= 1;
    await writeFile(file, b);
    const changed = await checkBackup(t.backups, list[0]!.name);
    expect(changed.result).toMatchObject({ ok: false, checksum: "changed", decrypt: "skipped" });
    expect((await t.backups.list())[0]!.check?.ok).toBe(false);
  });

  it("no backup without a key, none with too little space; a failure is reported once", async () => {
    const t = await setup({ key: null });
    await expect(t.backups.create("manual", ADMIN)).rejects.toMatchObject({
      status: 409,
      key: "error.noKey",
    });
    const u = await setup();
    await u.settings.set(KEYS.plan, { ...PLAN_DEFAULT, minimumFreeGB: 100_000 });
    await expect(u.backups.create("manual", ADMIN)).rejects.toMatchObject({
      status: 507,
      key: "error.tooLittleSpace",
    });
    expect((await u.backups.status()).failure?.reason.key).toBe("error.tooLittleSpace");
    await u.backups.notify();
    await u.backups.notify();
    expect(u.notices.map((n) => n.kind)).toEqual(["backup-failed"]);
    expect(u.notices[0]!.subject.de).toBe("Sicherung fehlgeschlagen");
    await expect(
      u.backups.create("manual", ADMIN, { reason: "x".repeat(81) }),
    ).rejects.toBeInstanceOf(BackupError);
  });

  it("a failing source leaves no half files and fails the run", async () => {
    const broken: BackupSource = {
      name: "broken",
      size: async () => 0,
      dump: async () => ({
        items: (async function* () {
          yield { path: "a", data: Buffer.from("x") };
          throw new Error("Database gone");
        })(),
      }),
      restore: async () => ({ undo: async () => {}, commit: async () => null }),
    };
    const t = await setup({ extra: [broken] });
    const r = await startBackup(t.backups);
    expect(r.ok).toBe(false);
    expect(r.error?.values?.message).toBe("Database gone");
    expect((await readdir(t.backups.folder)).filter((n) => !n.startsWith(".tmp"))).toEqual([]);
    expect(t.backups.running()).toBe(false);
  });

  it("deletes several at once, exactly these, and lists what failed", async () => {
    let now = Date.parse("2026-11-01T01:00:00Z");
    const t = await setup({ now: () => now });
    const names: string[] = [];
    for (const at of ["2026-11-01T01:00:00Z", "2026-11-02T01:00:00Z", "2026-11-02T09:00:00Z"]) {
      now = Date.parse(at);
      names.push(
        (await (await t.backups.create("manual", ADMIN)).finished)!.file.replace(/\.backup$/, ""),
      );
    }
    expect(names[0]).toBe("2026-11-01_0200-manual");
    const r = await t.backups.remove([names[0], names[1], "2026-01-01_0000-manual", "../x"], ADMIN);
    expect(r.deleted).toEqual([names[0], names[1]]);
    expect(r.failed.map((f) => f.error.key)).toEqual(["error.notFound", "error.invalidName"]);
    expect((await t.backups.list()).map((x) => x.name)).toEqual([names[2]]);
    await expect(t.backups.remove([], ADMIN)).rejects.toMatchObject({ key: "error.namesList" });
  });

  it("schedule: only after the emergency sheet, paused in maintenance, once a day, retention, notices", async () => {
    let now = Date.parse("2026-10-29T00:30:00Z"); // 01:30 in Berlin
    let paused = false;
    let sheet = false;
    const t = await setup({ now: () => now, maintenance: () => paused });
    (
      t.backups.options as { emergencySheetDownloaded: () => Promise<boolean> }
    ).emergencySheetDownloaded = async () => sheet;
    await expect(t.backups.savePlan({ active: true }, ADMIN)).rejects.toMatchObject({
      key: "error.emergencySheetFirst",
    });
    sheet = true;
    await t.backups.savePlan(
      { active: true, time: "02:00", retention: { daily: 2, weekly: 0, monthly: 0 } },
      ADMIN,
    );
    await expect(t.backups.savePlan({ keepOnlyNewest: true }, ADMIN)).rejects.toMatchObject({
      key: "error.keepOnlyNewestWithoutOffsite",
    });
    expect(await t.backups.tick()).toBe("nothing"); // not yet 02:00
    now = Date.parse("2026-10-29T01:05:00Z");
    paused = true;
    expect(await t.backups.tick()).toBe("nothing");
    paused = false;
    expect(await t.backups.tick()).toBe("started");
    await waitIdle(t.backups);
    expect(await t.backups.tick()).toBe("nothing"); // once a day
    for (const at of ["2026-10-30T01:05:00Z", "2026-10-31T01:05:00Z"]) {
      now = Date.parse(at);
      expect(await t.backups.tick()).toBe("started");
      await waitIdle(t.backups);
    }
    const list = await t.backups.list();
    expect(list.map((x) => x.metadata?.start.slice(0, 10))).toEqual(["2026-10-31", "2026-10-30"]);
    expect(list[0]!.metadata?.caughtUp).toBeUndefined();
    expect(t.notices).toEqual([]);
    // Four days later without a backup (time set to 23:59): one notice.
    await t.backups.savePlan({ time: "23:59" }, ADMIN);
    now = Date.parse("2026-11-04T10:00:00Z");
    await t.backups.tick();
    await t.backups.tick();
    expect(t.notices.map((n) => n.kind)).toEqual(["backup-too-old"]);
    const s = await t.backups.storage();
    expect(s.count).toBe(2);
    expect(s.projection.count).toBe(2);
    expect(s.sources.files).toBe("Content of a document".length + 4);
  });

  it("a caught-up backup is marked; catching up is skipped after a recent backup", async () => {
    let now = Date.parse("2026-10-29T09:00:00Z");
    const t = await setup({ now: () => now });
    await t.backups.savePlan({ active: true, time: "02:00" }, ADMIN);
    await t.settings.set(KEYS.lastAuto, "2026-10-28");
    await (
      await t.backups.create("manual", ADMIN)
    ).finished;
    now += 10 * 60_000;
    expect(await t.backups.tick()).toBe("nothing");
    expect(await t.settings.get(KEYS.lastAuto)).toBe("2026-10-29");
    now = Date.parse("2026-10-30T09:00:00Z");
    expect(await t.backups.tick()).toBe("started");
    await waitIdle(t.backups);
    expect((await t.backups.list())[0]!.metadata).toMatchObject({
      kind: "automatic",
      caughtUp: true,
    });
  });

  it("start() and stop() drive the scheduler with a clock", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const t = await setup();
      const tick = vi.spyOn(t.backups, "tick").mockResolvedValue("nothing");
      t.backups.start(60_000);
      vi.advanceTimersByTime(3 * 60_000);
      expect(tick).toHaveBeenCalledTimes(3);
      t.backups.stop();
      vi.advanceTimersByTime(3 * 60_000);
      expect(tick).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("new installation: on by default after the emergency sheet, first backup and test right away", async () => {
    const t = await setup({ sheet: false });
    expect(await t.backups.enableForNewInstallation(ADMIN)).toBe(false);
    const u = await setup();
    expect(await u.backups.enableForNewInstallation(ADMIN)).toBe(true);
    expect(await u.backups.plan()).toMatchObject({
      active: true,
      time: "02:00",
      retention: { monthly: 3 },
    });
    await new Promise((r) => setTimeout(r, 20));
    await waitIdle(u.backups);
    await new Promise((r) => setTimeout(r, 20));
    await waitIdle(u.backups);
    expect((await u.backups.status()).test.light).toBe("green");
    expect(await u.backups.enableForNewInstallation(ADMIN)).toBe(false);
  });

  it("warns when the backup folder is on the same disk as the data", async () => {
    const t = await setup();
    const l = await t.backups.location();
    expect(l.sameDisk).toBe(true);
    expect(l.sources.map((s) => s.name)).toEqual(["database", "files"]);
  });
});

describe("Restore and test restore", () => {
  it("test restore: green, then yellow after 8 days, red with an admin notice when it fails", async () => {
    let now = Date.parse("2026-11-01T03:00:00Z");
    const t = await setup({ now: () => now });
    expect((await t.backups.testLight(false)).light).toBeNull();
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    expect((await t.backups.testLight(true)).light).toBe("yellow");
    // Sunday 04:00 Berlin
    now = Date.parse("2026-11-01T03:05:00Z");
    expect(await t.backups.restorer.tick()).toBe("started");
    await waitIdle(t.backups);
    expect(t.backups.restorer.currentRun()).toMatchObject({ kind: "test", status: "done" });
    expect((await t.backups.status()).test.light).toBe("green");
    expect((await t.backups.list())[0]!.test?.ok).toBe(true);
    expect(await readdir(t.backups.folder)).not.toContain(expect.stringMatching(/^\.restore-/));
    now += 9 * 24 * 3600_000;
    expect((await t.backups.status()).test.light).toBe("yellow");
    // Break the archive (keep the checksum away): the test fails.
    await rm(join(t.backups.folder, m.file.replace(/\.backup$/, ".json")));
    const b = await readFile(join(t.backups.folder, m.file));
    b[b.length - 30]! ^= 1;
    await writeFile(join(t.backups.folder, m.file), b);
    const { finished } = await t.backups.restorer.startTest(null, ADMIN);
    expect(await finished).toBe(false);
    expect((await t.backups.status()).test.light).toBe("red");
    expect(t.notices.map((n) => n.kind)).toEqual(["test-restore-failed"]);
  });

  it("restores on the running system: backup first, maintenance on and off, data back, details kept", async () => {
    const t = await setup();
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    const name = m.file.replace(/\.backup$/, "");
    // Change the data after the backup.
    t.db().exec("DELETE FROM notes; INSERT INTO notes (title) VALUES ('later')");
    await writeFile(join(t.files, "logo"), "NEW LOGO");
    await writeFile(join(t.files, "added"), "added later");
    await t.settings.set(KEYS.testLast, {
      name: "x",
      at: "2026-01-01T00:00:00.000Z",
      ok: true,
      info: "",
    });
    await expect(t.backups.restorer.restore({ name }, ADMIN)).rejects.toMatchObject({
      key: "restore.confirm",
    });
    const { finished } = await t.backups.restorer.restore({ name, confirmed: true }, ADMIN);
    expect(await finished, JSON.stringify(t.backups.restorer.currentRun())).toBe(true);
    const run = t.backups.restorer.currentRun()!;
    expect(run.steps.map((s) => `${s.name}:${s.status}`)).toEqual([
      "before:ok",
      "checksum:ok",
      "decrypt:ok",
      "verify:ok",
      "switch:ok",
    ]);
    expect(t.maintenance).toEqual([true, false]);
    expect(t.restored).toEqual([name]);
    const rows = t.db().prepare("SELECT title FROM notes ORDER BY id").all() as Array<{
      title: string;
    }>;
    expect(rows.map((r) => r.title)).toEqual(["first", "second"]);
    expect(await readFile(join(t.files, "logo"), "utf8")).toBe("LOGO");
    expect(await readdir(t.files)).toEqual(["ab", "logo"]);
    // The backup before it is there; the previous state is not kept (a backup exists).
    const list = await t.backups.list();
    expect(list.map((x) => x.metadata?.kind).sort()).toEqual(["before-restore", "manual"]);
    expect(run.result?.kept).toEqual({});
    expect(
      (await readdir(join(t.root, "data"))).filter((n) => n.includes("before-restore")),
    ).toEqual([]);
    expect(await t.settings.get(KEYS.testLast)).toMatchObject({ name: "x" });
  });

  it("restores on a new machine from the archive alone with the key from the emergency sheet", async () => {
    const t = await setup();
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    const name = m.file.replace(/\.backup$/, "");
    const oldKey = t.key();
    await rm(join(t.backups.folder, `${name}.json`));
    t.setKey(randomBytes(32));
    t.db().exec("DELETE FROM notes");
    const c = await t.backups.restorer.compare(name);
    expect(c.needsKey).toBe(true);
    expect(c.notes.map((n) => n.key)).toContain("restore.onlyArchive");
    await expect(
      t.backups.restorer.restore({ name, key: "not a key" }, null, { fresh: true }),
    ).rejects.toMatchObject({
      key: "restore.problems",
    });
    const keyText = oldKey.toString("base64url");
    const c2 = await t.backups.restorer.compare(name, keyText);
    expect(c2.problems).toEqual([]);
    expect(c2.metadata?.sources.map((s) => s.name)).toEqual(["database", "files"]);
    const { finished } = await t.backups.restorer.restore({ name, key: keyText }, null, {
      fresh: true,
    });
    expect(await finished, JSON.stringify(t.backups.restorer.currentRun())).toBe(true);
    expect(t.maintenance).toEqual([]);
    expect(t.backups.restorer.currentRun()!.steps.map((s) => s.name)).not.toContain("before");
    expect((t.db().prepare("SELECT count(*) AS n FROM notes").get() as { n: number }).n).toBe(2);
  });

  it("a source failing while being put in place undoes the ones before; the old state stays", async () => {
    const failing: BackupSource = {
      name: "zz-last",
      size: async () => 1,
      dump: async () => ({
        items: (async function* () {
          yield { path: "x", data: Buffer.from("x") };
        })(),
      }),
      restore: async () => {
        throw new Error("disk full");
      },
    };
    const t = await setup({ extra: [failing] });
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    t.db().exec("INSERT INTO notes (title) VALUES ('third')");
    const { finished } = await t.backups.restorer.restore(
      { name: m.file.replace(/\.backup$/, ""), confirmed: true, backupFirst: false },
      ADMIN,
    );
    expect(await finished).toBe(false);
    const run = t.backups.restorer.currentRun()!;
    expect(run.withoutBefore).toBe(true);
    expect(run.error?.values?.message).toBe("disk full");
    expect((t.db().prepare("SELECT count(*) AS n FROM notes").get() as { n: number }).n).toBe(3);
    expect(t.maintenance).toEqual([true, false]);
  });
});

describe("HTTP routes", () => {
  it("only for admins; overview, backup now, download with range, delete; texts in the request language", async () => {
    const t = await setup();
    let who: Actor | null = null;
    const routes = backupRoutes({ backups: t.backups, authenticate: async () => who });
    const req = (path: string, init: RequestInit = {}) =>
      routes.handle(new Request(`http://example.org${path}`, init));
    expect(await req("/api/other")).toBeUndefined();
    expect((await req("/api/backup"))!.status).toBe(401);
    who = { id: "u", email: "lea@example.org", role: "member" };
    const forbidden = await req("/api/backup", { headers: { "accept-language": "de-DE" } });
    expect(forbidden!.status).toBe(403);
    expect(((await forbidden!.json()) as { error: { text: string } }).error.text).toBe(
      "Das darf nur ein Admin.",
    );
    who = ADMIN;
    const started = await req("/api/backup/now", {
      method: "POST",
      body: JSON.stringify({ reason: "Test" }),
    });
    expect(started!.status).toBe(202);
    await waitIdle(t.backups);
    const overview = (await (await req("/api/backup"))!.json()) as {
      list: Array<{ name: string; bytes: number; metadata: { sha256: string } }>;
      status: { test: { light: string } };
    };
    expect(overview.list).toHaveLength(1);
    const { name, bytes } = overview.list[0]!;
    const whole = await req(`/api/backup/${name}/file`);
    expect(whole!.status).toBe(200);
    expect(whole!.headers.get("etag")).toBe(`"${overview.list[0]!.metadata.sha256}"`);
    expect(Buffer.from(await whole!.arrayBuffer()).length).toBe(bytes);
    const part = await req(`/api/backup/${name}/file`, { headers: { range: "bytes=0-15" } });
    expect(part!.status).toBe(206);
    expect(Buffer.from(await part!.arrayBuffer()).toString("latin1")).toBe("BASIS-BACKUP v1\n");
    const bad = await req(`/api/backup/nope/reason`, {
      method: "PUT",
      body: JSON.stringify({ reason: "x" }),
      headers: { "accept-language": "de" },
    });
    expect(bad!.status).toBe(404);
    expect(((await bad!.json()) as { error: { text: string } }).error.text).toBe(
      "Zu dieser Sicherung fehlen die Metadaten.",
    );
    const del = await req("/api/backup/delete", {
      method: "POST",
      body: JSON.stringify({ names: [name] }),
    });
    expect(await del!.json()).toEqual({ deleted: [name], failed: [] });
    expect(t.events).toContain("backup.downloaded");
  });

  it("downloads only after a fresh sign-in when the app asks for it, as in Ablago", async () => {
    const t = await setup();
    let fresh = false;
    const routes = backupRoutes({
      backups: t.backups,
      authenticate: async () => ADMIN,
      fresh: () => fresh,
    });
    const req = (path: string, init: RequestInit = {}) =>
      routes.handle(new Request(`http://example.org${path}`, init));
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    const path = `/api/backup/${encodeURIComponent(m.file.replace(/\.backup$/, ""))}/file`;

    const link = await req(path);
    expect(link!.status).toBe(303);
    expect(link!.headers.get("location")).toBe(`/signin/fresh?next=${encodeURIComponent(path)}`);
    const head = await req(path, { method: "HEAD" });
    expect(head!.status).toBe(403);
    const asked = await req(path, { headers: { accept: "application/json" } });
    expect(asked!.status).toBe(403);
    expect(await asked!.json()).toMatchObject({ error: { key: "error.freshSignIn" } });
    expect(t.events).not.toContain("backup.downloaded");

    fresh = true;
    const ok = await req(path, { method: "HEAD" });
    expect(ok!.status).toBe(200);
    expect(Number(ok!.headers.get("content-length"))).toBeGreaterThan(0);
    expect(t.events).not.toContain("backup.downloaded");
    const file = await req(path);
    expect(file!.status).toBe(200);
    await file!.arrayBuffer();
    expect(t.events).toContain("backup.downloaded");
  });

  it("uploads a downloaded backup back into the folder; it restores on a new machine (#204)", async () => {
    const t = await setup();
    const routes = backupRoutes({ backups: t.backups, authenticate: async () => ADMIN });
    const req = (path: string, init: RequestInit = {}) =>
      routes.handle(new Request(`http://example.org${path}`, init));
    const m = (await (await t.backups.create("manual", ADMIN)).finished)!;
    const name = m.file.replace(/\.backup$/, "");
    const archive = await readFile(join(t.backups.folder, m.file));
    // A new machine: empty backup folder, another key.
    const oldKey = t.key();
    await rm(t.backups.folder, { recursive: true, force: true });
    t.setKey(randomBytes(32));
    t.db().exec("DELETE FROM notes");

    const notBackup = await req("/api/backup/upload/notes.backup", {
      method: "PUT",
      body: "just some text",
    });
    expect(notBackup!.status).toBe(422);
    expect((await readdir(t.backups.folder)).filter((f) => !f.startsWith("."))).toEqual([]);
    expect((await readdir(t.backups.folder)).filter((f) => f.endsWith(".upload"))).toEqual([]);
    expect(
      (await req("/api/backup/upload/notes.zip", { method: "PUT", body: archive }))!.status,
    ).toBe(422);

    const up = await req(`/api/backup/upload/${m.file}`, { method: "PUT", body: archive });
    expect(up!.status).toBe(201);
    const entry = (await up!.json()) as { name: string; metadata: unknown; fingerprint: string };
    expect(entry).toMatchObject({ name, metadata: null, fingerprint: m.encryption.fingerprint });
    expect(
      (await req(`/api/backup/upload/${m.file}`, { method: "PUT", body: archive }))!.status,
    ).toBe(409);
    expect(t.events).toContain("backup.uploaded");

    const keyText = oldKey.toString("base64url");
    const { finished } = await t.backups.restorer.restore({ name, key: keyText }, null, {
      fresh: true,
    });
    expect(await finished).toBe(true);
    expect((t.db().prepare("SELECT count(*) AS n FROM notes").get() as { n: number }).n).toBe(2);
  });
});
