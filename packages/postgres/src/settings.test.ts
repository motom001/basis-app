import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkConnection,
  ConnectionFile,
  type ConnectionSettings,
  createDatabase,
  explainError,
  invalidFields,
  sameConnection,
  settingsFromUrl,
  urlFromSettings,
} from "./settings.js";
import { dropDatabase, server } from "../test/database.js";

// From Ablago (motom001/dms), path server/test/einrichtung.test.ts.
const pantry: ConnectionSettings = {
  host: "db",
  port: 5432,
  database: "pantry",
  user: "pantry",
  password: "p@ss/w:rd",
};

describe("connection settings", () => {
  it("go into an address and back, special characters included", () => {
    expect(settingsFromUrl(urlFromSettings(pantry))).toEqual(pantry);
    expect(urlFromSettings({ ...pantry, host: "::1", password: "" })).toBe(
      "postgres://pantry@[::1]:5432/pantry",
    );
    expect(urlFromSettings(pantry, "postgres")).toMatch(/\/postgres$/u);
    expect(settingsFromUrl("postgresql://a@db")).toMatchObject({ database: "postgres" });
    for (const wrong of [undefined, "", "broken", "mysql://a:b@c/d"])
      expect(settingsFromUrl(wrong)).toBeNull();
  });

  it("are the same only when every part is", () => {
    expect(sameConnection(pantry, { ...pantry })).toBe(true);
    expect(sameConnection(pantry, { ...pantry, password: "other" })).toBe(false);
  });

  it("name the fields that cannot be right", () => {
    expect(invalidFields(pantry)).toEqual([]);
    const wrong = { host: "a b", port: 99_999, database: "", user: "", password: "" };
    expect(invalidFields(wrong)).toEqual(["host", "port", "database", "user"]);
  });

  it.each([
    ["ENOTFOUND", "unknown-host"],
    ["ECONNREFUSED", "no-answer"],
    ["CONNECT_TIMEOUT", "no-answer"],
    ["28P01", "password"],
    ["28000", "not-allowed"],
    ["3D000", "no-database"],
    ["XX000", "other"],
  ])("explain %s as %s", (code, problem) => {
    expect(explainError({ code, message: "m" })).toEqual({
      problem,
      message: "m",
      technical: `${code}: m`,
    });
  });
});

describe("ConnectionFile", () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "basis-file-"));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it("keeps the settings, readable only by the owner, and leaves nothing behind", async () => {
    const file = new ConnectionFile({ path: join(folder, "database.json") });
    expect(await file.read()).toBeNull();
    await file.write(pantry);
    expect(await file.read()).toEqual({ settings: pantry, extra: {} });
    if (process.platform !== "win32") expect((await stat(file.path)).mode & 0o777).toBe(0o600);
    expect(await readdir(folder)).toEqual(["database.json"]);
  });

  it("reads and writes the file an app already has", async () => {
    const file = new ConnectionFile({
      path: join(folder, "datenbank.json"),
      fields: { database: "datenbank", user: "benutzer", password: "passwort" },
      extra: ["mandant"],
    });
    const { host, port, database: datenbank, user: benutzer, password: passwort } = pantry;
    const content = { host, port, datenbank, benutzer, passwort, mandant: "m1" };
    await writeFile(file.path, JSON.stringify(content));
    const stored = await file.read();
    expect(stored).toEqual({ settings: pantry, extra: { mandant: "m1" } });
    await file.write(pantry, stored?.extra);
    expect(await readFile(file.path, "utf8")).toBe(`${JSON.stringify(content, null, 2)}\n`);
    await file.write(pantry);
    expect((await file.read())?.extra).toEqual({});
  });

  it("says when the file is incomplete, without its content", async () => {
    const file = new ConnectionFile({ path: join(folder, "database.json") });
    await writeFile(file.path, JSON.stringify({ host: "db", password: "secret" }));
    const error = await file.read().catch((e: Error) => e.message);
    expect(error).toMatch(/is incomplete \(host, database, user\)/u);
    expect(error).not.toContain("secret");
  });
});

describe.skipIf(!server)("checkConnection", () => {
  const real = settingsFromUrl(server) ?? pantry;

  it("connects, tells the version and asks what the app wants to know", async () => {
    const check = await checkConnection(real, async (sql) => (await sql`SELECT 7 AS n`)[0]?.n);
    expect(check).toMatchObject({ ok: true, found: 7 });
    expect(check.ok && check.version).toMatch(/^\d+/u);
  });

  it("finds a missing database, may create it and then connects", async () => {
    const settings = { ...real, database: `basis_new_${process.pid}` };
    const nothing = async () => null;
    try {
      expect(await checkConnection(settings, nothing)).toMatchObject({
        ok: false,
        problem: "no-database",
        canCreate: true,
      });
      await createDatabase(settings);
      expect(await checkConnection(settings, nothing)).toMatchObject({ ok: true });
    } finally {
      await dropDatabase(settings.database);
    }
  });

  it("tells when nothing answers", async () => {
    const check = await checkConnection({ ...real, host: "127.0.0.1", port: 1 }, async () => 1);
    expect(check).toMatchObject({ ok: false, problem: "no-answer" });
  });

  it("refuses a name that could be more than a name", async () => {
    await expect(createDatabase({ ...real, database: 'a"; DROP' })).rejects.toThrow("only hold");
  });
});
