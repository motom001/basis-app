/**
 * Public holidays as rules: a country, its regions (states) and its holidays, described without
 * code (a fixed day, days from Easter Sunday, or a weekday before a day). Germany is built in;
 * region packs (a content kind of `@basis-app/packages`, later) bring rules for further countries
 * in the same form. From Ablago (motom001/dms), paths shared/src/feiertage.ts,
 * shared/src/regionspaket.ts, shared/src/feiertagsquelle.ts and shared/regionen/de.yaml.
 */

/** A name per language (BCP 47 base, e.g. "de", "en"); German is required. */
export type LocalName = Readonly<Record<string, string>>;

export interface HolidayRule {
  readonly name: LocalName;
  /** A fixed day "MM-DD". */
  readonly date?: string;
  /** Days from Easter Sunday (Good Friday -2, Whit Monday 50). */
  readonly easter?: number;
  /** The last `weekday` (0 = Sunday … 6 = Saturday) before `date` (Day of Repentance: Wednesday before 11-23). */
  readonly before?: { readonly weekday: number; readonly date: string };
  /** Only in these regions; without it in the whole country. */
  readonly regions?: readonly string[];
  /** Holds from / until this year (inclusive). */
  readonly from?: number;
  readonly until?: number;
  /** Holds only in these years. */
  readonly years?: readonly number[];
}

export interface HolidayRules {
  /** ISO 3166-1, e.g. "DE". */
  readonly country: string;
  readonly regions: readonly { readonly id: string; readonly name: LocalName }[];
  /** On the same day the later rule wins (its name). */
  readonly holidays: readonly HolidayRule[];
}

/** Easter Sunday after Gauss (in Lichtenberg's form), Gregorian calendar, as a UTC date. */
export function easterSunday(year: number): Date {
  const k = Math.floor(year / 100);
  const m = 15 + Math.floor((3 * k + 3) / 4) - Math.floor((8 * k + 13) / 25);
  const s = 2 - Math.floor((3 * k + 3) / 4);
  const a = year % 19;
  const d = (19 * a + m) % 30;
  const r = Math.floor((d + Math.floor(a / 11)) / 29);
  const og = 21 + d - r;
  const sz = 7 - ((year + Math.floor(year / 4) + s) % 7);
  const oe = 7 - ((og - sz) % 7);
  return new Date(Date.UTC(year, 2, og + oe));
}

const name = (de: string, en: string): LocalName => ({ de, en });

/**
 * Germany: the holidays of all 16 states that hold in the whole state. Holidays of single towns
 * (Assumption in parts of Bavaria, Augsburg's Peace Festival, Corpus Christi in parts of Saxony and
 * Thuringia) and one-off holidays are left out on purpose.
 */
export const GERMANY: HolidayRules = {
  country: "DE",
  regions: [
    { id: "BW", name: name("Baden-Württemberg", "Baden-Württemberg") },
    { id: "BY", name: name("Bayern", "Bavaria") },
    { id: "BE", name: name("Berlin", "Berlin") },
    { id: "BB", name: name("Brandenburg", "Brandenburg") },
    { id: "HB", name: name("Bremen", "Bremen") },
    { id: "HH", name: name("Hamburg", "Hamburg") },
    { id: "HE", name: name("Hessen", "Hesse") },
    { id: "MV", name: name("Mecklenburg-Vorpommern", "Mecklenburg-Western Pomerania") },
    { id: "NI", name: name("Niedersachsen", "Lower Saxony") },
    { id: "NW", name: name("Nordrhein-Westfalen", "North Rhine-Westphalia") },
    { id: "RP", name: name("Rheinland-Pfalz", "Rhineland-Palatinate") },
    { id: "SL", name: name("Saarland", "Saarland") },
    { id: "SN", name: name("Sachsen", "Saxony") },
    { id: "ST", name: name("Sachsen-Anhalt", "Saxony-Anhalt") },
    { id: "SH", name: name("Schleswig-Holstein", "Schleswig-Holstein") },
    { id: "TH", name: name("Thüringen", "Thuringia") },
  ],
  holidays: [
    { name: name("Neujahr", "New Year’s Day"), date: "01-01" },
    { name: name("Heilige Drei Könige", "Epiphany"), date: "01-06", regions: ["BW", "BY", "ST"] },
    {
      name: name("Internationaler Frauentag", "International Women’s Day"),
      date: "03-08",
      regions: ["BE"],
      from: 2019,
    },
    {
      name: name("Internationaler Frauentag", "International Women’s Day"),
      date: "03-08",
      regions: ["MV"],
      from: 2023,
    },
    { name: name("Karfreitag", "Good Friday"), easter: -2 },
    { name: name("Ostersonntag", "Easter Sunday"), easter: 0, regions: ["BB"] },
    { name: name("Ostermontag", "Easter Monday"), easter: 1 },
    { name: name("Tag der Arbeit", "Labour Day"), date: "05-01" },
    { name: name("Christi Himmelfahrt", "Ascension Day"), easter: 39 },
    { name: name("Pfingstsonntag", "Whit Sunday"), easter: 49, regions: ["BB"] },
    { name: name("Pfingstmontag", "Whit Monday"), easter: 50 },
    {
      name: name("Fronleichnam", "Corpus Christi"),
      easter: 60,
      regions: ["BW", "BY", "HE", "NW", "RP", "SL"],
    },
    { name: name("Mariä Himmelfahrt", "Assumption Day"), date: "08-15", regions: ["SL"] },
    {
      name: name("Weltkindertag", "World Children’s Day"),
      date: "09-20",
      regions: ["TH"],
      from: 2019,
    },
    { name: name("Tag der Deutschen Einheit", "Day of German Unity"), date: "10-03" },
    {
      name: name("Reformationstag", "Reformation Day"),
      date: "10-31",
      regions: ["BB", "MV", "SN", "ST", "TH"],
    },
    {
      name: name("Reformationstag", "Reformation Day"),
      date: "10-31",
      regions: ["HB", "HH", "NI", "SH"],
      from: 2018,
    },
    { name: name("Reformationstag", "Reformation Day"), date: "10-31", years: [2017] },
    {
      name: name("Allerheiligen", "All Saints’ Day"),
      date: "11-01",
      regions: ["BW", "BY", "NW", "RP", "SL"],
    },
    {
      name: name("Buß- und Bettag", "Day of Repentance and Prayer"),
      before: { weekday: 3, date: "11-23" },
      regions: ["SN"],
    },
    { name: name("1. Weihnachtstag", "Christmas Day"), date: "12-25" },
    { name: name("2. Weihnachtstag", "Second Day of Christmas"), date: "12-26" },
  ],
};

/** The rules built in; packs add more countries later. */
export const BUILT_IN_HOLIDAYS: readonly HolidayRules[] = [GERMANY];

/** A name in the language, else English, else German, else the first one. */
export function localName(n: LocalName, language: string): string {
  const base = language.split("-")[0]?.toLowerCase() ?? "en";
  return n[language] ?? n[base] ?? n.en ?? n.de ?? Object.values(n)[0] ?? "";
}

const DAY = 86_400_000;
const dayIn = (year: number, mmdd: string) =>
  new Date(Date.UTC(year, Number(mmdd.slice(0, 2)) - 1, Number(mmdd.slice(3, 5))));

function dayOfRule(rule: HolidayRule, year: number, easter: () => Date): Date | null {
  if (rule.date) return dayIn(year, rule.date);
  if (rule.easter !== undefined) return new Date(easter().getTime() + rule.easter * DAY);
  if (rule.before) {
    const eve = new Date(dayIn(year, rule.before.date).getTime() - DAY);
    return new Date(eve.getTime() - ((eve.getUTCDay() - rule.before.weekday + 7) % 7) * DAY);
  }
  return null;
}

const holds = (rule: HolidayRule, year: number, region: string | null) =>
  (rule.from === undefined || year >= rule.from) &&
  (rule.until === undefined || year <= rule.until) &&
  (!rule.years || rule.years.includes(year)) &&
  (!rule.regions || (region !== null && rule.regions.includes(region)));

/**
 * The holidays of a year: date (YYYY-MM-DD) → name. Without a region (`null`) only the holidays of
 * the whole country.
 */
export function holidaysOf(
  rules: HolidayRules,
  year: number,
  region: string | null,
  language = "de",
): Map<string, string> {
  const result = new Map<string, string>();
  let easter: Date | null = null;
  const getEaster = () => (easter ??= easterSunday(year));
  for (const rule of rules.holidays) {
    if (!holds(rule, year, region)) continue;
    const day = dayOfRule(rule, year, getEaster);
    if (day) result.set(day.toISOString().slice(0, 10), localName(rule.name, language));
  }
  return new Map([...result].sort(([a], [b]) => a.localeCompare(b)));
}

/* ---------- Checking rules (for packs) ---------- */

const LIMITS = { regions: 60, holidays: 80, years: 30, name: 80, languages: 30 } as const;
const YEAR_MIN = 1583;
const YEAR_MAX = 9999;
/** Easter falls between 03-22 and 04-25: with -80 … 250 days every holiday stays in its year. */
const EASTER_MIN = -80;
const EASTER_MAX = 250;
export const REGION_ID = /^[A-Z0-9]{1,3}$/u;
const COUNTRY = /^[A-Z]{2}$/u;
const LANGUAGE = /^[a-z]{2,3}(-[A-Z]{2})?$/u;
const MONTH_DAY = /^(\d{2})-(\d{2})$/u;

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** "MM-DD" that exists in every year (not February 29). */
function isMonthDay(v: unknown): v is string {
  const m = typeof v === "string" ? MONTH_DAY.exec(v) : null;
  if (!m) return false;
  const [month, day] = [Number(m[1]), Number(m[2])];
  const d = new Date(Date.UTC(2001, month - 1, day));
  return month >= 1 && month <= 12 && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Checks rules strictly (a mistake would silently move schedules): unknown fields, wrong days,
 * regions not listed and too long lists are problems. Returns the problems as "where: what".
 */
export function checkHolidayRules(raw: unknown): {
  readonly rules: HolidayRules | null;
  readonly problems: readonly string[];
} {
  const problems: string[] = [];
  const add = (where: string, what: string) => problems.push(`${where}: ${what}`);
  const unknownFields = (o: Record<string, unknown>, allowed: readonly string[], where: string) => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) add(where, `unknown field "${k}"`);
  };
  const checkName = (v: unknown, where: string) => {
    const ok =
      isObject(v) &&
      Object.keys(v).length <= LIMITS.languages &&
      typeof v.de === "string" &&
      Object.entries(v).every(
        ([k, x]) =>
          LANGUAGE.test(k) && typeof x === "string" && x.trim() !== "" && x.length <= LIMITS.name,
      );
    if (!ok) add(where, `name needs "de" and texts of 1 to ${String(LIMITS.name)} characters`);
  };
  const list = (v: unknown, max: number, where: string): unknown[] | null => {
    if (Array.isArray(v) && v.length <= max) return v;
    add(where, `a list of at most ${String(max)} entries`);
    return null;
  };
  if (!isObject(raw)) return { rules: null, problems: ["region: not an object"] };
  unknownFields(raw, ["country", "regions", "holidays"], "region");
  if (typeof raw.country !== "string" || !COUNTRY.test(raw.country))
    add("country", "two capital letters (ISO 3166-1)");
  const ids = new Set<string>();
  (list(raw.regions, LIMITS.regions, "regions") ?? []).forEach((r, i) => {
    const where = `regions[${String(i + 1)}]`;
    if (!isObject(r)) return add(where, "not an object");
    unknownFields(r, ["id", "name"], where);
    if (typeof r.id !== "string" || !REGION_ID.test(r.id))
      add(where, "id of 1 to 3 capitals or digits");
    else if (ids.has(r.id)) add(where, `"${r.id}" twice`);
    else ids.add(r.id);
    checkName(r.name, where);
  });
  (list(raw.holidays, LIMITS.holidays, "holidays") ?? []).forEach((r, i) => {
    const where = `holidays[${String(i + 1)}]`;
    if (!isObject(r)) return add(where, "not an object");
    unknownFields(
      r,
      ["name", "date", "easter", "before", "regions", "from", "until", "years"],
      where,
    );
    checkName(r.name, where);
    const kinds = (["date", "easter", "before"] as const).filter((k) => r[k] !== undefined);
    if (kinds.length !== 1) add(where, "exactly one of date, easter or before");
    if (r.date !== undefined && !isMonthDay(r.date)) add(where, "date as MM-DD");
    if (r.easter !== undefined && !whole(r.easter, EASTER_MIN, EASTER_MAX))
      add(where, `easter from ${String(EASTER_MIN)} to ${String(EASTER_MAX)}`);
    if (r.before !== undefined) {
      const b = r.before;
      if (!isObject(b) || !whole(b.weekday, 0, 6) || !isMonthDay(b.date))
        add(where, "before needs weekday 0 to 6 and date as MM-DD");
      else unknownFields(b, ["weekday", "date"], `${where}.before`);
    }
    for (const k of ["from", "until"] as const)
      if (r[k] !== undefined && !whole(r[k], YEAR_MIN, YEAR_MAX))
        add(where, `${k} a year from ${String(YEAR_MIN)} to ${String(YEAR_MAX)}`);
    if (whole(r.from, YEAR_MIN, YEAR_MAX) && whole(r.until, YEAR_MIN, YEAR_MAX) && r.from > r.until)
      add(where, "from after until");
    if (r.years !== undefined) {
      const y = list(r.years, LIMITS.years, `${where}.years`);
      if (y && (y.length === 0 || !y.every((x) => whole(x, YEAR_MIN, YEAR_MAX))))
        add(where, `years from ${String(YEAR_MIN)} to ${String(YEAR_MAX)}`);
    }
    if (r.regions !== undefined) {
      const l = list(r.regions, LIMITS.regions, `${where}.regions`);
      if (l && l.length === 0) add(where, "regions must not be empty");
      for (const x of l ?? [])
        if (typeof x !== "string" || !ids.has(x)) add(where, `region "${String(x)}" is not listed`);
    }
  });
  return problems.length
    ? { rules: null, problems }
    : { rules: raw as unknown as HolidayRules, problems: [] };
}

/* ---------- Where the holidays come from ---------- */

export interface HolidaySource {
  readonly country: string;
  /** Regions to choose from: id → name. */
  regions(language: string): Readonly<Record<string, string>>;
  /** The holidays of a year: date → name. Without a chosen region none. */
  year(year: number, language?: string): Map<string, string>;
  /** The holiday on this day (YYYY-MM-DD), or `null`. */
  on(date: string, language?: string): string | null;
  /** Holidays from … to (both inclusive): date → name. */
  between(from: string, to: string, language?: string): Record<string, string>;
}

/**
 * The holidays for a country and region from the first rules for that country (packs first, then
 * the built-in ones). Without a region there are no holidays, as in Ablago.
 */
export function holidaySource(
  rules: readonly HolidayRules[],
  where: { readonly country: string; readonly region: string | null },
): HolidaySource {
  const found = rules.find((r) => r.country === where.country);
  const region = found?.regions.some((r) => r.id === where.region) ? where.region : null;
  const year = (y: number, language = "de") =>
    found && region ? holidaysOf(found, y, region, language) : new Map<string, string>();
  return {
    country: where.country,
    regions: (language) =>
      Object.fromEntries((found?.regions ?? []).map((r) => [r.id, localName(r.name, language)])),
    year,
    on: (date, language) => year(Number(date.slice(0, 4)), language).get(date) ?? null,
    between(from, to, language) {
      const result: Record<string, string> = {};
      for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y += 1)
        for (const [d, n] of year(y, language)) if (d >= from && d <= to) result[d] = n;
      return result;
    },
  };
}
