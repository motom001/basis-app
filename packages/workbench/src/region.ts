/**
 * The region of an installation: country, state, time zone and formats in one place. The time zone
 * holds for everything that needs "today", times or calendar days. From Ablago (motom001/dms), path
 * shared/src/region.ts, without its process-wide state: `regionFormat()` makes a formatter for one
 * region and language, on the server and in the browser alike.
 */
import type { AreaDefinition } from "./areas.js";
import {
  BUILT_IN_HOLIDAYS,
  holidaySource,
  type HolidayRules,
  type HolidaySource,
} from "./holidays.js";

/** The Workbench area for the region; the app adds it to its areas. */
export const REGION = "region";
export const REGION_AREA: AreaDefinition = {
  path: REGION,
  icon: "globe",
  group: "settings",
  help: "region/",
};

export const DEFAULT_TIME_ZONE = "Europe/Berlin";

/** Common time zones for the choice (Europe first); any other valid IANA zone is accepted too. */
export const TIME_ZONES: readonly string[] = [
  "Europe/Berlin",
  "Europe/Vienna",
  "Europe/Zurich",
  "Europe/Amsterdam",
  "Europe/Brussels",
  "Europe/Luxembourg",
  "Europe/Paris",
  "Europe/Copenhagen",
  "Europe/Oslo",
  "Europe/Stockholm",
  "Europe/Helsinki",
  "Europe/Warsaw",
  "Europe/Prague",
  "Europe/Budapest",
  "Europe/Rome",
  "Europe/Madrid",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Athens",
  "Europe/Istanbul",
  "Atlantic/Canary",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

/** Is this a time zone (IANA)? */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/* ---------- Formats ---------- */

/** Dates in digits; `null` everywhere means "like the language". */
export const DATE_FORMATS = ["dd.mm.yyyy", "yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy"] as const;
export const TIME_FORMATS = ["24", "12"] as const;
/** Thousands and decimal separator, as they look. */
export const NUMBER_FORMATS = ["1.234,56", "1,234.56", "1 234,56", "1’234.56"] as const;
export const CURRENCY_POSITIONS = ["before", "after"] as const;
/** Canonical "+49 (351) 1234567", DIN 5008 international "+49 351 1234567", national "0351 1234567". */
export const PHONE_FORMATS = ["canonical", "din-international", "din-national"] as const;
/** 1 = Monday, 7 = Sunday, 6 = Saturday. */
export const WEEK_STARTS = [1, 7, 6] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];
export type TimeFormat = (typeof TIME_FORMATS)[number];
export type NumberFormat = (typeof NUMBER_FORMATS)[number];
export type CurrencyPosition = (typeof CURRENCY_POSITIONS)[number];
export type PhoneFormat = (typeof PHONE_FORMATS)[number];
export type WeekStart = (typeof WEEK_STARTS)[number];

/** `null` = from the language (Intl); an own choice overrides it. Working days 1 = Mon … 7 = Sun. */
export interface Formats {
  readonly date: DateFormat | null;
  readonly time: TimeFormat | null;
  readonly numbers: NumberFormat | null;
  readonly currencyPosition: CurrencyPosition | null;
  /** Default currency (ISO 4217) for new amounts without their own. */
  readonly currency: string;
  readonly phone: PhoneFormat;
  /** Default country calling code without "+", e.g. "49": holds for numbers without one. */
  readonly callingCode: string;
  readonly workingDays: readonly number[];
  readonly weekStart: WeekStart | null;
}

export const DEFAULT_FORMATS: Formats = {
  date: null,
  time: null,
  numbers: null,
  currencyPosition: null,
  currency: "EUR",
  phone: "din-national",
  callingCode: "49",
  workingDays: [1, 2, 3, 4, 5],
  weekStart: null,
};

export interface Region {
  /** ISO 3166-1, e.g. "DE": a country with holiday rules. */
  readonly country: string;
  /** The region for the holidays, e.g. "SN"; `null` = none (no holidays). */
  readonly state: string | null;
  readonly timeZone: string;
  readonly formats: Formats;
}

/** A new installation: Germany, no state, Europe/Berlin. */
export const DEFAULT_REGION: Region = {
  country: "DE",
  state: null,
  timeZone: DEFAULT_TIME_ZONE,
  formats: DEFAULT_FORMATS,
};

const oneOf = <T extends string | number>(list: readonly T[], v: unknown): T | null =>
  list.includes(v as T) ? (v as T) : null;
export const isCurrency = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Z]{3}$/u.test(v);
export const isCallingCode = (v: unknown): v is string =>
  typeof v === "string" && /^[1-9]\d{0,2}$/u.test(v);

/** Reads stored formats; anything unknown falls back to the default. */
export function readFormats(value: unknown): Formats {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const days = Array.isArray(o.workingDays)
    ? [
        ...new Set(
          o.workingDays.filter((x): x is number => [1, 2, 3, 4, 5, 6, 7].includes(x as number)),
        ),
      ]
    : null;
  return {
    date: oneOf(DATE_FORMATS, o.date),
    time: oneOf(TIME_FORMATS, o.time),
    numbers: oneOf(NUMBER_FORMATS, o.numbers),
    currencyPosition: oneOf(CURRENCY_POSITIONS, o.currencyPosition),
    currency: isCurrency(o.currency) ? o.currency : DEFAULT_FORMATS.currency,
    phone: oneOf(PHONE_FORMATS, o.phone) ?? DEFAULT_FORMATS.phone,
    callingCode: isCallingCode(o.callingCode) ? o.callingCode : DEFAULT_FORMATS.callingCode,
    workingDays: days ? days.sort((a, b) => a - b) : DEFAULT_FORMATS.workingDays,
    weekStart: oneOf(WEEK_STARTS, o.weekStart),
  };
}

/** Reads a stored region; anything unknown falls back to the default. */
export function readRegion(value: unknown): Region {
  const o = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    country: typeof o.country === "string" && /^[A-Z]{2}$/u.test(o.country) ? o.country : "DE",
    state: typeof o.state === "string" && /^[A-Z0-9]{1,3}$/u.test(o.state) ? o.state : null,
    timeZone: isTimeZone(o.timeZone) ? o.timeZone : DEFAULT_TIME_ZONE,
    formats: readFormats(o.formats),
  };
}

/* ---------- Formatting ---------- */

const DATE_PARTS = new Set(["day", "month", "year"]);
const DIGITS = new Set(["numeric", "2-digit"]);
/** Only a date in digits (day, month, year) follows the region's date format. */
const digitsOnly = (o: Intl.DateTimeFormatOptions) =>
  o.dateStyle === "short" ||
  (!o.dateStyle &&
    DIGITS.has(String(o.day)) &&
    DIGITS.has(String(o.month)) &&
    o.year !== undefined &&
    !o.weekday &&
    !o.era);
/** "dateStyle: short" often writes a two-digit year; with an own date format it is always four. */
function spelledOut(o: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  if (o.dateStyle !== "short") return o;
  const { dateStyle: _dateStyle, timeStyle, ...rest } = o;
  const time: Intl.DateTimeFormatOptions = timeStyle
    ? {
        hour: "2-digit",
        minute: "2-digit",
        ...(timeStyle === "short" ? {} : { second: "2-digit" }),
      }
    : {};
  return { ...rest, day: "2-digit", month: "2-digit", year: "numeric", ...time };
}
const two = (x: string | undefined) => (x ?? "").padStart(2, "0");
function dateAs(format: DateFormat, w: Readonly<Record<string, string>>): string {
  if (format === "yyyy-mm-dd") return `${w.year ?? ""}-${two(w.month)}-${two(w.day)}`;
  if (format === "dd/mm/yyyy") return `${w.day ?? ""}/${w.month ?? ""}/${w.year ?? ""}`;
  if (format === "mm/dd/yyyy") return `${w.month ?? ""}/${w.day ?? ""}/${w.year ?? ""}`;
  return `${w.day ?? ""}.${w.month ?? ""}.${w.year ?? ""}`;
}
const SEPARATORS: Readonly<Record<NumberFormat, readonly [string, string]>> = {
  "1.234,56": [".", ","],
  "1,234.56": [",", "."],
  "1 234,56": [" ", ","],
  "1’234.56": ["’", "."],
};

export interface RegionFormat {
  readonly region: Region;
  readonly language: string;
  readonly holidays: HolidaySource;
  /** Today as YYYY-MM-DD in the region's time zone. */
  today(): string;
  /** The calendar day of a moment, YYYY-MM-DD, in the region's time zone. */
  dayOf(moment: Date): string;
  /** Date and time for people: the language, the time zone and the region's formats. */
  date(moment: Date, options?: Intl.DateTimeFormatOptions): string;
  /** A number or an amount with the region's separators and currency position. */
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** An amount in the given or the default currency. */
  amount(value: number, currency?: string): string;
  /** The start of the week: the own choice, else the language's, else Monday. */
  weekStart(): WeekStart;
  /** Is this day (YYYY-MM-DD) a working day and no holiday? */
  isWorkingDay(day: string): boolean;
}

/**
 * Formats for one region and language. `rules` are the holiday rules known (packs first, then the
 * built-in ones).
 */
export function regionFormat(
  region: Region,
  language: string,
  rules: readonly HolidayRules[] = BUILT_IN_HOLIDAYS,
): RegionFormat {
  const zone = region.timeZone;
  const f = region.formats;
  const dateFormats = new Map<string, Intl.DateTimeFormat>();
  const dateFormat = (lang: string, options: Intl.DateTimeFormatOptions) => {
    const key = `${lang}|${JSON.stringify(options)}`;
    let result = dateFormats.get(key);
    if (!result) {
      result = new Intl.DateTimeFormat(lang, { ...options, timeZone: options.timeZone ?? zone });
      dateFormats.set(key, result);
    }
    return result;
  };
  const withTime = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions =>
    !f.time ||
    (o.hour === undefined && !o.timeStyle) ||
    o.hourCycle !== undefined ||
    o.hour12 !== undefined
      ? o
      : { ...o, hourCycle: f.time === "12" ? "h12" : "h23" };
  const dayOf = (moment: Date) =>
    dateFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(moment);
  const holidays = holidaySource(rules, { country: region.country, region: region.state });

  const number = (value: number, options: Intl.NumberFormatOptions = {}) => {
    const format = new Intl.NumberFormat(language, options);
    if (!f.numbers && !f.currencyPosition) return format.format(value);
    const [group, decimal] = f.numbers ? SEPARATORS[f.numbers] : [null, null];
    const parts = format.formatToParts(value);
    const texts = parts.map((p) =>
      p.type === "group" && group ? group : p.type === "decimal" && decimal ? decimal : p.value,
    );
    const at = parts.findIndex((p) => p.type === "currency");
    if (!f.currencyPosition || at < 0) return texts.join("");
    const sign = texts[at] ?? "";
    const rest = texts
      .filter((_, i) => i !== at)
      .join("")
      .trim();
    return f.currencyPosition === "before" ? `${sign} ${rest}` : `${rest} ${sign}`;
  };

  return {
    region,
    language,
    holidays,
    today: () => dayOf(new Date()),
    dayOf,
    date(moment, options = { dateStyle: "medium" }) {
      if (!f.date || !digitsOnly(options))
        return dateFormat(language, withTime(options)).format(moment);
      const format = dateFormat(language, withTime(spelledOut(options)));
      const parts = format.formatToParts(moment);
      const first = parts.findIndex((p) => DATE_PARTS.has(p.type));
      if (first < 0) return format.format(moment);
      const last = parts.length - 1 - [...parts].reverse().findIndex((p) => DATE_PARTS.has(p.type));
      const values = Object.fromEntries(
        parts.filter((p) => DATE_PARTS.has(p.type)).map((p) => [p.type, p.value]),
      );
      return [
        ...parts.slice(0, first).map((p) => p.value),
        dateAs(f.date, values),
        ...parts.slice(last + 1).map((p) => p.value),
      ].join("");
    },
    number,
    amount(value, currency = f.currency) {
      try {
        return number(value, { style: "currency", currency });
      } catch {
        return `${number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
      }
    },
    weekStart() {
      if (f.weekStart) return f.weekStart;
      try {
        const locale = new Intl.Locale(language) as Intl.Locale & {
          getWeekInfo?: () => { firstDay: number };
          weekInfo?: { firstDay: number };
        };
        return oneOf(WEEK_STARTS, (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay) ?? 1;
      } catch {
        return 1;
      }
    },
    isWorkingDay(day) {
      const weekday = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
      return f.workingDays.includes(weekday) && holidays.on(day) === null;
    },
  };
}
