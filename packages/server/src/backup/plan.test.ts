// From Ablago (motom001/dms), server/test/sicherung.test.ts (retention and plan) and the schedule rule of zeitplan.ts.
import {
  cleanPlan,
  cleanReason,
  cleanTestPlan,
  isCaughtUp,
  keep,
  projection,
  PLAN_DEFAULT,
  PLAN_NEW,
} from "./plan.js";
import { kindFromName } from "./file-format.js";
import { dueDays, isoWeek, localTime, shiftDate, weekdayOf } from "./time.js";
import { texts, text } from "./texts.js";

const BERLIN = "Europe/Berlin";

describe("retention and plan", () => {
  it("keeps the newest backup per day, week and month (7/4/12)", () => {
    const list = Array.from({ length: 120 }, (_, i) => ({
      name: `s${i}`,
      start: new Date(Date.UTC(2026, 9, 29, 1) - i * 24 * 3600 * 1000).toISOString(),
    }));
    const stays = keep(list, { daily: 7, weekly: 4, monthly: 12 }, BERLIN);
    for (let i = 0; i < 7; i++) expect(stays.has(`s${i}`)).toBe(true);
    expect(stays.size).toBeLessThanOrEqual(7 + 4 + 12);
    expect(stays.size).toBeGreaterThanOrEqual(10);
    // Per month the newest: 31 August and 31 July.
    expect(stays.has("s59") && stays.has("s90")).toBe(true);
  });

  it("knows ISO weeks, local time and weekdays", () => {
    expect(isoWeek("2026-01-01")).toBe("2026-W01");
    expect(isoWeek("2027-01-01")).toBe("2026-W53");
    expect(localTime(Date.parse("2026-10-29T01:30:00Z"), BERLIN)).toEqual({
      date: "2026-10-29",
      time: "02:30",
      weekday: 4,
    });
    expect(weekdayOf("2026-11-01")).toBe(7);
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("checks plan, test plan and “What for?”", () => {
    expect(() => cleanPlan({ time: "25:00" })).toThrow(/HH:MM/);
    expect(() => cleanPlan({ retention: { daily: -1 } })).toThrow(/between/);
    expect(() => cleanPlan({ frequency: "hourly" })).toThrow(/daily or weekly/);
    expect(cleanPlan({ frequency: "weekly", weekday: "3" })).toMatchObject({
      frequency: "weekly",
      weekday: 3,
      retention: PLAN_DEFAULT.retention,
    });
    expect(PLAN_NEW).toMatchObject({
      active: true,
      retention: { daily: 7, weekly: 4, monthly: 3 },
    });
    expect(() => cleanTestPlan({ weekday: 8 })).toThrow(/Weekday/);
    expect(cleanReason("  before   tidying up ")).toBe("before tidying up");
    expect(cleanReason("   ")).toBeNull();
    expect(() => cleanReason("x".repeat(81))).toThrow(/80/);
    expect(kindFromName("2026-10-29_0200-automatic-2")).toBe("automatic");
    expect(kindFromName("other")).toBeNull();
  });

  it("projects the storage of the retention", () => {
    const p = { frequency: "daily" as const, retention: { daily: 7, weekly: 4, monthly: 3 } };
    expect(projection(p, false, 100)).toEqual({ count: 14, bytes: 1400 });
    expect(projection({ ...p, frequency: "weekly" }, false, 100).count).toBe(7);
    expect(projection(p, true, 100).count).toBe(1);
  });

  it("finds due days and catching up", () => {
    const now = { date: "2026-11-04", time: "03:00" };
    expect(dueDays(null, now, { time: "02:00" })).toEqual(["2026-11-04"]);
    expect(dueDays("2026-11-04", now, { time: "02:00" })).toEqual([]);
    // Only today, never yesterday (catchUpDays 0).
    expect(dueDays("2026-11-01", now, { time: "02:00" })).toEqual(["2026-11-04"]);
    expect(dueDays("2026-11-01", now, { time: "02:00", catchUpDays: 2 })).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
    ]);
    expect(isCaughtUp("2026-11-04", now, "02:50")).toBe(false);
    expect(isCaughtUp("2026-11-04", now, "02:00")).toBe(true);
  });
});

describe("texts", () => {
  it("have the same keys in English and German", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const v of Object.values(texts.de)) expect(v.trim()).not.toBe("");
  });

  it("fill values and fall back to English", () => {
    expect(text("de", "error.numberBetween", { min: 1, max: 7 })).toBe(
      "Bitte eine Zahl zwischen 1 und 7 angeben.",
    );
    expect(text("fr", "error.notFound")).toBe(texts.en["error.notFound"]);
  });
});
