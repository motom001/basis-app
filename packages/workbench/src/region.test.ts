import { describe, expect, it } from "vitest";
import { DEFAULT_REGION, isTimeZone, readRegion, regionFormat, type Region } from "./region.js";

const at = (formats: Partial<Region["formats"]>, more: Partial<Region> = {}): Region => ({
  ...DEFAULT_REGION,
  ...more,
  formats: { ...DEFAULT_REGION.formats, ...formats },
});
const moment = new Date("2026-11-24T13:05:00Z");

describe("region", () => {
  it("falls back to the default for anything unknown", () => {
    expect(readRegion(null)).toEqual(DEFAULT_REGION);
    const read = readRegion({
      country: "de",
      state: "SN",
      timeZone: "Mars/Base",
      formats: { date: "x", currency: "eur", workingDays: [1, 1, 9, 2] },
    });
    expect(read).toMatchObject({ country: "DE", state: "SN", timeZone: "Europe/Berlin" });
    expect(read.formats).toMatchObject({ date: null, currency: "EUR", workingDays: [1, 2] });
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });

  it("formats like the language without own choices, in the region's time zone", () => {
    const de = regionFormat(DEFAULT_REGION, "de");
    expect(de.date(moment, { day: "2-digit", month: "2-digit", year: "numeric" })).toBe(
      "24.11.2026",
    );
    expect(de.date(moment, { hour: "2-digit", minute: "2-digit" })).toBe("14:05");
    expect(de.number(1234.5, { minimumFractionDigits: 2 })).toBe("1.234,50");
    const tokyo = regionFormat({ ...DEFAULT_REGION, timeZone: "Asia/Tokyo" }, "en");
    expect(tokyo.dayOf(new Date("2026-11-24T20:00:00Z"))).toBe("2026-11-25");
  });

  it("follows own formats for dates, times, numbers and currencies", () => {
    const own = regionFormat(
      at({
        date: "yyyy-mm-dd",
        time: "12",
        numbers: "1’234.56",
        currencyPosition: "before",
        currency: "CHF",
      }),
      "de",
    );
    expect(own.date(moment, { dateStyle: "short" })).toBe("2026-11-24");
    expect(own.date(moment, { hour: "numeric", minute: "2-digit" })).toMatch(/^2:05\s?PM$/u);
    expect(own.number(1234567.891, { maximumFractionDigits: 2 })).toBe("1’234’567.89");
    expect(own.amount(1234.5)).toBe("CHF 1’234.50");
    const after = regionFormat(at({ currencyPosition: "after" }), "en");
    expect(after.amount(12.5, "EUR")).toBe("12.50 €");
    expect(
      regionFormat(at({ date: "dd/mm/yyyy" }), "en").date(moment, {
        day: "numeric",
        month: "numeric",
        year: "numeric",
      }),
    ).toBe("24/11/2026");
  });

  it("knows the start of the week and working days with holidays", () => {
    expect(regionFormat(DEFAULT_REGION, "de").weekStart()).toBe(1);
    expect(regionFormat(at({ weekStart: 7 }), "de").weekStart()).toBe(7);
    const saxony = regionFormat({ ...DEFAULT_REGION, state: "SN" }, "de");
    expect(saxony.isWorkingDay("2026-11-17")).toBe(true);
    expect(saxony.isWorkingDay("2026-11-18")).toBe(false);
    expect(saxony.isWorkingDay("2026-11-21")).toBe(false);
    expect(regionFormat(DEFAULT_REGION, "de").isWorkingDay("2026-11-18")).toBe(true);
  });
});
