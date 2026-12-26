/**
 * Backup page (#200): the answers of `@basis-app/server`'s backup routes as the page reads them,
 * and the small rules the page and the overview share. From Ablago (motom001/dms), paths
 * web/src/werkbank/sicherungFormat.ts, web/src/werkbank/sicherung/hinweise.tsx and hilfen.ts.
 *
 * The server answers every text it owns (steps, errors, results) as `{ key, values, text }`, with
 * `text` already in the language of the request; the page shows `text`. Its own texts live in
 * `texts.ts`. No React here: the server part of the overview uses the notices too.
 */
import type { OverviewCard, OverviewNotice } from "../overview.js";
import type { Texts } from "../texts/texts.js";

/** A text of the server: key, values and the text in the language of the request. */
export interface ServerText {
  readonly key: string;
  readonly values?: Readonly<Record<string, string | number>>;
  readonly text?: string;
}

export type BackupKind = "manual" | "automatic" | "before-restore";

export interface BackupMetadata {
  readonly file: string;
  readonly versions: Readonly<Record<string, string>>;
  readonly kind: BackupKind;
  readonly startedBy: string;
  readonly start: string;
  readonly end: string;
  readonly durationSeconds: number;
  readonly sources: ReadonlyArray<{
    readonly name: string;
    readonly info: Readonly<Record<string, unknown>>;
    readonly counts: Readonly<Record<string, number>>;
    readonly bytes: number;
  }>;
  readonly sizes: { readonly sourcesBytes: number; readonly archiveBytes: number };
  readonly encryption: { readonly method: string; readonly fingerprint: string };
  readonly sha256: string;
  /** "What for?" of a backup made by hand. */
  readonly reason?: string;
  /** Caught up by the schedule, not made at the set time. */
  readonly caughtUp?: boolean;
}

export interface CheckResult {
  readonly at: string;
  readonly ok: boolean;
  readonly checksum: "ok" | "changed" | "missing";
  readonly decrypt: "ok" | "failed" | "skipped";
}

export interface TestResult {
  readonly at: string;
  readonly ok: boolean;
  readonly info: string;
}

export interface BackupEntry {
  readonly name: string;
  /** null: only the archive is there (e.g. downloaded and copied back). */
  readonly metadata: BackupMetadata | null;
  readonly bytes: number;
  /** Start (ISO) of a backup without metadata, when it is known from elsewhere, e.g. its copy. */
  readonly start?: string;
  readonly fingerprint: string | null;
  readonly check?: CheckResult;
  readonly test?: TestResult;
}

export interface BackupPlan {
  readonly active: boolean;
  /** HH:MM */
  readonly time: string;
  readonly frequency: "daily" | "weekly";
  /** 1 = Monday … 7 = Sunday. */
  readonly weekday: number;
  readonly retention: { readonly daily: number; readonly weekly: number; readonly monthly: number };
  readonly minimumFreeGB: number;
  readonly activeSince: string | null;
  readonly keepOnlyNewest: boolean;
}

export interface TestPlan {
  readonly active: boolean;
  readonly weekday: number;
  readonly time: string;
}

export interface BackupRun {
  readonly kind: "backup" | "check";
  readonly title: ServerText;
  readonly status: "running" | "done" | "failed";
  readonly step: ServerText;
  readonly bytes: number;
  readonly total: number;
  readonly started: string;
  readonly ended?: string;
  readonly error?: ServerText;
  readonly result?: unknown;
}

export type RestoreStepStatus = "open" | "running" | "ok" | "failed" | "note" | "skipped";

export interface RestoreStep {
  /** `key`: the key and the encrypted values after the switch (#202). */
  readonly name: "before" | "checksum" | "decrypt" | "verify" | "switch" | "cleanUp" | "key";
  readonly status: RestoreStepStatus;
  readonly info?: ServerText;
}

export interface RestoreRun {
  readonly kind: "restore" | "test";
  readonly backup: string;
  readonly by: string;
  readonly status: "running" | "done" | "failed";
  readonly steps: readonly RestoreStep[];
  readonly bytes: number;
  readonly total: number;
  readonly started: string;
  readonly ended?: string;
  readonly error?: ServerText;
  /** The backup of the current state before failed: "restore anyway without a backup?". */
  readonly beforeFailed?: boolean;
  readonly withoutBefore?: boolean;
  /** What the finished restore did, with the key step (#202). */
  readonly result?: RestoreSummary;
}

/**
 * After a restore with the key from the emergency sheet (#202): `adopt` puts that key in place,
 * `reencrypt` seals every value anew with the key in place now.
 */
export type RestoreKeyChoice = "adopt" | "reencrypt";

/** What `POST /api/backup/<name>/check-key` answers when the key fits. */
export interface KeyCheck {
  readonly fingerprint: string;
  /** true: the check word was readable with the key; null: an older backup without one. */
  readonly checkWord: boolean | null;
  readonly note: ServerText;
}

/** What the key step of a restore did, and whether every encrypted value is readable (#202). */
export interface RestoreKeyOutcome {
  readonly choice: "kept" | "adopted" | "reencrypted";
  readonly fingerprint: string | null;
  readonly checkWord: boolean | null;
  readonly resealed: number;
  readonly previousKeyFile: string | null;
  readonly readable: boolean;
  readonly kinds: ReadonlyArray<{
    readonly id: string;
    /** The kind in English and German. */
    readonly label: Readonly<Record<string, string>>;
    readonly count: number;
    readonly unreadable: number;
    readonly unencrypted: number;
    readonly failed: boolean;
  }>;
}

export interface RestoreSummary {
  readonly backup: string;
  readonly at: string;
  readonly by: string;
  readonly keyFingerprint: string;
  readonly kept: Readonly<Record<string, string>>;
  readonly notes: readonly ServerText[];
  readonly encryption?: RestoreKeyOutcome;
  readonly encryptionError?: ServerText;
}

/**
 * The server's default for the key after a restore with another key, as `keyChoiceFor` of the
 * server decides it: re-encrypt when a key is in place and its emergency sheet was downloaded
 * (the sheet in the drawer stays valid), else put the sheet's key in place.
 */
export const defaultKeyChoice = (
  status: Pick<BackupStatus, "key" | "emergencySheet">,
): RestoreKeyChoice => (status.key && status.emergencySheet ? "reencrypt" : "adopt");

/** The name of a kind of encrypted value in the person's language (fallback English). */
export const kindLabel = (label: Readonly<Record<string, string>>, language: string): string =>
  label[language.slice(0, 2)] ?? label.en ?? Object.values(label)[0] ?? "";

export interface BackupStorage {
  readonly sources: Readonly<Record<string, number>>;
  readonly sourcesBytes: number;
  readonly backupsBytes: number;
  readonly count: number;
  readonly free: number | null;
  readonly total: number | null;
  readonly projection: { readonly count: number; readonly bytes: number };
  readonly minimumBytes: number;
  /** Less free than the minimum or than two more backups. */
  readonly low: boolean;
}

export type Light = "green" | "yellow" | "red";

export interface BackupStatus {
  readonly last: { readonly name: string; readonly end: string; readonly kind: BackupKind } | null;
  readonly failure: {
    readonly at: string;
    readonly kind: BackupKind;
    readonly reason: ServerText;
  } | null;
  readonly tooOld: boolean;
  readonly planActive: boolean;
  /** Was the emergency sheet with the current key downloaded? */
  readonly emergencySheet: boolean;
  /** Is there a key? Without one no backup. */
  readonly key: boolean;
  readonly fingerprint: string | null;
  readonly location: {
    readonly folder: string;
    readonly sameDisk: boolean | null;
    readonly sources: ReadonlyArray<{ readonly name: string; readonly sameDisk: boolean | null }>;
  };
  readonly test: {
    readonly light: Light | null;
    readonly last: (TestResult & { readonly name: string }) | null;
    readonly plan: TestPlan;
  };
  readonly keepOnlyNewest: {
    readonly set: boolean;
    readonly possible: boolean;
    readonly effective: boolean;
  };
}

/** What `GET /api/backup` answers. */
export interface BackupAnswer {
  readonly run: BackupRun | null;
  readonly restore: RestoreRun | null;
  readonly list: readonly BackupEntry[];
  readonly plan: BackupPlan;
  readonly testPlan: TestPlan;
  readonly storage: BackupStorage;
  readonly status: BackupStatus;
}

/** What `POST /api/backup/<name>/compare` answers: then and now, before a restore. */
export interface Comparison {
  readonly name: string;
  readonly metadata: BackupMetadata | null;
  readonly versions: ReadonlyArray<{
    readonly what: string;
    readonly then: string;
    readonly now: string;
    readonly same: boolean;
  }>;
  readonly problems: readonly ServerText[];
  readonly notes: readonly ServerText[];
  readonly needsKey: boolean;
}

/** "What for?": at most this many characters (as on the server). */
export const REASON_MAX = 80;

export const GB = 1024 ** 3;

/** A server text in the person's language: the server's `text`, else the key. */
export const said = (message: ServerText | undefined | null): string =>
  message ? (message.text ?? message.key) : "";

/** Sizes as Ablago shows them: KB below a megabyte, MB below a gigabyte, GB with one digit. */
export function size(bytes: number, language: string): string {
  if (bytes < 1024 ** 2) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  if (bytes < GB)
    return `${(bytes / 1024 ** 2).toLocaleString(language, { maximumFractionDigits: 0 })} MB`;
  return `${(bytes / GB).toLocaleString(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} GB`;
}

/** Date and time of a backup, medium date and short time. */
export const when = (iso: string, language: string): string =>
  new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });

/** Start of a backup, when it is known. */
export const startOf = (entry: BackupEntry): string | null =>
  entry.metadata?.start ?? entry.start ?? null;

/** Kind in words: "by hand", "automatic", "automatic · caught up" … */
export function kindText(
  metadata: Pick<BackupMetadata, "kind" | "caughtUp">,
  texts: Texts,
): string {
  const kind = texts.t(`workbench.backup.kind.${metadata.kind}`);
  return metadata.caughtUp ? `${kind} · ${texts.t("workbench.backup.kind.caught-up")}` : kind;
}

/** A short text in quotation marks of the person's language: „…“ in German, “…” else. */
export const quoted = (text: string, texts: Texts): string =>
  texts.language.startsWith("de") ? `„${text}“` : `“${text}”`;

/** A backup in one line: time, kind and "What for?", for messages like "Backup done". */
export function backupLine(metadata: BackupMetadata, texts: Texts): string {
  return [
    when(metadata.start, texts.language),
    kindText(metadata, texts),
    metadata.reason ? quoted(metadata.reason, texts) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Name of a weekday, 1 = Monday. */
export const weekday = (day: number, texts: Texts) =>
  texts.t(`workbench.backup.weekday.${String(day)}`);

/**
 * Space the backups need under the retention: every backup is complete; counted is how many the
 * retention keeps at most. Daily ones only with a daily schedule; "keep only the newest" = 1. The
 * same rule as the server's `projection`, so the figure follows while the person types.
 */
export function projection(
  plan: Pick<BackupPlan, "frequency" | "retention">,
  keepOnlyNewest: boolean,
  sizeEach: number,
): { count: number; bytes: number } {
  const r = plan.retention;
  const count = keepOnlyNewest
    ? 1
    : (plan.frequency === "daily" ? r.daily : 0) + r.weekly + r.monthly;
  return { count, bytes: count * sizeEach };
}

/** The question before deleting several backups at once: how many, from when to when, how much space. */
export function deleteQuestion(chosen: readonly BackupEntry[], all: boolean, texts: Texts): string {
  const lang = texts.language;
  const times = chosen
    .map(startOf)
    .filter((x): x is string => x !== null)
    .sort();
  const first = times[0];
  const last = times.at(-1);
  const span =
    first === undefined || last === undefined
      ? ""
      : first === last
        ? texts.t("workbench.backup.list.ask.at", { time: when(first, lang) })
        : texts.t("workbench.backup.list.ask.span", {
            from: when(first, lang),
            to: when(last, lang),
          });
  const space = size(
    chosen.reduce((sum, x) => sum + x.bytes, 0),
    lang,
  );
  return [
    texts.t("workbench.backup.list.ask.title", { count: chosen.length }),
    `${span}${texts.t("workbench.backup.list.ask.text", { space })}`,
    all ? texts.t("workbench.backup.list.ask.all") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Tone of a traffic light for tags. */
export const LIGHT_TONE: Readonly<Record<Light, "good" | "warn" | "bad">> = {
  green: "good",
  yellow: "warn",
  red: "bad",
};

export interface BackupNoticeOptions {
  /** Area of the page; default "backup". */
  readonly area?: string;
  /** Where the page is; default "/workbench/backup". */
  readonly href?: string;
  /** Where the emergency sheet is downloaded; default the backup page. */
  readonly emergencySheetHref?: string;
}

/**
 * Notices about the backup, for the page and the overview (#105 in Ablago): failed, none, too old,
 * emergency sheet missing, test restore failed or due, space running out, same disk. Without a key
 * only that one notice: nothing else can be done before.
 */
export function backupNotices(
  status: BackupStatus,
  storage: BackupStorage | null,
  options: BackupNoticeOptions = {},
): OverviewNotice[] {
  const area = options.area ?? "backup";
  const href = options.href ?? `/workbench/${area}`;
  const open = { label: { key: "workbench.backup.notice.open" }, href };
  const notices: OverviewNotice[] = [];
  if (!status.key)
    return [
      {
        key: "backup.no-key",
        level: "warn",
        area,
        text: { key: "workbench.backup.notice.no-key" },
        action: open,
      },
    ];
  if (status.failure)
    notices.push({
      key: "backup.failed",
      level: "bad",
      area,
      date: status.failure.at,
      // The server's routes add the reason's text; its plain `status()` does not.
      text: status.failure.reason.text
        ? { key: "workbench.backup.notice.failed", values: { reason: status.failure.reason.text } }
        : { key: "workbench.backup.notice.failed-plain" },
      action: open,
    });
  if (!status.last)
    notices.push({
      key: "backup.none",
      level: "warn",
      area,
      text: { key: "workbench.backup.notice.none" },
      action: open,
    });
  else if (status.tooOld)
    notices.push({
      key: "backup.old",
      level: "warn",
      area,
      date: status.last.end,
      text: { key: "workbench.backup.notice.old" },
      action: open,
    });
  if (!status.emergencySheet && (status.last || status.planActive))
    notices.push({
      key: "backup.emergency-sheet",
      level: "warn",
      area,
      text: { key: "workbench.backup.notice.emergency-sheet" },
      action: {
        label: { key: "workbench.backup.notice.emergency-sheet.go" },
        href: options.emergencySheetHref ?? href,
      },
    });
  const test = status.test;
  if (test.light === "red" && test.last)
    notices.push({
      key: "backup.test-failed",
      level: "bad",
      area,
      date: test.last.at,
      text: { key: "workbench.backup.notice.test-failed", values: { info: test.last.info } },
      action: open,
    });
  else if (test.light === "yellow" && status.last)
    notices.push({
      key: "backup.test",
      level: "info",
      area,
      text: {
        key: test.last ? "workbench.backup.notice.test-old" : "workbench.backup.notice.test-never",
      },
      action: open,
    });
  if (storage?.low)
    notices.push({
      key: "backup.space",
      level: "warn",
      area,
      text: { key: "workbench.backup.notice.space" },
      action: open,
    });
  if (status.location.sameDisk)
    notices.push({
      key: "backup.same-disk",
      level: "info",
      area,
      text: { key: "workbench.backup.notice.same-disk" },
      action: open,
    });
  return notices;
}

/** The card of the overview: the test restore's traffic light. */
export function backupCard(status: BackupStatus, options: BackupNoticeOptions = {}): OverviewCard {
  const area = options.area ?? "backup";
  const light = status.test.light;
  return {
    id: "backup.test",
    area,
    title: { key: "workbench.backup.card.title" },
    value: "",
    valueText: { key: light ? `workbench.backup.light.${light}` : "workbench.backup.light.none" },
    ...(light ? { tone: LIGHT_TONE[light] } : {}),
    sub: { key: light ? `workbench.backup.card.${light}` : "workbench.backup.card.none" },
    href: options.href ?? `/workbench/${area}`,
  };
}
