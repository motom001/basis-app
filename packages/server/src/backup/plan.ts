// From Ablago (motom001/dms), server/src/sicherung/sicherung-hilfen.ts and shared/src/sicherungsplan.ts.
/** Types, schedule, retention and small rules of the backup, without the class. */
import { BackupError, type Message } from "./ports.js";
import { isoWeek, localTime } from "./time.js";

export const GB = 1024 ** 3;
/** From here on the last successful backup counts as too old. */
export const TOO_OLD_DAYS = 2;
/** From here on the last successful test restore is too old (yellow). */
export const TEST_DAYS = 8;
/** Catching up an automatic backup is skipped when a backup began this recently. */
export const CATCH_UP_BLOCK_MS = 60 * 60_000;
/** On time means: the same day, at most this many minutes after the set time (the scheduler looks every minute). */
export const ON_TIME_MINUTES = 15;

export type Kind = "manual" | "automatic" | "before-restore";

/** "What for?" of a backup made by hand: at most this many characters. */
export const REASON_MAX = 80;

/** "What for?" from an input: one line, trimmed; empty = null. Throws with more than REASON_MAX characters. */
export function cleanReason(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new BackupError(422, "error.reasonInvalid", { max: REASON_MAX });
  const value = v.replace(/\s+/g, " ").trim();
  if (!value) return null;
  if ([...value].length > REASON_MAX)
    throw new BackupError(422, "error.reasonInvalid", { max: REASON_MAX });
  return value;
}

/** What a source reported about itself in a backup. */
export interface SourceSummary {
  name: string;
  /** Versions and other facts of the source (e.g. SQLite version, schema version). */
  info: Record<string, unknown>;
  /** Counts of the source (e.g. rows per table) plus `items` = number of items in the archive. */
  counts: Record<string, number>;
  bytes: number;
}

/** Content of `<name>.json` – readable for people, without the key. */
export interface Metadata {
  format: number;
  file: string;
  /** Versions of the app and the platform at the time of the backup. */
  versions: Record<string, string>;
  kind: Kind;
  /** "person" or "schedule", never who: the file is readable without the key. Who it was is in the log. */
  startedBy: string;
  start: string;
  end: string;
  durationSeconds: number;
  sources: SourceSummary[];
  sizes: { sourcesBytes: number; archiveBytes: number };
  encryption: { method: string; fingerprint: string };
  sha256: string;
  /** CRC-32 of the archive, for the ZIP of a download; missing in older backups. */
  crc32?: number;
  /** "What for?": short name of a backup made by hand; can be changed later. */
  reason?: string;
  /** Caught up by the schedule, not run at the set time. */
  caughtUp?: boolean;
}

export interface Plan {
  active: boolean;
  /** HH:MM */
  time: string;
  frequency: "daily" | "weekly";
  /** 1 = Monday … 7 = Sunday (when weekly). */
  weekday: number;
  retention: { daily: number; weekly: number; monthly: number };
  /** Below this much free space no backup begins. */
  minimumFreeGB: number;
  /** Since when the schedule is on (for "never backed up"). */
  activeSince: string | null;
  /**
   * Keep only the newest automatic backup locally – for tight space when an off-site copy is made. "None locally"
   * deliberately does not exist: every restore would depend on the external storage.
   */
  keepOnlyNewest: boolean;
}
/** Installations without a saved plan: off (an existing app must not start backing up by surprise). */
export const PLAN_DEFAULT: Plan = {
  active: false,
  time: "02:00",
  frequency: "daily",
  weekday: 7,
  retention: { daily: 7, weekly: 4, monthly: 12 },
  minimumFreeGB: 1,
  activeSince: null,
  keepOnlyNewest: false,
};
/** New installations: on, every night at 02:00, retention 7 daily / 4 weekly / 3 monthly. */
export const PLAN_NEW: Omit<Plan, "activeSince"> = {
  ...PLAN_DEFAULT,
  active: true,
  retention: { daily: 7, weekly: 4, monthly: 3 },
};

/** Schedule of the test restore, default Sunday 04:00. */
export interface TestPlan {
  active: boolean;
  weekday: number;
  time: string;
}
export const TEST_PLAN_DEFAULT: TestPlan = { active: true, weekday: 7, time: "04:00" };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function cleanPlan(input: unknown, previous: Plan = PLAN_DEFAULT): Plan {
  const x = (input ?? {}) as Record<string, unknown>;
  const number = (v: unknown, fallback: number, min: number, max: number) => {
    if (v === undefined || v === null || v === "") return fallback;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max)
      throw new BackupError(422, "error.numberBetween", { min, max });
    return Math.trunc(n);
  };
  const time = x.time === undefined ? previous.time : String(x.time);
  if (!TIME.test(time)) throw new BackupError(422, "error.timeFormat");
  const frequency =
    x.frequency === undefined
      ? previous.frequency
      : x.frequency === "weekly" || x.frequency === "daily"
        ? x.frequency
        : null;
  if (!frequency) throw new BackupError(422, "error.frequency");
  const r = (x.retention ?? {}) as Record<string, unknown>;
  return {
    active: x.active === undefined ? previous.active : x.active === true,
    time,
    frequency,
    weekday: number(x.weekday, previous.weekday, 1, 7),
    retention: {
      daily: number(r.daily, previous.retention.daily, 0, 366),
      weekly: number(r.weekly, previous.retention.weekly, 0, 260),
      monthly: number(r.monthly, previous.retention.monthly, 0, 240),
    },
    minimumFreeGB: number(x.minimumFreeGB, previous.minimumFreeGB, 0, 100_000),
    activeSince: typeof x.activeSince === "string" ? x.activeSince : (previous.activeSince ?? null),
    keepOnlyNewest:
      x.keepOnlyNewest === undefined ? previous.keepOnlyNewest : x.keepOnlyNewest === true,
  };
}

export function cleanTestPlan(input: unknown, previous: TestPlan = TEST_PLAN_DEFAULT): TestPlan {
  const x = (input ?? {}) as Record<string, unknown>;
  const time = x.time === undefined ? previous.time : String(x.time);
  if (!TIME.test(time)) throw new BackupError(422, "error.timeFormat");
  const weekday = x.weekday === undefined ? previous.weekday : Number(x.weekday);
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7)
    throw new BackupError(422, "error.weekday");
  return { active: x.active === undefined ? previous.active : x.active === true, weekday, time };
}

/**
 * Which automatic backups retention keeps (grandfather-father-son): per day, per ISO week and per month the newest,
 * of the newest days/weeks/months as many as set.
 */
export function keep(
  list: Array<{ name: string; start: string }>,
  r: Plan["retention"],
  timeZone?: string,
): Set<string> {
  const newest = [...list].sort((x, y) => y.start.localeCompare(x.start));
  const stays = new Set<string>();
  const level = (key: (date: string) => string, count: number) => {
    const seen = new Set<string>();
    for (const s of newest) {
      const k = key(localTime(Date.parse(s.start), timeZone).date);
      if (seen.has(k)) continue;
      if (seen.size >= count) break;
      seen.add(k);
      stays.add(s.name);
    }
  };
  level((d) => d, r.daily);
  level(isoWeek, r.weekly);
  level((d) => d.slice(0, 7), r.monthly);
  return stays;
}

/**
 * Projection of the space backups need: every backup is complete; counted is how many retention keeps at most.
 * Daily ones only with a daily schedule; "keep only the newest locally" = 1.
 */
export function projection(
  p: Pick<Plan, "frequency" | "retention">,
  keepOnlyNewest: boolean,
  sizeEach: number,
): { count: number; bytes: number } {
  const r = p.retention;
  const count = keepOnlyNewest ? 1 : (p.frequency === "daily" ? r.daily : 0) + r.weekly + r.monthly;
  return { count, bytes: count * sizeEach };
}

/** Is this day of the rhythm being caught up (missed, e.g. after a restart) instead of running at the set time? */
export function isCaughtUp(
  day: string,
  now: { date: string; time: string },
  time: string,
): boolean {
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  return day !== now.date || minutes(now.time) - minutes(time) > ON_TIME_MINUTES;
}

export interface CheckResult {
  at: string;
  ok: boolean;
  /** Checksum against the metadata: ok, changed, or no metadata to compare with. */
  checksum: "ok" | "changed" | "missing";
  /** Decrypting the whole archive (GCM tag): ok, failed, or skipped (another key). */
  decrypt: "ok" | "failed" | "skipped";
}

export interface TestResult {
  at: string;
  ok: boolean;
  info: string;
}

export interface ListEntry {
  name: string;
  /** Metadata next to the archive; null when only the archive is there (e.g. downloaded and copied over). */
  metadata: Metadata | null;
  bytes: number;
  /** Fingerprint of the key from the archive's header (also without metadata). */
  fingerprint: string | null;
  check?: CheckResult;
  test?: TestResult;
  /** The backup lies in a ZIP in the folder (`Backups.inZips`): which one, where in it, or why it can't be read. */
  zip?: {
    file: string;
    location?: { path: string; start: number; size: number };
    problem?: Message;
  };
}

export interface Run {
  kind: "backup" | "check";
  title: Message;
  status: "running" | "done" | "failed";
  step: Message;
  bytes: number;
  total: number;
  started: string;
  ended?: string;
  error?: Message;
  result?: unknown;
}

export interface FailureState {
  at: string;
  kind: Kind;
  reason: Message;
}

/** Why a backup failed, in one word for the log (no paths, no addresses). */
export type FailureCause = "space" | "key" | "error";

/** A full disk or an exhausted quota is "space". */
export function causeOf(e: unknown): FailureCause {
  if (e instanceof BackupError) {
    if (e.key === "error.noKey") return "key";
    return e.status === 507 ? "space" : "error";
  }
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return code === "ENOSPC" || code === "EDQUOT" ? "space" : "error";
}

/** Settings keys (all with the prefix `backup.`). */
export const KEYS = {
  plan: "backup.plan",
  testPlan: "backup.testPlan",
  lastAuto: "backup.lastAuto",
  lastTestRun: "backup.lastTestRun",
  checks: "backup.checks",
  tests: "backup.tests",
  testLast: "backup.testLast",
  testNotified: "backup.testNotified",
  lastError: "backup.lastError",
  notified: "backup.notified",
  restoreDone: "backup.restoreDone",
} as const;

/**
 * Keys that describe the backup files and runs, not the app's data: a restore keeps them from the current state
 * (settings may live in a database that the restore replaces).
 */
export const OPERATING_KEYS = [
  KEYS.lastAuto,
  KEYS.lastTestRun,
  KEYS.checks,
  KEYS.tests,
  KEYS.testLast,
  KEYS.testNotified,
  KEYS.lastError,
  KEYS.notified,
  // Off-site copy (#201): states and notices describe the copies, not the app's data.
  "backup.offsite.copies",
  "backup.offsite.notified",
  "backup.offsite.lastTest",
] as const;
