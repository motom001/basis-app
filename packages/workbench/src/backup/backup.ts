/**
 * What the Workbench page "Backup" (#200) shows, in the browser and on the server alike: no React
 * here. The shapes are the JSON of `@basis-app/server`'s backup routes (`backupRoutes`, default
 * prefix `/api/backup`), written out here so the Workbench does not depend on the server package.
 * Every message from the server comes as a key with values and the `text` in the language of the
 * request.
 */
import type { OverviewNotice } from "../overview.js";

/** A text of the server: key, values and the text in the request's language. */
export interface ServerMessage {
  readonly key: string;
  readonly values?: Readonly<Record<string, string | number>>;
  readonly text?: string;
}

export type BackupKind = "manual" | "automatic" | "before-restore";

export interface BackupSourceSummary {
  readonly name: string;
  readonly info: Readonly<Record<string, unknown>>;
  readonly counts: Readonly<Record<string, number>>;
  readonly bytes: number;
}

export interface BackupMetadata {
  readonly file: string;
  readonly versions: Readonly<Record<string, string>>;
  readonly kind: BackupKind;
  readonly startedBy: string;
  readonly start: string;
  readonly end: string;
  readonly durationSeconds: number;
  readonly sources: readonly BackupSourceSummary[];
  readonly sizes: { readonly sourcesBytes: number; readonly archiveBytes: number };
  readonly encryption: { readonly method: string; readonly fingerprint: string };
  readonly sha256?: string;
  readonly reason?: string;
  readonly caughtUp?: boolean;
}

export interface BackupCheck {
  readonly at: string;
  readonly ok: boolean;
  readonly checksum: "ok" | "changed" | "missing";
  readonly decrypt: "ok" | "failed" | "skipped";
}

export interface BackupTest {
  readonly at: string;
  readonly ok: boolean;
  readonly info: string;
}

export interface BackupEntry {
  readonly name: string;
  /** null when only the archive is there (uploaded, or copied over). */
  readonly metadata: BackupMetadata | null;
  readonly bytes: number;
  readonly fingerprint: string | null;
  readonly check?: BackupCheck;
  readonly test?: BackupTest;
}

export interface BackupRun {
  readonly kind: "backup" | "check";
  readonly title: ServerMessage;
  readonly status: "running" | "done" | "failed";
  readonly step: ServerMessage;
  readonly bytes: number;
  readonly total: number;
  readonly started: string;
  readonly ended?: string;
  readonly error?: ServerMessage;
  readonly result?: unknown;
}

export type RestoreStepName = "before" | "checksum" | "decrypt" | "verify" | "switch" | "cleanUp";
export type RestoreStepStatus = "open" | "running" | "ok" | "failed" | "note" | "skipped";

export interface RestoreRun {
  readonly kind: "restore" | "test";
  readonly backup: string;
  readonly by: string;
  readonly status: "running" | "done" | "failed";
  readonly steps: ReadonlyArray<{
    readonly name: RestoreStepName;
    readonly status: RestoreStepStatus;
    readonly info?: ServerMessage;
  }>;
  readonly bytes: number;
  readonly total: number;
  readonly started: string;
  readonly ended?: string;
  readonly error?: ServerMessage;
  readonly beforeFailed?: boolean;
  readonly withoutBefore?: boolean;
}

export interface BackupPlan {
  readonly active: boolean;
  readonly time: string;
  readonly frequency: "daily" | "weekly";
  /** 1 = Monday … 7 = Sunday. */
  readonly weekday: number;
  readonly retention: {
    readonly daily: number;
    readonly weekly: number;
    readonly monthly: number;
  };
  readonly minimumFreeGB: number;
  readonly activeSince: string | null;
  readonly keepOnlyNewest: boolean;
}

export interface TestPlan {
  readonly active: boolean;
  readonly weekday: number;
  readonly time: string;
}

export interface BackupStorage {
  readonly sources: Readonly<Record<string, number>>;
  readonly sourcesBytes: number;
  readonly backupsBytes: number;
  readonly count: number;
  readonly free: number | null;
  readonly total: number | null;
  readonly projection: number;
  readonly minimumBytes: number;
  readonly low: boolean;
}

export type TestLight = "green" | "yellow" | "red";

export interface BackupStatus {
  readonly last: { readonly name: string; readonly end: string; readonly kind: BackupKind } | null;
  readonly failure: {
    readonly at: string;
    readonly kind: BackupKind;
    readonly reason: ServerMessage;
  } | null;
  readonly tooOld: boolean;
  readonly planActive: boolean;
  readonly emergencySheet: boolean;
  readonly key: boolean;
  readonly fingerprint: string | null;
  readonly location: {
    readonly folder: string;
    readonly sameDisk: boolean | null;
    readonly sources: ReadonlyArray<{ readonly name: string; readonly sameDisk: boolean | null }>;
  };
  readonly test: {
    readonly light: TestLight | null;
    readonly last: (BackupTest & { readonly name: string }) | null;
    readonly plan: TestPlan;
  };
  readonly keepOnlyNewest: {
    readonly set: boolean;
    readonly possible: boolean;
    readonly effective: boolean;
  };
}

/** `GET <api>`: everything the page shows. */
export interface BackupAnswer {
  readonly run: BackupRun | null;
  readonly restore: RestoreRun | null;
  readonly list: readonly BackupEntry[];
  readonly plan: BackupPlan;
  readonly testPlan: TestPlan;
  readonly storage: BackupStorage;
  readonly status: BackupStatus;
}

/** `POST <api>/<name>/compare`: what a restore of this backup would do. */
export interface BackupComparison {
  readonly name: string;
  readonly metadata: BackupMetadata | null;
  readonly versions: ReadonlyArray<{
    readonly what: string;
    readonly then: string;
    readonly now: string;
    readonly same: boolean;
  }>;
  readonly problems: readonly ServerMessage[];
  readonly notes: readonly ServerMessage[];
  readonly needsKey: boolean;
}

/** An error answer of the server. */
export interface BackupErrorAnswer {
  readonly error: ServerMessage;
  readonly problems?: readonly ServerMessage[];
  readonly beforeFailed?: boolean;
  readonly needsKey?: boolean;
}

/** Longest "What for?" (same as the server). */
export const REASON_MAX = 80;

/** Is something running that the page should follow every second? */
export const busy = (a: BackupAnswer) =>
  a.run?.status === "running" || a.restore?.status === "running";

/** When the backup started: from its metadata, else from its name (`2026-10-29_0200-…`). */
export function startOf(entry: BackupEntry): string | null {
  if (entry.metadata?.start) return entry.metadata.start;
  const m = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})/u.exec(entry.name);
  return m ? `${m[1] ?? ""}T${m[2] ?? ""}:${m[3] ?? ""}:00` : null;
}

/** Was this backup made with another key than the app's current one? */
export const otherKey = (entry: BackupEntry, status: BackupStatus) =>
  entry.fingerprint !== null &&
  status.fingerprint !== null &&
  entry.fingerprint !== status.fingerprint;

/**
 * Notices of the backup for the Workbench overview (#51): no key, failed, too old, emergency sheet
 * missing, test restore red or old, little space, same disk. `href` is where the page is.
 */
export function backupNotices(
  status: BackupStatus,
  storage: BackupStorage,
  href = "/workbench/backup",
  area = "backup",
): OverviewNotice[] {
  const action = { label: { key: "workbench.backup.notice.open" }, href };
  const notices: OverviewNotice[] = [];
  const add = (key: string, level: OverviewNotice["level"], date?: string) => {
    notices.push({
      key: `backup.${key}`,
      level,
      area,
      text: { key: `workbench.backup.notice.${key}` },
      action,
      ...(date ? { date } : {}),
    });
  };
  if (!status.key) add("no-key", "bad");
  if (status.failure) add("failed", "bad", status.failure.at);
  else if (status.tooOld) add("old", "bad");
  if (status.key && !status.emergencySheet) add("sheet", "warn");
  if (status.test.light === "red") add("test-failed", "bad", status.test.last?.at);
  else if (status.test.light === "yellow") add("test-old", "warn");
  if (storage.low) add("space", "warn");
  if (status.location.sameDisk) add("same-disk", "info");
  if (status.key && !status.planActive && status.emergencySheet) add("plan-off", "info");
  return notices;
}
