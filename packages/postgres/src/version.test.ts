import type postgres from "postgres";
import { judgeVersion, majorVersion, serverMajorVersion } from "./version.js";

// From Ablago (motom001/dms), path server/test/pg-umzug-version.test.ts.
describe("version of PostgreSQL", () => {
  it("reads the major version", async () => {
    expect(["180001", 170012, "160015", "90624", "broken"].map(majorVersion)).toEqual([
      18, 17, 16, 9, 0,
    ]);
    const sql = (async () => [{ num: "170012" }]) as unknown as postgres.Sql;
    expect(await serverMajorVersion(sql)).toBe(17);
  });

  it("judges it by what the app supports", () => {
    const supported = { min: 16, tested: 18, testedUpTo: 19 };
    expect([15, 16, 17, 18, 19, 20].map((v) => judgeVersion(v, supported))).toEqual([
      "too-old",
      "older",
      "older",
      "ok",
      "ok",
      "newer",
    ]);
  });
});
