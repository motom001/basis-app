// From Ablago (motom001/dms), server/src/sicherung/sicherung-hilfen.ts (ExternStand, ExternAnbindung) and sicherung-entfernt.ts (list of a target).
/**
 * What passes between the backup and a package that keeps copies off site, and the strict reading of what a package
 * says. A package never gets the key and never another file: it reads the encrypted backup it was told about, and
 * brings back only what it was asked for.
 */
import {
  cleanSlim,
  offsiteMessageOf,
  OffsiteError,
  withoutCredentials,
  type OffsiteMessage,
  type SlimMetadata,
} from "./ports.js";

/** An installed package that keeps copies off site. */
export interface OffsitePackage {
  id: string;
  name: string;
  /** Where it sends the copies, as far as its settings say; credentials are removed before it is shown. */
  address?: string | null;
  /** It can also list the backups at its target and bring them back. */
  canFetch?: boolean;
  /** false while required settings are empty: then it is not asked and counts neither as success nor as failure. */
  ready?: boolean;
}

/** How the app talks to its packages. */
export interface PackagePort {
  installed(): Promise<OffsitePackage[]>;
  /** A backup is complete: tell these packages, with retries (an event of the app). */
  announce(name: string, metadata: SlimMetadata, packages: string[]): Promise<void>;
  /** Ask a package for `{ target?, backups: [{ name, size, metadata }] }`; the answer is read strictly. */
  list?(packageId: string, timeoutMs: number): Promise<unknown>;
  /** Ask a package to bring (more of) a backup: it answers with calls of `PackageOffsite.receive`. */
  fetch?(
    packageId: string,
    wanted: { name: string; file: string; offset: number; size: number },
    timeoutMs: number,
  ): Promise<void>;
}

export const PACKAGE_COPY_STATUS = ["waiting", "running", "copied", "verified", "failed"] as const;
export type PackageCopyStatus = (typeof PACKAGE_COPY_STATUS)[number];
/** How the package checked its copy: read back and compared, a sample of it, only the size, or not at all. */
export const PACKAGE_VERIFICATION = ["checksum", "sample", "size", "none"] as const;
export type PackageVerification = (typeof PACKAGE_VERIFICATION)[number];

/** State of the copy of one backup at one package. */
export interface PackageCopyState {
  status: PackageCopyStatus;
  verification?: PackageVerification;
  /** Start of the backup, to order the copies. */
  start: string;
  /** Since when the copy is wanted (backup finished). */
  since: string;
  /** Last change of the state. */
  at: string;
  reason?: OffsiteMessage;
  /** Failed for good: a person has to do something. */
  final?: true;
  /** The target in the package's words, without credentials. */
  target?: string;
  bytes?: number;
  total?: number;
}

export const hasArrived = (s: { status: PackageCopyStatus }) =>
  s.status === "copied" || s.status === "verified";
export const isWaiting = (s: { status: PackageCopyStatus }) =>
  s.status === "waiting" || s.status === "running";

const NAME = /^[\w.-]{1,120}$/;
export const isBackupName = (name: unknown): name is string =>
  typeof name === "string" && NAME.test(name) && !name.startsWith(".");

/** One line from a package, short and without credentials; undefined when it is empty or no text. */
export const lineOf = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim()
    ? withoutCredentials(value.trim().replace(/\s+/g, " ")).slice(0, max)
    : undefined;

const count = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

/** A report of a package about its copy, checked field by field; throws `OffsiteError` 422. */
export function readReport(input: unknown, before: PackageCopyState, at: string): PackageCopyState {
  const x = (input ?? {}) as Record<string, unknown>;
  const status = x.status as PackageCopyStatus;
  // "waiting" is ours: the package has not said anything yet.
  if (status === "waiting" || !PACKAGE_COPY_STATUS.includes(status))
    throw new OffsiteError(422, "packages.status", {
      values: PACKAGE_COPY_STATUS.slice(1).join(", "),
    });
  const verification = (x.verification ?? undefined) as PackageVerification | undefined;
  if (verification !== undefined && !PACKAGE_VERIFICATION.includes(verification))
    throw new OffsiteError(422, "packages.verification", {
      values: PACKAGE_VERIFICATION.join(", "),
    });
  const compared = verification === "checksum" || verification === "sample";
  if (status === "verified" && !compared) throw new OffsiteError(422, "packages.verifiedHow");
  if (status === "copied" && compared) throw new OffsiteError(422, "packages.copiedHow");
  const reason = lineOf(x.reason, 500);
  if (status === "failed" && !reason) throw new OffsiteError(422, "packages.failedWhy");
  const target = lineOf(x.target, 200) ?? before.target;
  const bytes = count(x.bytes);
  const total = count(x.total);
  return {
    status,
    ...(verification ? { verification } : {}),
    ...(reason ? { reason: { key: "error.other", values: { message: reason } } } : {}),
    ...(status === "failed" && x.final === true ? { final: true } : {}),
    ...(target ? { target } : {}),
    ...(bytes !== undefined ? { bytes } : {}),
    ...(total !== undefined ? { total } : {}),
    start: before.start,
    since: before.since,
    at,
  };
}

/** At most this many backups are taken from the list of one package. */
export const PACKAGE_LIST_MAX = 150;

export interface TargetList {
  target: string | null;
  backups: Array<{ name: string; size: number; metadata: SlimMetadata | null }>;
}

/** What a package lists at its target. Entries that make no sense are left out; no list at all is an error. */
export function readTargetList(raw: unknown, extension: string): TargetList {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(x.backups)) throw new OffsiteError(502, "target.badList");
  const backups = new Map<string, TargetList["backups"][number]>();
  for (const entry of x.backups.slice(0, PACKAGE_LIST_MAX * 2)) {
    const { name, size: given, metadata } = (entry ?? {}) as Record<string, unknown>;
    const size = count(given);
    if (!isBackupName(name) || size === undefined || backups.has(name)) continue;
    if (backups.size === PACKAGE_LIST_MAX) break;
    backups.set(name, { name, size, metadata: cleanSlim(metadata, `${name}${extension}`, size) });
  }
  return { target: lineOf(x.target, 200) ?? null, backups: [...backups.values()] };
}

/** Why a backup at a package's target can't be fetched back. */
export type NotFetchable =
  "cannotFetch" | "unreachable" | "notAtTarget" | "noChecksum" | "different";

/** Our own record counts more than the target's: when the two differ, nothing is fetched. */
export function whyNotFetchable(
  p: OffsitePackage,
  list: TargetList | null,
  there: TargetList["backups"][number] | undefined,
  known: SlimMetadata | null,
): NotFetchable | undefined {
  if (!p.canFetch) return "cannotFetch";
  if (!list) return "unreachable";
  if (!there) return "notAtTarget";
  if (!known) return "noChecksum";
  const same =
    there.size === known.size && (!there.metadata || there.metadata.sha256 === known.sha256);
  return same ? undefined : "different";
}

/** A message from an error of the app or a package, short and without credentials. */
export const reasonOf = offsiteMessageOf;
