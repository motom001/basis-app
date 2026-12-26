import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, MIGRATION_LOCK, NewerDatabaseError } from "./migrate.js";
import { type OwnDatabase, ownDatabase, server, until } from "../test/database.js";

// From Ablago (motom001/dms), path server/test/downgrade-sperre.test.ts, and more.
describe.skipIf(!server)("migrate", () => {
  let db: OwnDatabase;
  let folder: string;
  beforeEach(async () => {
    db = await ownDatabase();
    folder = await mkdtemp(join(tmpdir(), "basis-migrate-"));
  });
  afterEach(async () => {
    await db.end();
    await rm(folder, { recursive: true, force: true });
  });
  const file = (name: string, content: string) => writeFile(join(folder, name), content);
  const ran = async () =>
    (await db.sql`SELECT name FROM schema_migrations ORDER BY name`).map((r) => r.name);

  it("runs what is new in the order of the names, and nothing twice", async () => {
    await file("002_b.sql", "ALTER TABLE a ADD y int;");
    await file("001_a.sql", "CREATE TABLE a (x int);");
    await file("notes.md", "no migration");
    const steps: unknown[] = [];
    const done: string[] = [];
    const options = {
      folder,
      onStep: (...step: unknown[]) => steps.push(step),
      onDone: (name: string) => done.push(name),
    };
    await migrate(db.sql, options);
    expect(steps).toEqual([
      [1, 2, "001_a.sql"],
      [2, 2, "002_b.sql"],
    ]);
    expect(done).toEqual(["001_a.sql", "002_b.sql"]);
    await file("003_c.sql", "CREATE TABLE c (x int);");
    await migrate(db.sql, options);
    await migrate(db.sql, options);
    expect(steps).toHaveLength(3);
    expect(await ran()).toEqual(["001_a.sql", "002_b.sql", "003_c.sql"]);
  });

  it("leaves everything as it was when one fails", async () => {
    await file("001_a.sql", "CREATE TABLE a (x int);");
    await file("002_b.sql", "CREATE TABLE a (x int);");
    await expect(migrate(db.sql, { folder })).rejects.toThrow("already exists");
    const [row] = await db.sql`SELECT to_regclass('a') AS a, to_regclass('schema_migrations') AS s`;
    expect(row).toEqual({ a: null, s: null });
  });

  it("does not work on the database of a newer version", async () => {
    await file("001_a.sql", "CREATE TABLE a (x int);");
    await file("002_b.sql", "CREATE TABLE b (x int);");
    await migrate(db.sql, { folder });
    await rm(join(folder, "002_b.sql"));
    const error = await migrate(db.sql, { folder }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NewerDatabaseError);
    expect((error as NewerDatabaseError).unknown).toEqual(["002_b.sql"]);
    expect(await ran()).toEqual(["001_a.sql", "002_b.sql"]);
  });

  it("goes on with the table an app already has", async () => {
    await db.sql`CREATE TABLE schema_migrationen (name text PRIMARY KEY, ausgefuehrt timestamptz NOT NULL DEFAULT now())`;
    await db.sql`INSERT INTO schema_migrationen (name) VALUES ('001_a.sql')`;
    await file("001_a.sql", "SELECT broken;");
    await file("002_b.sql", "CREATE TABLE b (x int);");
    const table = { name: "schema_migrationen", file: "name", ranAt: "ausgefuehrt" };
    await migrate(db.sql, { folder, table });
    const rows = await db.sql`SELECT name, ausgefuehrt FROM schema_migrationen ORDER BY name`;
    expect(rows.map((r) => r.name)).toEqual(["001_a.sql", "002_b.sql"]);
    expect(rows[1]?.ausgefuehrt).toBeInstanceOf(Date);
  });

  it("waits while another process migrates, and says so", async () => {
    await file("001_a.sql", "CREATE TABLE a (x int);");
    const other = await db.sql.reserve();
    await other`SELECT pg_advisory_lock(${MIGRATION_LOCK})`;
    let waits = false;
    const running = migrate(db.sql, { folder, onWait: () => (waits = true) });
    await until(() => waits);
    await other`SELECT pg_advisory_unlock(${MIGRATION_LOCK})`;
    other.release();
    await running;
    expect(await ran()).toEqual(["001_a.sql"]);
  });
});
