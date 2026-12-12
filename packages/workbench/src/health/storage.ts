/**
 * System health → storage per folder (#65). From Ablago (motom001/dms), paths
 * server/src/dateien/speicherplatz.ts and server/src/dateien/ordner.ts (measuring only).
 *
 * Two thresholds per installation: below the warning the overview shows a notice; below the limit
 * the level is "limit", and the app decides what follows (Ablago stops uploads and starts the
 * maintenance mode; that stays Ablago's own). Mails to the admins come later through the server's
 * mail (#35).
 */
import { stat, statfs } from "node:fs/promises";
import {
  checkStorageSettings,
  STORAGE_DEFAULT,
  toBytes,
  type FolderState,
  type StorageLevel,
  type StorageSettings,
  type StorageState,
} from "./health.js";

/** A folder the app keeps data in. */
export interface Folder {
  readonly id: string;
  readonly path: string;
  /** Text key of its name; default `workbench.health.folder.<id>`. */
  readonly label?: string;
}

/** Size and free bytes of the disk a path is on. */
export type Measurer = (path: string) => Promise<{ total: number; free: number }>;
export const statfsMeasurer: Measurer = async (path) => {
  const f = await statfs(path);
  return { total: f.blocks * f.bsize, free: f.bavail * f.bsize };
};
/** Id of the disk a path is on (same id = same disk). */
export type DeviceOf = (path: string) => Promise<string | null>;
export const statDevice: DeviceOf = async (path) => {
  try {
    return String((await stat(path)).dev);
  } catch {
    return null;
  }
};

/** Small settings as JSON values: the same shape as the `Store` port of the Workbench. */
export interface SettingsStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

export const STORAGE_KEY = "workbench.health.storage";

export interface StorageOptions {
  readonly folders: readonly Folder[];
  readonly store: SettingsStore;
  readonly measurer?: Measurer;
  readonly device?: DeviceOf;
  readonly clock?: () => Date;
}

export interface StorageWatch {
  settings(): Promise<StorageSettings>;
  /** Checks and keeps new thresholds; the text key of the problem when they do not fit. */
  save(value: unknown): Promise<StorageState | { readonly problem: string }>;
  measure(): Promise<StorageState>;
}

export function createStorageWatch(options: StorageOptions): StorageWatch {
  const measurer = options.measurer ?? statfsMeasurer;
  const device = options.device ?? statDevice;
  const clock = options.clock ?? (() => new Date());

  const watch: StorageWatch = {
    async settings() {
      const kept = await options.store.get<Partial<StorageSettings>>(STORAGE_KEY);
      return {
        warning: { ...STORAGE_DEFAULT.warning, ...kept?.warning },
        limit: { ...STORAGE_DEFAULT.limit, ...kept?.limit },
      };
    },
    async save(value) {
      const checked = checkStorageSettings(value, await watch.settings());
      if ("problem" in checked) return checked;
      await options.store.set(STORAGE_KEY, checked);
      return watch.measure();
    },
    async measure() {
      const settings = await watch.settings();
      const folders = await Promise.all(
        options.folders.map(async (folder): Promise<FolderState> => {
          let total: number | null = null;
          let free: number | null = null;
          try {
            ({ total, free } = await measurer(folder.path));
          } catch {
            // Folder missing or not readable: not measurable, nothing guessed.
          }
          const base = {
            id: folder.id,
            label: folder.label ?? `workbench.health.folder.${folder.id}`,
            path: folder.path,
            total,
            free,
            used: total !== null && free !== null ? Math.max(0, total - free) : null,
            device: await device(folder.path),
          };
          if (total === null || free === null)
            return { ...base, level: null, warnBytes: null, limitBytes: null };
          const warnBytes = toBytes(settings.warning, total);
          const limitBytes = toBytes(settings.limit, total);
          const level: StorageLevel =
            free < limitBytes ? "limit" : free < warnBytes ? "warning" : "ok";
          return { ...base, level, warnBytes, limitBytes };
        }),
      );
      const level: StorageLevel = folders.some((f) => f.level === "limit")
        ? "limit"
        : folders.some((f) => f.level === "warning")
          ? "warning"
          : "ok";
      return { level, measured: clock().toISOString(), folders, settings };
    },
  };
  return watch;
}
