/**
 * System health (#65): types and thresholds that the server and the page share. From Ablago
 * (motom001/dms), path shared/src/systemlast.ts and the storage types of
 * server/src/dateien/speicherplatz.ts.
 *
 * Nothing here is guessed: a value that cannot be read stays `null` and the page says "not
 * available". Used in the browser and on the server alike: no Node here.
 */

import type { AreaDefinition } from "../areas.js";

/** The Workbench area for system health; the app adds it to its areas. */
export const HEALTH_AREA: AreaDefinition = {
  path: "health",
  icon: "activity",
  group: "maintenance",
  onTheGo: 2,
};

/** One sample (every minute). Shares in percent (0–100), network in bytes per second. */
export interface Sample {
  readonly time: string;
  readonly cpu: number | null;
  readonly memory: number | null;
  readonly rx: number | null;
  readonly tx: number | null;
  /** Of the whole server, as far as the container sees it. */
  readonly serverCpu: number | null;
  readonly serverMemory: number | null;
}

/** What the load warns about: CPU or memory high for long. */
export type LoadWarning = "cpu" | "memory";

export interface LoadState {
  /** Since the last sample (at least one second). */
  readonly now: Sample;
  readonly history: readonly Sample[];
  readonly cgroup: "v2" | "v1" | null;
  /** Cores the container may use; without a limit those of the machine. */
  readonly cores: number;
  readonly coresLimited: boolean;
  readonly memory: {
    readonly used: number | null;
    readonly limit: number | null;
    readonly unlimited: boolean;
  };
  /** Memory of the whole server in bytes; `null` when it cannot be read. */
  readonly serverMemory: { readonly used: number; readonly total: number } | null;
  /** Load of the machine (1, 5, 15 minutes) and its cores. */
  readonly loadAverage: readonly [number, number, number];
  readonly hostCores: number;
  readonly network: boolean;
  readonly warnings: readonly LoadWarning[];
}

/** A warning when a value stays this high this long ("memory above 90 % for 5 minutes"). */
export const HIGH_PERCENT = 90;
export const HIGH_MINUTES = 5;
export const HISTORY_MINUTES = 60;

/** Which values were above the threshold through the last `minutes` samples. */
export function sustainedHigh(
  history: readonly Sample[],
  minutes = HIGH_MINUTES,
  threshold = HIGH_PERCENT,
): LoadWarning[] {
  const last = history.slice(-minutes);
  if (last.length < minutes) return [];
  return (["cpu", "memory"] as const).filter((key) =>
    last.every((sample) => sample[key] !== null && (sample[key] as number) >= threshold),
  );
}

/* ---------- Processes ---------- */

/** A process in the container. Only its name: a whole command can hold secrets. */
export interface ProcessState {
  readonly pid: number;
  readonly name: string;
  /** The app itself or its package runner. */
  readonly role?: "app" | "packages";
  /** In bytes. */
  readonly memory: number | null;
  /** Percent of one core since the last sample; `null` for one that has just started. */
  readonly cpu: number | null;
}
export interface ProcessList {
  /** The busiest first. */
  readonly processes: readonly ProcessState[];
  /** How many more run than are listed. */
  readonly more: number;
}

/* ---------- Storage ---------- */

export type Unit = "percent" | "gb";
export interface Threshold {
  readonly value: number;
  readonly unit: Unit;
}
/** Warning: a notice on the overview. Limit: the app stops taking new files (its own decision). */
export interface StorageSettings {
  readonly warning: Threshold;
  readonly limit: Threshold;
}
export const STORAGE_DEFAULT: StorageSettings = {
  warning: { value: 10, unit: "percent" },
  limit: { value: 2, unit: "gb" },
};

export type StorageLevel = "ok" | "warning" | "limit";

export interface FolderState {
  readonly id: string;
  /** Text key of the folder's name, e.g. "workbench.health.folder.data"; the path of a mounted one. */
  readonly label: string;
  /** Mounted into the container, not named by the app: it is shown, but never stops the app. */
  readonly mounted?: boolean;
  readonly path: string;
  /** Size of the disk, free and used, in bytes; `null` when it cannot be measured. */
  readonly total: number | null;
  readonly free: number | null;
  readonly used: number | null;
  /** Same id = same disk: the page draws the bar once. */
  readonly device: string | null;
  readonly level: StorageLevel | null;
  readonly warnBytes: number | null;
  readonly limitBytes: number | null;
}

export interface StorageState {
  /** Of the folders the app keeps its data in. */
  readonly level: StorageLevel;
  readonly measured: string;
  readonly folders: readonly FolderState[];
  readonly settings: StorageSettings;
}

export const GB = 1024 ** 3;

/** A threshold in bytes for a disk of this size. */
export function toBytes(threshold: Threshold, total: number): number {
  return threshold.unit === "percent"
    ? Math.round((total * threshold.value) / 100)
    : Math.round(threshold.value * GB);
}

/** Checks thresholds sent by the page; the text key of the problem, or the clean settings. */
export function checkStorageSettings(
  value: unknown,
  before: StorageSettings = STORAGE_DEFAULT,
): StorageSettings | { readonly problem: string } {
  const object = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const one = (input: unknown, old: Threshold): Threshold | string => {
    const o = (input && typeof input === "object" ? input : {}) as Partial<Threshold>;
    const unit = o.unit ?? old.unit;
    if (unit !== "percent" && unit !== "gb") return "workbench.health.storage.problem.unit";
    const number = o.value === undefined ? old.value : Number(o.value);
    if (!Number.isFinite(number) || number < 0) return "workbench.health.storage.problem.number";
    if (unit === "percent" && number > 90) return "workbench.health.storage.problem.percent";
    if (unit === "gb" && number > 100_000) return "workbench.health.storage.problem.gb";
    return { value: Math.round(number * 10) / 10, unit };
  };
  const warning = one(object.warning, before.warning);
  if (typeof warning === "string") return { problem: warning };
  const limit = one(object.limit, before.limit);
  if (typeof limit === "string") return { problem: limit };
  if (warning.unit === limit.unit && warning.value < limit.value)
    return { problem: "workbench.health.storage.problem.order" };
  return { warning, limit };
}

/* ---------- Workers and queries ---------- */

/** A queue of background work of the app or of a package. */
export interface WorkerState {
  readonly id: string;
  /** Text key or plain name. */
  readonly name: string;
  /** The package it belongs to; without it the app's own. */
  readonly package?: string;
  readonly running: number;
  readonly waiting: number;
  /** How many may run at once; `null` = no limit. */
  readonly limit: number | null;
  readonly done: number;
  readonly failed: number;
  /** Refused because the queue was full. */
  readonly refused: number;
  readonly lastRun: string | null;
}

/** A slow store query, when the store can measure it (ADR 0002, section 6). */
export interface SlowQuery {
  /** The statement with its values taken out. */
  readonly query: string;
  readonly calls: number;
  readonly meanMs: number;
  readonly maxMs: number;
  readonly totalMs: number;
}

/** What `GET <api>/health` answers. */
export interface HealthAnswer {
  readonly load: LoadState;
  /** `null` when they cannot be read. */
  readonly processes: ProcessList | null;
  readonly storage: StorageState;
  readonly workers: readonly WorkerState[];
  /** `null`: the store cannot measure, the page hides the section. */
  readonly queries: readonly SlowQuery[] | null;
}
