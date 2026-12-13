import { randomBytes } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Encryption } from "../encryption/encryption.js";
import { keyToText, readKeyFile } from "../encryption/key-file.js";
import { ENCRYPTION_KEYS, type Settings } from "../encryption/ports.js";
import { seal } from "../seal.js";
import { Backups } from "./backups.js";
import { fingerprint } from "./format.js";
import { backupRoutes } from "./http.js";
import { memorySettings, type Actor } from "./ports.js";
import { sqliteSource } from "./sources.js";

const ADMIN: Actor = { id: "a1", email: "sam@example.org", role: "admin" };
const TOKEN = "app.token";

/** One installation: a SQLite database (notes, settings, a secret), a secrets folder with the key, backups. */
async function machine(o: { key?: "create" | "none"; sheet?: boolean; notes?: string[] } = {}) {
  const root = await mkdtemp(join(tmpdir(), "basis-restore-key-"));
  await mkdir(join(root, "data"), { recursive: true });
  const dbPath = join(root, "data", "app.db");
  let db: DatabaseSync | null = new DatabaseSync(dbPath);
  db.exec(
    "CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT);" +
      "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);" +
      "CREATE TABLE secrets (ref TEXT PRIMARY KEY, value TEXT);",
  );
  for (const n of o.notes ?? ["first", "second"])
    db.prepare("INSERT INTO notes (title) VALUES (?)").run(n);
  const open = () => (db ??= new DatabaseSync(dbPath));
  const settings: Settings = {
    async get<T>(key: string) {
      const row = open().prepare("SELECT value FROM settings WHERE key = ?").get(key) as
        { value: string } | undefined;
      return row ? (JSON.parse(row.value) as T) : null;
    },
    async set(key, value) {
      if (value === null || value === undefined)
        open().prepare("DELETE FROM settings WHERE key = ?").run(key);
      else
        open()
          .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)")
          .run(key, JSON.stringify(value));
    },
  };
  const secrets = join(root, "secrets");
  const encryption = new Encryption({
    folder: secrets,
    settings,
    createOnFirstStart: o.key !== "none",
  });
  encryption.register({
    id: TOKEN,
    label: { en: "App token", de: "App-Token" },
    purpose: TOKEN,
    async list() {
      return (
        open().prepare("SELECT ref, value FROM secrets").all() as Array<{
          ref: string;
          value: string;
        }>
      ).map((r) => ({ ref: r.ref, value: r.value }));
    },
    async replace(updates) {
      for (const u of updates)
        open()
          .prepare("UPDATE secrets SET value = ? WHERE ref = ? AND value = ?")
          .run(u.value, u.ref, u.before);
    },
  });
  await encryption.load();
  if (o.sheet !== false && encryption.ready)
    await encryption.sheet({ id: null, name: "Sam" }, "en");
  const events: string[] = [];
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
          open();
        },
      }),
    ],
    settings: memorySettings(),
    backupKey: () => encryption.backupKey(),
    emergencySheetDownloaded: () => encryption.emergencySheetDownloaded(),
    log: { record: (e) => void events.push(e.action) },
    keys: encryption,
  });
  const notes = () =>
    (open().prepare("SELECT title FROM notes ORDER BY id").all() as Array<{ title: string }>).map(
      (r) => r.title,
    );
  const secret = () =>
    (open().prepare("SELECT value FROM secrets WHERE ref = 'r1'").get() as { value: string }).value;
  return { root, backups, encryption, settings, events, notes, secret, db: open };
}

type Machine = Awaited<ReturnType<typeof machine>>;

/** A backup on machine `from` with a secret in it, copied to the backup folder of `to`. */
async function backupOn(from: Machine, to?: Machine): Promise<string> {
  from
    .db()
    .prepare("INSERT INTO secrets (ref, value) VALUES ('r1', ?)")
    .run(from.encryption.seal(TOKEN, "s3cret-token"));
  const m = (await (await from.backups.create("manual", ADMIN)).finished)!;
  expect(m).not.toBeNull();
  const name = m.file.replace(/\.backup$/, "");
  if (to) {
    await mkdir(to.backups.folder, { recursive: true });
    for (const f of [`${name}.backup`, `${name}.json`])
      await copyFile(join(from.backups.folder, f), join(to.backups.folder, f));
  }
  return name;
}

const keyText = (m: Machine) =>
  keyToText(Buffer.from(m.encryption.key))
    .replace(/(.{4})/g, "$1 ")
    .trim();
const keyFile = (m: Machine) => readKeyFile(m.encryption.file);

describe("Restore with the key from the emergency sheet (#202)", () => {
  it("key A on a store with key B: refused without the sheet key, nothing changed", async () => {
    const a = await machine();
    const b = await machine({ notes: ["only on B"] });
    const name = await backupOn(a, b);
    const before = await keyFile(b);
    const c = await b.backups.restorer.compare(name);
    expect(c.needsKey).toBe(true);
    await expect(
      b.backups.restorer.restore({ name, confirmed: true }, ADMIN),
    ).rejects.toMatchObject({ key: "restore.keyNeeded", extra: { needsKey: true } });
    expect(b.notes()).toEqual(["only on B"]);
    expect((await keyFile(b))!.equals(before!)).toBe(true);
    expect(b.backups.restorer.busy()).toBe(false);
  });

  it("key A on a store with key B: re-encrypts every value to B by default", async () => {
    const a = await machine();
    const b = await machine({ notes: ["only on B"] });
    const name = await backupOn(a, b);
    const fpA = a.encryption.fingerprint!;
    const fpB = b.encryption.fingerprint!;
    const check = await b.backups.restorer.checkKey(name, keyText(a));
    expect(check).toMatchObject({
      fingerprint: fpA,
      checkWord: true,
      note: { key: "restore.keyFits" },
    });
    const { run, finished } = await b.backups.restorer.restore(
      { name, key: keyText(a), confirmed: true, backupFirst: false },
      ADMIN,
    );
    expect(run.steps.map((s) => s.name)).toContain("key");
    expect(await finished, JSON.stringify(b.backups.restorer.currentRun())).toBe(true);
    const done = b.backups.restorer.currentRun()!;
    expect(done.steps.find((s) => s.name === "key")).toMatchObject({
      status: "ok",
      info: { key: "restore.allReadable" },
    });
    expect(done.result!.encryption).toMatchObject({
      choice: "reencrypted",
      fingerprint: fpB,
      checkWord: true,
      resealed: 1,
      readable: true,
      previousKeyFile: null,
    });
    expect(done.result!.encryption!.kinds).toEqual([
      expect.objectContaining({
        id: TOKEN,
        label: { en: "App token", de: "App-Token" },
        count: 1,
        unreadable: 0,
      }),
    ]);
    expect(b.notes()).toEqual(["first", "second"]);
    // The key file is still B; the restored secret is sealed with B now.
    expect(fingerprint((await keyFile(b))!)).toBe(fpB);
    expect(b.encryption.openText(TOKEN, b.secret())).toBe("s3cret-token");
    const status = await b.encryption.status("en");
    expect(status).toMatchObject({ state: "ready", checkWord: true, changeInterrupted: false });
    expect(status.issues).toEqual([]);
    expect(await readdir(join(b.root, "secrets"))).toEqual(["server.key"]);
  });

  it("the admin may put the sheet key in place instead; the previous key file is kept", async () => {
    const a = await machine();
    const b = await machine();
    const name = await backupOn(a, b);
    const keyB = await keyFile(b);
    await expect(
      b.backups.restorer.restore(
        { name, key: keyText(a), confirmed: true, keyChoice: "maybe" },
        ADMIN,
      ),
    ).rejects.toMatchObject({ key: "restore.keyChoiceInvalid" });
    const { finished } = await b.backups.restorer.restore(
      { name, key: keyText(a), confirmed: true, backupFirst: false, keyChoice: "adopt" },
      ADMIN,
    );
    expect(await finished).toBe(true);
    const out = b.backups.restorer.currentRun()!.result!.encryption!;
    expect(out).toMatchObject({
      choice: "adopted",
      fingerprint: a.encryption.fingerprint,
      readable: true,
    });
    expect(fingerprint((await keyFile(b))!)).toBe(a.encryption.fingerprint);
    expect((await readKeyFile(out.previousKeyFile!))!.equals(keyB!)).toBe(true);
    expect(b.encryption.openText(TOKEN, b.secret())).toBe("s3cret-token");
  });

  it("a key nobody wrote down (no sheet for it) is replaced by the sheet key by default", async () => {
    const a = await machine();
    const b = await machine({ sheet: false });
    const name = await backupOn(a, b);
    const { finished } = await b.backups.restorer.restore(
      { name, key: keyText(a), confirmed: true, backupFirst: false },
      ADMIN,
    );
    expect(await finished).toBe(true);
    expect(b.backups.restorer.currentRun()!.result!.encryption!.choice).toBe("adopted");
  });

  it("fresh machine without a key file: restores by entering the key and puts it in place", async () => {
    const a = await machine();
    const fresh = await machine({ key: "none", notes: [] });
    expect(fresh.encryption.state).toBe("missing");
    const name = await backupOn(a, fresh);
    await expect(
      fresh.backups.restorer.restore({ name, key: keyText(a), keyChoice: "reencrypt" }, null, {
        fresh: true,
      }),
    ).rejects.toMatchObject({ key: "restore.noKeyToReencrypt" });
    const { finished } = await fresh.backups.restorer.restore({ name, key: keyText(a) }, null, {
      fresh: true,
    });
    expect(await finished, JSON.stringify(fresh.backups.restorer.currentRun())).toBe(true);
    const out = fresh.backups.restorer.currentRun()!.result!.encryption!;
    expect(out).toMatchObject({
      choice: "adopted",
      readable: true,
      checkWord: true,
      previousKeyFile: null,
    });
    expect(fingerprint((await keyFile(fresh))!)).toBe(a.encryption.fingerprint);
    expect(fresh.encryption.state).toBe("ready");
    expect(fresh.encryption.openText(TOKEN, fresh.secret())).toBe("s3cret-token");
    expect(fresh.notes()).toEqual(["first", "second"]);
  });

  it("wrong key, wrong form or a check word that does not fit: clear refusal, nothing changed", async () => {
    const a = await machine();
    const b = await machine({ notes: ["only on B"] });
    const name = await backupOn(a, b);
    const keyB = await keyFile(b);
    const other = keyToText(randomBytes(32));
    for (const [key, refusal] of [
      [other, "restore.keyMismatch"],
      ["not a key", "restore.keyInvalid"],
    ] as const) {
      await expect(b.backups.restorer.checkKey(name, key)).rejects.toMatchObject({ key: refusal });
      await expect(
        b.backups.restorer.restore({ name, key, confirmed: true }, ADMIN),
      ).rejects.toMatchObject({ key: "restore.problems" });
    }
    expect(b.notes()).toEqual(["only on B"]);
    expect((await keyFile(b))!.equals(keyB!)).toBe(true);

    // A backup whose check word was sealed with another key: the fingerprint fits, the check word does not.
    const c = await machine();
    await c.settings.set(
      ENCRYPTION_KEYS.checkWord,
      seal(randomBytes(32), "encryption.check-word", Buffer.from("basis-app")),
    );
    const name2 = await backupOn(c, b);
    await expect(b.backups.restorer.checkKey(name2, keyText(c))).rejects.toMatchObject({
      key: "restore.checkWordWrong",
    });
    await expect(
      b.backups.restorer.restore({ name: name2, key: keyText(c), confirmed: true }, ADMIN),
    ).rejects.toMatchObject({ key: "restore.checkWordWrong" });
    expect(b.notes()).toEqual(["only on B"]);
    expect(b.events).not.toContain("backup.restore_started");
  });

  it("names the kinds that stay unreadable after the restore", async () => {
    const a = await machine();
    const b = await machine();
    a.db()
      .prepare("INSERT INTO secrets (ref, value) VALUES ('lost', ?)")
      .run(seal(randomBytes(32), TOKEN, Buffer.from("from a lost key")));
    const name = await backupOn(a, b);
    const { finished } = await b.backups.restorer.restore(
      { name, key: keyText(a), confirmed: true, backupFirst: false },
      ADMIN,
    );
    expect(await finished).toBe(true);
    const run = b.backups.restorer.currentRun()!;
    expect(run.result!.encryption).toMatchObject({ readable: false, resealed: 1 });
    expect(run.result!.encryption!.kinds[0]).toMatchObject({ id: TOKEN, unreadable: 1 });
    expect(run.steps.find((s) => s.name === "key")).toMatchObject({
      status: "note",
      info: { key: "restore.someUnreadable", values: { count: 1 } },
    });
  });

  it("routes: check-key and restore need a fresh sign-in when the app asks for it; texts in German", async () => {
    const a = await machine();
    const b = await machine();
    const name = await backupOn(a, b);
    let fresh = false;
    const routes = backupRoutes({
      backups: b.backups,
      authenticate: async () => ADMIN,
      fresh: () => fresh,
    });
    const post = (path: string, body: unknown) =>
      routes.handle(
        new Request(`http://example.org/api/backup/${path}`, {
          method: "POST",
          headers: { "accept-language": "de", "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    let r = (await post(`${name}/check-key`, { key: keyText(a) }))!;
    expect(r.status).toBe(403);
    expect(((await r.json()) as { error: { text: string } }).error.text).toContain("neu an");
    r = (await post(`${name}/restore`, { key: keyText(a), confirmed: true }))!;
    expect(r.status).toBe(403);
    fresh = true;
    r = (await post(`${name}/check-key`, { key: keyToText(randomBytes(32)) }))!;
    expect(r.status).toBe(422);
    expect(((await r.json()) as { error: { text: string } }).error.text).toContain("Fingerabdruck");
    r = (await post(`${name}/check-key`, { key: keyText(a) }))!;
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      checkWord: true,
      note: { key: "restore.keyFits", text: expect.stringContaining("Prüfwort lesbar") },
    });
  });
});
