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
import { resolve } from "node:path";
import type { Mount } from "./mounts.js";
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
  /** Folders mounted into the container, shown besides those the app names: `mountedFolders()`. */
  readonly mounts?: () => readonly Mount[];
  /** A disk that does not answer in so many ms, such as a lost network drive, is not measurable. */
  readonly patience?: number;
  readonly clock?: () => Date;
}

export interface StorageWatch {
  settings(): Promise<StorageSettings>;
  /** Checks and keeps new thresholds; the text key of the problem when they do not fit. */
  save(value: unknown): Promise<StorageState | { readonly problem: string }>;
  /** The app's folders; with `all` the mounted ones too. */
  measure(all?: boolean): Promise<StorageState>;
}

/** Whether a path is a folder: single files can be mounted too. */
const isFolder = async (path: string) => (await stat(path)).isDirectory();

/**
 * Asks at most once at a time per path and gives up waiting after a while. A network drive that is gone can
 * hold a question for minutes; asking again and again would block every other access to files.
 */
function patient<T>(ask: (path: string) => Promise<T>, patience: number) {
  const open = new Map<string, Promise<T>>();
  return async (path: string): Promise<T> => {
    let question = open.get(path);
    if (!question) {
      question = ask(path).finally(() => open.delete(path));
      // Whoever gave up waiting does not hear of a late failure.
      question.catch(() => {});
      open.set(path, question);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${path} does not answer`)), patience);
    });
    try {
      return await Promise.race([question, late]);
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createStorageWatch(options: StorageOptions): StorageWatch {
  const patience = options.patience ?? 3000;
  const measurer = patient(options.measurer ?? statfsMeasurer, patience);
  const device = patient(options.device ?? statDevice, patience);
  const folderAt = patient(isFolder, patience);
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
      return watch.measure(true);
    },
    async measure(all = false) {
      const settings = await watch.settings();
      const named = new Set(options.folders.map((folder) => resolve(folder.path)));
      const mounts = all ? (options.mounts?.() ?? []).filter(({ path }) => !named.has(path)) : [];
      const extra = await Promise.all(
        // One that does not answer stays in the list as not measurable.
        mounts.map(async (one) => ((await folderAt(one.path).catch(() => true)) ? [one] : [])),
      );
      const asked: readonly (Folder & {
        readonly mounted?: boolean;
        readonly readOnly?: boolean;
      })[] = [
        ...options.folders,
        ...extra.flat().map(({ path, readOnly }) => ({
          id: `mount:${path}`,
          path,
          label: path,
          mounted: true,
          readOnly,
        })),
      ];
      const folders = await Promise.all(
        asked.map(async (folder): Promise<FolderState> => {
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
            ...(folder.mounted ? { mounted: true } : {}),
            total,
            free,
            used: total !== null && free !== null ? Math.max(0, total - free) : null,
            device: await device(folder.path).catch(() => null),
          };
          if (total === null || free === null || folder.readOnly)
            return { ...base, level: null, warnBytes: null, limitBytes: null };
          const warnBytes = toBytes(settings.warning, total);
          const limitBytes = toBytes(settings.limit, total);
          const level: StorageLevel =
            free < limitBytes ? "limit" : free < warnBytes ? "warning" : "ok";
          return { ...base, level, warnBytes, limitBytes };
        }),
      );
      const own = folders.filter((folder) => !folder.mounted);
      const level: StorageLevel = own.some((f) => f.level === "limit")
        ? "limit"
        : own.some((f) => f.level === "warning")
          ? "warning"
          : "ok";
      return { level, measured: clock().toISOString(), folders, settings };
    },
  };
  return watch;
}
