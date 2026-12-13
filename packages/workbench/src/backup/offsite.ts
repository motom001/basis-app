/**
 * The off-site copy on the backup page (#201): the answers of `@basis-app/server`'s off-site
 * routes (`offsiteRoutes`, default `/api/backup/offsite`) as the page reads them, the calls, and
 * the notices. From Ablago (motom001/dms), paths web/src/werkbank/SicherungEntfernt.tsx and
 * web/src/api/betrieb.ts (the off-site part). No React here: the overview uses the notices too.
 */
import type { OverviewNotice } from "../overview.js";
import { jsonCall } from "./api.js";
import type { ServerText } from "./backup.js";
import { browserFetch } from "../web/fetch.js";

export type CopyStatus = "in-transit" | "copied" | "failed";

/** The state of the off-site copy of one backup. */
export interface CopyState {
  readonly status: CopyStatus;
  /** Start of the backup. */
  readonly start: string;
  /** Since when the copy is wanted. */
  readonly since: string;
  /** Last change of the state. */
  readonly at: string;
  readonly attempts: number;
  /** In transit: when the next attempt is due. */
  readonly nextTry?: string;
  /** In transit after a failed attempt, or failed: why. */
  readonly reason?: ServerText;
  /** Copied: the target confirmed the size, or the copy was read back and its SHA-256 compared. */
  readonly verified?: "size" | "checksum";
  /** Bytes sent of the running attempt, and the size. */
  readonly bytes?: number;
  readonly total?: number;
}

/** The stored target, without the password. */
export interface OffsiteTarget {
  readonly kind: "webdav";
  readonly url: string;
  readonly folder: string;
  readonly user: string;
  readonly passwordSet: boolean;
  /** Copy after every backup. */
  readonly enabled: boolean;
  /** Delete old copies at the target by the retention below; off by default. */
  readonly deleteOld: boolean;
  readonly retention: { readonly daily: number; readonly weekly: number; readonly monthly: number };
  readonly verify: "size" | "checksum";
}

/** What is sent to save the target; an empty password keeps the stored one. */
export interface OffsiteTargetInput {
  readonly url: string;
  readonly folder: string;
  readonly user: string;
  readonly password?: string;
  readonly enabled: boolean;
  readonly deleteOld: boolean;
  readonly retention: OffsiteTarget["retention"];
  readonly verify: OffsiteTarget["verify"];
}

export interface OffsiteTest {
  readonly ok: boolean;
  readonly at: string;
  readonly message: ServerText;
}

/** Fetching a backup back from the target into the backup folder. */
export interface FetchRun {
  readonly name: string;
  readonly status: "running" | "done" | "failed";
  readonly bytes: number;
  readonly total: number;
  readonly started: string;
  readonly ended?: string;
  readonly error?: ServerText;
}

export interface OffsiteStatus {
  readonly configured: boolean;
  readonly enabled: boolean;
  /** The target in words, without credentials. */
  readonly target: string | null;
  readonly last: {
    readonly name: string;
    readonly start: string;
    readonly at: string;
    readonly verified: "size" | "checksum" | null;
  } | null;
  readonly failure: {
    readonly name: string;
    readonly at: string;
    readonly reason: ServerText | null;
  } | null;
  /** A backup waits for its copy for more than 2 days. */
  readonly tooOld: boolean;
  readonly keepOnlyNewestPossible: boolean;
  readonly lastTest: OffsiteTest | null;
  readonly fetch: FetchRun | null;
}

/** What `GET /api/backup/offsite` answers. */
export interface OffsiteAnswer {
  readonly target: OffsiteTarget | null;
  readonly status: OffsiteStatus;
  readonly copies: Readonly<Record<string, CopyState>>;
}

/** A backup found at the target. */
export interface RemoteBackup {
  readonly name: string;
  readonly size: number | null;
  /** Slim metadata next to it; null: missing, then it can't be fetched back safely. */
  readonly metadata: {
    readonly file: string;
    readonly size: number;
    readonly sha256: string;
    readonly start: string;
    readonly kind: string;
    readonly encryption: { readonly method: string; readonly fingerprint: string };
  } | null;
  /** Also in the local backup folder. */
  readonly local: boolean;
}

export interface OffsiteApi {
  load(): Promise<OffsiteAnswer>;
  save(input: OffsiteTargetInput): Promise<OffsiteTarget>;
  remove(): Promise<{ removed: boolean }>;
  test(): Promise<OffsiteTest>;
  remote(): Promise<RemoteBackup[]>;
  copy(name: string): Promise<CopyState>;
  fetchBack(name: string): Promise<FetchRun>;
  fetchRun(): Promise<FetchRun | null>;
}

export function offsiteApi(
  prefix = "/api/backup/offsite",
  fetcher: typeof fetch = browserFetch,
  language = "en",
): OffsiteApi {
  const base = prefix.replace(/\/$/u, "");
  const call = jsonCall(fetcher, language);
  return {
    load: () => call<OffsiteAnswer>(base),
    save: (input) => call<OffsiteTarget>(`${base}/target`, "PUT", input),
    remove: () => call(`${base}/target`, "DELETE"),
    test: () => call<OffsiteTest>(`${base}/test`, "POST", {}),
    remote: () => call<RemoteBackup[]>(`${base}/remote`),
    copy: (name) => call<CopyState>(`${base}/copy`, "POST", { name }),
    fetchBack: (name) => call<FetchRun>(`${base}/fetch`, "POST", { name }),
    fetchRun: () => call<FetchRun | null>(`${base}/fetch`),
  };
}

/**
 * Notices about the off-site copy, for the page and the overview: a copy failed for good, nothing
 * arrived for more than 2 days, the copy is switched off. Nothing while no target is set up.
 */
export function offsiteNotices(
  status: OffsiteStatus,
  options: { readonly area?: string; readonly href?: string } = {},
): OverviewNotice[] {
  const area = options.area ?? "backup";
  const href = options.href ?? `/workbench/${area}`;
  const action = { label: { key: "workbench.backup.notice.open" }, href };
  if (!status.configured) return [];
  if (!status.enabled)
    return [
      {
        key: "backup.offsite.off",
        level: "info",
        area,
        text: { key: "workbench.backup.offsite.notice.off" },
        action,
      },
    ];
  const notices: OverviewNotice[] = [];
  if (status.failure)
    notices.push({
      key: "backup.offsite.failed",
      level: "bad",
      area,
      date: status.failure.at,
      text: status.failure.reason?.text
        ? {
            key: "workbench.backup.offsite.notice.failed",
            values: { name: status.failure.name, reason: status.failure.reason.text },
          }
        : {
            key: "workbench.backup.offsite.notice.failed-plain",
            values: { name: status.failure.name },
          },
      action,
    });
  if (status.tooOld)
    notices.push({
      key: "backup.offsite.old",
      level: "warn",
      area,
      ...(status.last ? { date: status.last.at } : {}),
      text: { key: "workbench.backup.offsite.notice.old" },
      action,
    });
  return notices;
}
