/**
 * System health in one call (#724): measuring, storage and routes put together, for an app that wants the
 * standard. `createHealthServer` stays for an app that puts its own parts in.
 */
import { createLoadSampler, type LoadSampler } from "./load.js";
import { mountedFolders } from "./mounts.js";
import { createHealthServer, type HealthServer, type HealthServerOptions } from "./server.js";
import {
  createStorageWatch,
  type Folder,
  type SettingsStore,
  type StorageWatch,
} from "./storage.js";

export interface SystemHealthOptions extends Omit<HealthServerOptions, "load" | "storage"> {
  /** Keeps the thresholds: `store.settings`. */
  readonly store: SettingsStore;
  /** Where the app keeps its data, such as `{ id: "data", path: dataDir }`. Mounted ones come by themselves. */
  readonly folders: readonly Folder[];
  /** Pid of the package runner, when the app has one and it runs. */
  readonly runner?: () => number | null;
}

export interface SystemHealth extends HealthServer {
  readonly load: LoadSampler;
  readonly storage: StorageWatch;
  /** Ends the measuring. */
  stop(): void;
}

/** Measures from now on, once a minute. */
export function createSystemHealth({
  store,
  folders,
  runner,
  ...options
}: SystemHealthOptions): SystemHealth {
  const load = createLoadSampler(runner ? { runner } : {});
  const storage = createStorageWatch({ folders, store, mounts: mountedFolders() });
  load.start();
  return {
    ...createHealthServer({ ...options, load, storage }),
    load,
    storage,
    stop: () => load.stop(),
  };
}
