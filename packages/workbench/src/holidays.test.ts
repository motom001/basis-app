import { describe, expect, it } from "vitest";
import {
  checkHolidayRules,
  easterSunday,
  GERMANY,
  holidaySource,
  holidaysOf,
  type HolidayRules,
} from "./holidays.js";

/**
 * Reference: Ablago's built-in calculator (shared/src/feiertage.ts), written out by hand. The rules
 * must give exactly the same for all 16 states, 1990–2100.
 */
function reference(year: number, land: string): Map<string, string> {
  const f = new Map<string, string>();
  const day = (m: number, d: number) => new Date(Date.UTC(year, m - 1, d));
  const plus = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
  const set = (d: Date, name: string, holds = true) => {
    if (holds) f.set(d.toISOString().slice(0, 10), name);
  };
  const of = (...l: string[]) => l.includes(land);
  const easter = easterSunday(year);
  const d22 = day(11, 22);
  set(day(1, 1), "Neujahr");
  set(day(1, 6), "Heilige Drei Könige", of("BW", "BY", "ST"));
  set(
    day(3, 8),
    "Internationaler Frauentag",
    (land === "BE" && year >= 2019) || (land === "MV" && year >= 2023),
  );
  set(plus(easter, -2), "Karfreitag");
  set(easter, "Ostersonntag", of("BB"));
  set(plus(easter, 1), "Ostermontag");
  set(day(5, 1), "Tag der Arbeit");
  set(plus(easter, 39), "Christi Himmelfahrt");
  set(plus(easter, 49), "Pfingstsonntag", of("BB"));
  set(plus(easter, 50), "Pfingstmontag");
  set(plus(easter, 60), "Fronleichnam", of("BW", "BY", "HE", "NW", "RP", "SL"));
  set(day(8, 15), "Mariä Himmelfahrt", of("SL"));
  set(day(9, 20), "Weltkindertag", land === "TH" && year >= 2019);
  set(day(10, 3), "Tag der Deutschen Einheit");
  set(
    day(10, 31),
    "Reformationstag",
    year === 2017 ||
      of("BB", "MV", "SN", "ST", "TH") ||
      (of("HB", "HH", "NI", "SH") && year >= 2018),
  );
  set(day(11, 1), "Allerheiligen", of("BW", "BY", "NW", "RP", "SL"));
  set(plus(d22, -((d22.getUTCDay() - 3 + 7) % 7)), "Buß- und Bettag", of("SN"));
  set(day(12, 25), "1. Weihnachtstag");
  set(day(12, 26), "2. Weihnachtstag");
  return new Map([...f].sort(([a], [b]) => a.localeCompare(b)));
}

describe("public holidays", () => {
  it("finds Easter Sunday", () => {
    expect(easterSunday(2026).toISOString().slice(0, 10)).toBe("2026-04-05");
    expect(easterSunday(2025).toISOString().slice(0, 10)).toBe("2025-04-20");
    expect(easterSunday(2100).toISOString().slice(0, 10)).toBe("2100-03-28");
  });

  it("gives exactly what Ablago's calculator gives, all 16 states, 1990–2100", () => {
    for (const { id } of GERMANY.regions)
      for (let year = 1990; year <= 2100; year += 1)
        expect([...holidaysOf(GERMANY, year, id)]).toEqual([...reference(year, id)]);
  });

  it("names holidays in the language and knows the Day of Repentance", () => {
    const saxony = holidaysOf(GERMANY, 2026, "SN", "en");
    expect(saxony.get("2026-11-18")).toBe("Day of Repentance and Prayer");
    expect(saxony.get("2026-10-31")).toBe("Reformation Day");
    expect(holidaysOf(GERMANY, 2026, null).has("2026-10-31")).toBe(false);
  });

  it("has no holidays without a region, and lists the regions", () => {
    const none = holidaySource([GERMANY], { country: "DE", region: null });
    expect(none.year(2026).size).toBe(0);
    expect(none.regions("en").BY).toBe("Bavaria");
    const bavaria = holidaySource([GERMANY], { country: "DE", region: "BY" });
    expect(bavaria.on("2026-06-04")).toBe("Fronleichnam");
    expect(Object.keys(bavaria.between("2026-12-20", "2027-01-07"))).toEqual([
      "2026-12-25",
      "2026-12-26",
      "2027-01-01",
      "2027-01-06",
    ]);
  });

  it("takes rules for further countries first, as packs will bring them", () => {
    const austria: HolidayRules = {
      country: "AT",
      regions: [{ id: "W", name: { de: "Wien" } }],
      holidays: [{ name: { de: "Staatsfeiertag" }, date: "05-01" }],
    };
    expect(holidaySource([austria, GERMANY], { country: "AT", region: "W" }).on("2026-05-01")).toBe(
      "Staatsfeiertag",
    );
  });
});

describe("checking holiday rules", () => {
  it("accepts the German rules", () => {
    expect(checkHolidayRules(JSON.parse(JSON.stringify(GERMANY)))).toMatchObject({ problems: [] });
  });

  it("finds every problem strictly", () => {
    const { rules, problems } = checkHolidayRules({
      country: "Germany",
      regions: [
        { id: "sn", name: { de: "Sachsen" } },
        { id: "BY", name: { en: "Bavaria" } },
      ],
      holidays: [
        { name: { de: "Zwei" }, date: "02-29" },
        { name: { de: "Beides" }, date: "01-01", easter: 1 },
        { name: { de: "Fern" }, easter: 400 },
        {
          name: { de: "Falsch" },
          date: "01-01",
          regions: ["XX"],
          from: 2030,
          until: 2020,
          extra: 1,
        },
      ],
    });
    expect(rules).toBeNull();
    expect(problems).toEqual([
      "country: two capital letters (ISO 3166-1)",
      "regions[1]: id of 1 to 3 capitals or digits",
      'regions[2]: name needs "de" and texts of 1 to 80 characters',
      "holidays[1]: date as MM-DD",
      "holidays[2]: exactly one of date, easter or before",
      "holidays[3]: easter from -80 to 250",
      'holidays[4]: unknown field "extra"',
      "holidays[4]: from after until",
      'holidays[4]: region "XX" is not listed',
    ]);
  });
});
