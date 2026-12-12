// From Ablago (motom001/dms), server/src/zeitplan/zeitplan.ts and server/src/sicherung/sicherung-hilfen.ts (ortszeit, isoWoche).
/**
 * Local time and the daily schedule rule: when is a daily run due, what is caught up, who runs it.
 *
 * **One rule for catching up:** due is every day after the last one run on which the rhythm applies, as soon as its
 * time is reached – at most `catchUpDays` back (0 = only today). This also holds after a restart. A new rhythm
 * (never run) begins today, nothing retroactively.
 */
import type { Settings } from "./ports.js";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Local date (YYYY-MM-DD), time (HH:MM) and weekday (1 = Monday … 7 = Sunday). */
export interface LocalTime {
  date: string;
  time: string;
  weekday: number;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const formats = new Map<string, Intl.DateTimeFormat>();

/** Date, time and weekday of a moment in a time zone (default: the zone of the process). */
export function localTime(ms: number, timeZone?: string): LocalTime {
  const zone = timeZone ?? "";
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      ...(timeZone ? { timeZone } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formats.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}`,
    weekday: WEEKDAYS[p.weekday ?? ""] ?? 0,
  };
}

/** A date YYYY-MM-DD moved by some days. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Weekday of a date YYYY-MM-DD: 1 = Monday … 7 = Sunday. */
export const weekdayOf = (date: string) =>
  ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** ISO week (YYYY-Www) of a date YYYY-MM-DD. */
export function isoWeek(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const year = d.getUTCFullYear();
  const first = new Date(Date.UTC(year, 0, 4));
  const week =
    1 +
    Math.round(((d.getTime() - first.getTime()) / DAY_MS - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** A rhythm: time of day and the days it applies on. */
export interface Rhythm {
  /** "HH:MM" in the local time zone. */
  time: string;
  /** Does the rhythm apply on this day? Without: every day. */
  on?: (date: string) => boolean;
  /** Catch up missed runs this many days back (0 = only today). */
  catchUpDays?: number;
}

/** The rule: due days (oldest first) after the last one run. */
export function dueDays(
  last: string | null,
  now: { date: string; time: string },
  r: Rhythm,
): string[] {
  const until = now.time >= r.time ? now.date : shiftDate(now.date, -1);
  const earliest = shiftDate(now.date, -(r.catchUpDays ?? 0));
  let day = last ? shiftDate(last, 1) : now.date;
  if (day < earliest) day = earliest;
  const result: string[] = [];
  for (; day <= until && result.length < 400; day = shiftDate(day, 1))
    if (!r.on || r.on(day)) result.push(day);
  return result;
}

/** Day (YYYY-MM-DD) until which a rhythm with this time should have run now: today from the time, else yesterday. */
export const dueUntil = (now: { date: string; time: string }, time: string) =>
  now.time >= time ? now.date : shiftDate(now.date, -1);

/**
 * Due runs of a rhythm one after the other: per day first record it under `key`, then `run(day)`. Returns the days
 * run. If a run fails, the day stays recorded (no endless retry); the caller reports the error.
 */
export async function runDue(
  settings: Settings,
  key: string,
  now: { date: string; time: string },
  r: Rhythm,
  run: (day: string) => Promise<void>,
): Promise<string[]> {
  const stored = await settings.get<string>(key);
  const done: string[] = [];
  for (const day of dueDays(typeof stored === "string" ? stored : null, now, r)) {
    await settings.set(key, day);
    done.push(day);
    await run(day);
  }
  return done;
}
