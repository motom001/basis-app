import { atMost, connect, isWaitTimeout } from "./client.js";
import { HealthCheck, refusedOrHanging } from "./health.js";
import { type OwnDatabase, ownDatabase, server, sleep } from "../test/database.js";
import { WaitProbe } from "./wait.js";

// From Ablago (motom001/dms), path server/test/pool-verklemmung.test.ts.
describe("atMost", () => {
  it("gives the result, or something instead after the limit", async () => {
    expect(await atMost(Promise.resolve(1), 50, () => 2)).toBe(1);
    const late = sleep(60).then(() => Promise.reject(new Error("too late")));
    expect(await atMost(late, 10, () => "instead")).toBe("instead");
    await sleep(80); // the late error must not surface
  });
});

describe("HealthCheck without a database", () => {
  it("says refused, since when, and no address", async () => {
    // Nobody listens on port 1: turned down at once, like a stopped database.
    const sql = connect("postgres://a:b@127.0.0.1:1/off", { max: 1 });
    let now = 10_000;
    const health = new HealthCheck(sql, { limitMs: 3000, validMs: 1000, clock: () => now });
    try {
      const first = await health.check();
      expect(first).toMatchObject({ state: "refused", since: new Date(10_000).toISOString() });
      expect(JSON.stringify(first)).not.toContain("127.0.0.1");
      now += 61_000;
      expect((await health.check()).forSeconds).toBe(61);
    } finally {
      await sql.end({ timeout: 0 });
    }
  });

  it.each([
    ["ECONNREFUSED", "refused"],
    ["57P03", "refused"],
    ["QUEUE_TIMEOUT", "hanging"],
    ["CONNECT_TIMEOUT", "hanging"],
  ])("counts %s as %s", (code, state) => {
    expect(refusedOrHanging({ code })).toBe(state);
  });
});

describe.skipIf(!server)("a full pool", () => {
  let db: OwnDatabase;
  beforeAll(async () => {
    db = await ownDatabase();
  });
  afterAll(() => db.end());

  it("shows in the health check, without queries piling up", async () => {
    const sql = connect(db.url, { max: 2 });
    let now = 0;
    const health = new HealthCheck(sql, { limitMs: 200, validMs: 1000, clock: () => now });
    try {
      await sql`SELECT 1`;
      expect(await health.ok()).toBe(true);
      const held = [await sql.reserve(), await sql.reserve()];
      expect(await health.ok()).toBe(true); // the last answer still counts
      for (let i = 0; i < 6; i++) {
        now += 1500;
        expect(await health.ok()).toBe(false);
      }
      expect((sql as unknown as { stats: { waiting: number } }).stats.waiting).toBeLessThan(2);
      expect(await health.check()).toEqual({
        state: "hanging",
        since: new Date(1500).toISOString(),
        forSeconds: 8,
      });
      for (const connection of held) connection.release();
      await sleep(50);
      now += 1500;
      expect(await health.check()).toEqual({ state: "ok", since: null, forSeconds: null });
    } finally {
      await sql.end();
    }
  });

  it("ends a query after the limit and warns once, with the usage", async () => {
    const sql = connect(db.url, { max: 1, waitSeconds: 1 });
    const slow: unknown[] = [];
    const freed: number[] = [];
    const probe = new WaitProbe(sql, {
      slowMs: 100,
      onSlow: (seconds, usage) => slow.push([seconds, usage]),
      onFreed: (seconds) => freed.push(seconds),
    });
    try {
      const held = await sql.reserve();
      const error = await sql`SELECT 1`.catch((e: unknown) => e);
      expect(isWaitTimeout(error)).toBe(true);
      const running = probe.probe();
      expect(probe.probe()).toBe(running); // no second one into the queue
      await sleep(300);
      const usage = { open: 1, idle: 0, busy: 1, reserved: 1, waiting: 1 };
      expect(slow).toEqual([[0, usage]]);
      expect(probe.usage()).toEqual(usage);
      held.release();
      await running;
      expect(freed).toHaveLength(1);
      expect(probe.times()).toMatchObject({ count: 1 });
      expect(probe.times().max).toBeGreaterThan(200);
    } finally {
      await sql.end();
    }
  });

  it("is measured again and again until stopped", async () => {
    const probe = new WaitProbe(db.sql);
    expect(probe.times()).toEqual({ count: 0, median: null, p95: null, max: null });
    probe.start(10);
    await sleep(200);
    probe.stop();
    const { count, median, p95 } = probe.times();
    expect(count).toBeGreaterThan(1);
    expect(p95).toBeGreaterThanOrEqual(median ?? Infinity);
  });
});
