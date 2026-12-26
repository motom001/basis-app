import dc from "node:diagnostics_channel";
import type postgres from "postgres";
import {
  METER_ON_MS,
  PoolMeter,
  quantileOf,
  sessionCounts,
  sumReadings,
  WAIT_CLASSES_MS,
  waitClass,
} from "./meter.js";
import { ownDatabase, server, sleep, until } from "../test/database.js";

// From Ablago (motom001/dms), path server/test/poolmessung.test.ts.
const stats = { connections: 6, idle: 2, leased: 1, waiting: 3 };
const pool = { stats } as unknown as postgres.Sql;

describe("PoolMeter", () => {
  it("sorts waits into classes and reads a quantile from them", () => {
    expect([0.2, 1, 1.2, 31_000].map(waitClass)).toEqual([0, 0, 1, WAIT_CLASSES_MS.length]);
    const classes = WAIT_CLASSES_MS.map(() => 0).concat(0);
    expect(quantileOf(classes, 0.5)).toBeNull();
    classes[0] = 94;
    classes[waitClass(40)] = 6;
    expect(quantileOf(classes, 0.95)).toBe(50);
    expect(quantileOf(classes, 0.5)).toBe(1);
    expect(quantileOf([...WAIT_CLASSES_MS.map(() => 0), 1], 0.5)).toBeNull();
  });

  it("measures only while it is on: queries and lent connections", () => {
    let now = 1_000_000;
    const meter = new PoolMeter(pool, 6, () => now);
    const done = (context: object) => dc.tracingChannel("postgres:query").asyncEnd.publish(context);
    done({ queued: 0, sent: 500 });
    expect(meter.read().count).toBe(0);
    meter.on();
    try {
      done({ queued: 10, sent: 10.5 });
      done({ queued: 10, sent: 250 });
      done({ queued: 10, sent: null }); // never sent (an error before): does not count
      dc.channel("postgres:pool").publish({ event: "lease", waited: 40 });
      dc.channel("postgres:pool").publish({ event: "idle" });
      const reading = meter.read();
      expect(reading).toMatchObject({ on: true, count: 3, longestMs: 240, max: 6, open: 6 });
      expect(reading).toMatchObject({ busy: 4, busyPeak: 4, waitingPeak: 3 });
      expect([reading.classes[0], reading.classes[waitClass(40)]]).toEqual([1, 1]);
      // After the window the longest wait no longer counts; the classes go on.
      now += 11_000;
      expect(meter.read()).toMatchObject({ longestMs: null, count: 3 });
    } finally {
      meter.off();
    }
    done({ queued: 0, sent: 100 });
    expect(meter.read()).toMatchObject({ on: false, count: 3 });
  });

  it("switches itself off when nobody asks any more", async () => {
    let now = 0;
    const meter = new PoolMeter(pool, 6, () => now);
    meter.on();
    now = METER_ON_MS + 1;
    await until(() => !meter.read().on);
    expect(meter.read().on).toBe(false);
  });

  it("adds up the readings of several processes", () => {
    const rest = { on: true, max: 6 };
    const a = { ...rest, classes: [1, 2, 0], count: 3, longestMs: 5, open: 6, busy: 2 };
    const b = { ...rest, classes: [3, 0, 1], count: 4, longestMs: 30, open: 4, busy: 1 };
    const sum = sumReadings([
      { ...a, busyPeak: 5, waitingPeak: 1 },
      null,
      { ...b, busyPeak: 6, waitingPeak: 0 },
    ]);
    expect(sum?.classes.slice(0, 4)).toEqual([4, 2, 1, 0]);
    expect(sum?.classes).toHaveLength(WAIT_CLASSES_MS.length + 1);
    expect(sum).toMatchObject({ count: 7, longestMs: 30, max: 12, open: 10, busy: 3 });
    expect(sum).toMatchObject({ busyPeak: 11, waitingPeak: 1 });
    expect(sumReadings([null, undefined])).toBeNull();
  });
});

describe.skipIf(!server)("with a database", () => {
  it("hears the driver: a query that waited for the only connection", async () => {
    const db = await ownDatabase(1);
    const meter = new PoolMeter(db.sql, 1);
    try {
      await db.sql`SELECT 1`;
      meter.on();
      await Promise.all([db.sql.begin((tx) => tx`SELECT pg_sleep(0.1)`), db.sql`SELECT 1`]);
      expect(meter.read().count).toBeGreaterThan(0);
      expect(meter.read().longestMs).toBeGreaterThan(50);
    } finally {
      meter.off();
      await db.end();
    }
  });

  it("counts sessions and what waits for a lock", async () => {
    const db = await ownDatabase(3);
    try {
      expect(await sessionCounts(db.sql)).toMatchObject({ blocked: 0, blockedMs: 0 });
      const first = await db.sql.reserve();
      const second = await db.sql.reserve();
      await first`SELECT pg_advisory_lock(1)`;
      const waiting = second`SELECT pg_advisory_lock(1)`.execute();
      await until(async () => (await sessionCounts(db.sql))?.blocked === 1);
      await sleep(20);
      expect((await sessionCounts(db.sql))?.blockedMs).toBeGreaterThan(0);
      await first`SELECT pg_advisory_unlock(1)`;
      await waiting;
      first.release();
      second.release();
    } finally {
      await db.end();
    }
  });
});
