import { describe, expect, it } from "vitest";
import {
  arrange,
  byLevel,
  checkAcceptance,
  noticesPerArea,
  type OverviewNotice,
} from "./overview.js";

const n = (key: string, level: OverviewNotice["level"], date?: string): OverviewNotice => ({
  key,
  level,
  area: "backup",
  text: { key: `x.${key}` },
  ...(date ? { date } : {}),
});

describe("overview notices", () => {
  it("orders by level, newer first, undated after dated", () => {
    const list = [
      n("a", "info"),
      n("b", "warn", "2026-12-01T00:00:00Z"),
      n("c", "bad"),
      n("d", "warn"),
      n("e", "warn", "2026-12-10T00:00:00Z"),
    ];
    expect(byLevel(list).map((x) => x.key)).toEqual(["c", "e", "b", "d", "a"]);
  });

  it("keeps accepted notices below, lifts acceptances that are fixed or got worse", () => {
    const accepted = {
      b: { level: "warn" as const, by: "Sam", at: "2026-12-12T10:00:00Z" },
      c: { level: "warn" as const, by: "Sam", at: "2026-12-12T10:00:00Z" },
      gone: { level: "info" as const, by: "Sam", at: "2026-12-12T10:00:00Z" },
    };
    const result = arrange([n("a", "warn"), n("b", "warn"), n("c", "bad")], accepted);
    expect(result.open.map((x) => x.key)).toEqual(["c", "a"]);
    expect(result.accepted.map((x) => x.key)).toEqual(["b"]);
    expect(result.lift).toEqual([
      { key: "c", cause: "worse" },
      { key: "gone", cause: "fixed" },
    ]);
  });

  it("refuses red notices, bad keys and long reasons", () => {
    expect(checkAcceptance({ key: "backup.old", level: "warn" })).toBeNull();
    expect(checkAcceptance({ key: "backup.old", level: "bad" })).toBe("red");
    expect(checkAcceptance({ key: "Bad Key", level: "warn" })).toBe("invalid");
    expect(checkAcceptance({ key: "a", level: "warn", reason: "x".repeat(301) })).toBe("reason");
  });

  it("counts yellow and red notices per area, not notes", () => {
    expect(
      noticesPerArea([
        { area: "backup", level: "bad" },
        { area: "backup", level: "warn" },
        { area: "log", level: "info" },
      ]),
    ).toEqual({ backup: { count: 2 } });
  });
});
