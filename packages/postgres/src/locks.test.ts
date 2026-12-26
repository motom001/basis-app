import { connect } from "./client.js";
import { LockConnection, type LockOptions, ownLockSession, pooledLockSession } from "./locks.js";
import { type OwnDatabase, ownDatabase, server, sleep, until } from "../test/database.js";

// From Ablago (motom001/dms), paths server/test/pool-verklemmung.test.ts and mehrere-prozesse.test.ts.
describe.skipIf(!server)("LockConnection", () => {
  let db: OwnDatabase;
  const made: LockConnection[] = [];
  /** One per process of an app. */
  const locksOf = (options?: LockOptions) => {
    const locks = new LockConnection(ownLockSession(db.url, "basis locks"), options);
    made.push(locks);
    return locks;
  };
  beforeAll(async () => {
    db = await ownDatabase();
  });
  afterEach(async () => {
    for (const locks of made.splice(0)) await locks.end();
  });
  afterAll(() => db.end());

  const sessions = async () =>
    (
      await db.sql`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND application_name = 'basis locks'`
    )[0]?.n;

  it("gives a lock once, also within one process, and again after its release", async () => {
    const [a, b] = [locksOf(), locksOf()];
    const lock = await a.take({ space: 1 }, "packages");
    expect(lock?.valid).toBe(true);
    expect(await a.take({ space: 1 }, "packages")).toBeNull();
    expect(await b.take({ space: 1 }, "packages")).toBeNull();
    const both = await Promise.all([1, 2].map(() => b.take({ space: 2, name: "x" }, "x")));
    expect(both.filter(Boolean)).toHaveLength(1);
    expect((await b.take({ space: 2, name: "y" }, "y"))?.valid).toBe(true);
    await lock?.release();
    await lock?.release();
    expect(lock?.valid).toBe(false);
    expect(await b.take({ space: 1 }, "packages")).not.toBeNull();
  });

  it("does not block a small pool whose work needs connections itself", async () => {
    const sql = connect(db.url, { max: 2 });
    const locks = locksOf();
    try {
      await locks.alive({ space: 3, name: "app" }, "alive");
      const work = Array.from({ length: 12 }, async (_, i) => {
        const lock = await locks.take({ space: 4, name: `plan-${i}` }, `plan-${i}`);
        await Promise.all([sql`SELECT pg_sleep(0.02)`, sql`SELECT 1`]);
        await sql.begin((tx) => tx`SELECT pg_sleep(0.01)`);
        await lock?.release();
        return lock !== null;
      });
      expect(await Promise.all(work)).toEqual(work.map(() => true));
      expect(await sessions()).toBe(1);
      expect(locks.labels()).toEqual(["alive"]);
    } finally {
      await sql.end();
    }
  });

  it("closes when nothing is held", async () => {
    const locks = locksOf();
    const lock = await locks.take({ space: 5 }, "short");
    expect(locks.state()).toMatchObject({ open: true, losses: 0, held: [{ label: "short" }] });
    await lock?.release();
    expect(locks.state()).toMatchObject({ open: false, held: [] });
    await until(async () => (await sessions()) === 0);
  });

  it("tells whether a process is alone on the database", async () => {
    const [a, b, c] = [locksOf(), locksOf(), locksOf()];
    const key = { space: 6, name: "app" };
    const first = await a.alive(key, "alive");
    expect(first.alone).toBe(true);
    await expect(a.alive(key, "alive")).rejects.toThrow("held already");
    const second = await b.alive(key, "alive");
    expect(second.alone).toBe(false);
    await first.lock.release();
    await second.lock.release();
    expect((await c.alive(key, "alive")).alone).toBe(true);
  });

  it("loses its locks with the connection, says so, and comes back", async () => {
    const lost: string[][] = [];
    const back: string[] = [];
    const locks = locksOf({
      againMs: 50,
      onLost: (_reason, labels) => lost.push(labels),
      onBack: (label) => back.push(label),
    });
    const key = { space: 7, name: "app" };
    const alive = await locks.alive(key, "alive");
    const inbox = locks.standing({ space: 8 }, "inbox");
    expect(await inbox.hold()).toBe(true);
    const work = await locks.take({ space: 9 }, "work");
    await db.sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'basis locks'`;
    await until(() => lost.length > 0);
    expect(lost).toEqual([["alive", "inbox", "work"]]);
    expect([alive.lock.valid, inbox.valid, work?.valid]).toEqual([false, false, false]);
    // The work still runs here, so this process does not start it a second time.
    expect(await locks.take({ space: 9 }, "work")).toBeNull();
    await work?.release();
    expect(await locks.take({ space: 9 }, "work")).not.toBeNull();
    expect(await inbox.hold()).toBe(true);
    await until(() => back.length > 0);
    expect(alive.lock.valid).toBe(true);
    expect((await locksOf().alive(key, "alive")).alone).toBe(false);
    expect(locks.state().losses).toBe(1);
  });

  it("reports a standing lock it cannot ask for, and takes a borrowed connection too", async () => {
    const failed: string[] = [];
    const off = new LockConnection(ownLockSession("postgres://a:b@127.0.0.1:1/off", "off"), {
      queryMs: 200,
      onFailed: (label) => failed.push(label),
    });
    made.push(off);
    expect(await off.standing({ space: 1 }, "inbox").hold()).toBe(false);
    expect(failed).toEqual(["inbox"]);

    const pooled = new LockConnection(pooledLockSession(db.sql));
    const lock = await pooled.take({ space: 10 }, "borrowed");
    await sleep(10);
    expect(lock?.valid).toBe(true);
    await lock?.release();
    expect(pooled.state().open).toBe(false);
  });
});
