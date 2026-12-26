import { retryOnDeadlock } from "./retry.js";
import { ownDatabase, server, sleep } from "../test/database.js";

const failure = (code: string) => Object.assign(new Error(code), { code });

describe("retryOnDeadlock", () => {
  it("tries again after a deadlock and a serialization failure", async () => {
    const codes = ["40P01", "40001"];
    const seen: number[] = [];
    const result = await retryOnDeadlock(
      async () => {
        const code = codes.shift();
        if (code) throw failure(code);
        return "done";
      },
      { waitMs: 1, onRetry: (attempt) => seen.push(attempt) },
    );
    expect(result).toBe("done");
    expect(seen).toEqual([1, 2]);
  });

  it("passes on other errors at once and the last deadlock in the end", async () => {
    let calls = 0;
    const failing = (code: string) => async () => {
      calls++;
      throw failure(code);
    };
    await expect(retryOnDeadlock(failing("23505"))).rejects.toThrow("23505");
    expect(calls).toBe(1);
    calls = 0;
    const attempts = { attempts: 3, waitMs: 1 };
    await expect(retryOnDeadlock(failing("40P01"), attempts)).rejects.toThrow("40P01");
    expect(calls).toBe(3);
  });

  it.skipIf(!server)("gets two transactions through that block each other", async () => {
    const db = await ownDatabase();
    try {
      await db.sql`CREATE TABLE shelf (id int PRIMARY KEY, jars int NOT NULL)`;
      await db.sql`INSERT INTO shelf VALUES (1, 0), (2, 0)`;
      let retries = 0;
      const add = (first: number, second: number) =>
        retryOnDeadlock(
          () =>
            db.sql.begin(async (tx) => {
              await tx`UPDATE shelf SET jars = jars + 1 WHERE id = ${first}`;
              await sleep(100);
              await tx`UPDATE shelf SET jars = jars + 1 WHERE id = ${second}`;
            }),
          { onRetry: () => retries++ },
        );
      await Promise.all([add(1, 2), add(2, 1)]);
      expect(retries).toBeGreaterThan(0);
      expect((await db.sql`SELECT jars FROM shelf`).map((r) => r.jars)).toEqual([2, 2]);
    } finally {
      await db.end();
    }
  });
});
