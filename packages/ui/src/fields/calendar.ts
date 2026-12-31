/**
 * Counting with days, weeks and months for the date field (after Ablago's calendar, #621). Every date is a
 * text like "2027-03-14", counted in UTC, so no time zone and no summer time shifts a day.
 */
const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Is it a day that exists? "2027-02-30" is none. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const ms = time(value);
  return !Number.isNaN(ms) && text(ms) === value;
}

export const addDays = (day: string, count: number) => text(time(day) + count * DAY);

/** The same day some months on; the last one where the month is shorter. */
export function addMonths(day: string, count: number): string {
  const date = new Date(time(day));
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(wanted, last));
  return text(date.getTime());
}

/** 1 = Monday … 7 = Sunday. */
const weekday = (day: string) => ((new Date(time(day)).getUTCDay() + 6) % 7) + 1;

/** First day of its week, when weeks start on `weekStart` (1 = Monday … 7 = Sunday). */
export const startOfWeek = (day: string, weekStart: number) =>
  addDays(day, -((weekday(day) - weekStart + 7) % 7));

/** Week number of ISO 8601: weeks start on Monday, the first Thursday of the year lies in week 1. */
export function weekNumber(day: string): number {
  const thursday = addDays(startOfWeek(day, 1), 3);
  return Math.floor((time(thursday) - time(`${thursday.slice(0, 4)}-01-01`)) / DAY / 7) + 1;
}

export const monthOf = (day: string) => day.slice(0, 7);
export const lastOfMonth = (month: string) => addDays(addMonths(`${month}-01`, 1), -1);

/** The month as full weeks, with the days before and after it that fill them. */
export function weeksOf(month: string, weekStart: number): string[][] {
  const weeks: string[][] = [];
  const end = lastOfMonth(month);
  for (let day = startOfWeek(`${month}-01`, weekStart); day <= end; day = addDays(day, 7))
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(day, index)));
  return weeks;
}

/** The week number of a row: that of its Monday, also when weeks start on Sunday. */
export const weekOfRow = (week: readonly string[]) =>
  weekNumber(week.find((day) => weekday(day) === 1) ?? week[0] ?? "");

/** Where a key leads in the calendar: arrows, Home and End (week), Page Up and Down (month, with Shift year). */
export function dayForKey(
  key: string,
  day: string,
  weekStart: number,
  shift = false,
): string | null {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const step = steps[key];
  if (step !== undefined) return addDays(day, step);
  if (key === "Home") return startOfWeek(day, weekStart);
  if (key === "End") return addDays(startOfWeek(day, weekStart), 6);
  if (key === "PageUp") return addMonths(day, shift ? -12 : -1);
  if (key === "PageDown") return addMonths(day, shift ? 12 : 1);
  return null;
}

/** How exact a date is. */
export type DatePrecision = "day" | "month" | "year";

/** The day that stands for a whole month or year: its first or last. */
export function dayFor(day: string, precision: DatePrecision, stands: "first" | "last"): string {
  if (precision === "day") return day;
  const from = precision === "year" ? `${day.slice(0, 4)}-01` : monthOf(day);
  if (stands === "first") return `${from}-01`;
  return lastOfMonth(precision === "year" ? `${day.slice(0, 4)}-12` : from);
}

/** What stands in the field for a day: "04/2028" or "2028". */
export function shortDate(day: string, precision: DatePrecision): string {
  if (!isDay(day)) return day;
  const [year, month] = day.split("-");
  return precision === "year" ? `${year ?? ""}` : `${month ?? ""}/${year ?? ""}`;
}

/** Reads what somebody typed: "4/2028", "04.2028", "042028", "2028-04" or "2028". Null: not readable. */
export function readShort(
  typed: string,
  precision: DatePrecision,
  stands: "first" | "last",
): string | null {
  const plain = typed.trim();
  let day: string | undefined;
  if (precision === "year") {
    if (/^\d{4}$/u.test(plain)) day = `${plain}-01-01`;
  } else {
    const run = /^\d{6}$/u.test(plain);
    const parts = run ? [plain.slice(0, 2), plain.slice(2)] : plain.split(/[\s/.-]+/u);
    const year = parts.find((part) => /^\d{4}$/u.test(part));
    const month = parts.find((part) => /^\d{1,2}$/u.test(part));
    if (parts.length === 2 && year && month) day = `${year}-${month.padStart(2, "0")}-01`;
  }
  return day && isDay(day) ? dayFor(day, precision, stands) : null;
}

/** Today on this device. */
export function today(): string {
  const now = new Date();
  return text(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}
