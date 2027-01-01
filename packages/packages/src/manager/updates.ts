/**
 * Search for new versions of installed packages and update all of them with one shared preview. The search runs on
 * a button press; a daily check can be switched on (off by default) and only leaves a notice: updating stays a
 * click, nothing is installed in the background. Versions pinned in `no_update` of the catalogue are never offered.
 * From Ablago (motom001/dms), paths server/src/pakete/update-werte.ts and verwaltung/update-neu.ts.
 */
import type { Catalogue } from "../catalogue.js";
import { pinnedWithoutUpdate } from "../catalogue.js";
import type { Catalogues } from "../catalogues.js";
import type { Actor, AppInfo, Logger, Store } from "../ports.js";
import { appFits, cataloguePackageFor, compareVersions, type NewVersion } from "../versions.js";
import type { PackageManager } from "./manager.js";
import type { InstallPlan, InstalledPackage } from "./types.js";

export const UPDATE_SETTINGS_KEY = "packages.updateCheck";
export const UPDATES_FOUND_KEY = "packages.updatesFound";
export const DAY_MS = 24 * 60 * 60_000;

export interface UpdateSettings {
  /** Check once a day and show a notice. Off by default. */
  daily: boolean;
  changedBy?: string;
  changed?: string;
}

export interface UpdateSearch {
  checked: string;
  updates: NewVersion[];
  /** Catalogues that could not be fetched: their packages are not marked. */
  errors: Array<{ url: string; error: string }>;
}

export interface UpdatesOptions {
  manager: PackageManager;
  catalogues: Catalogues;
  store: Store;
  logger: Logger;
  app: AppInfo;
  now?: () => number;
}

/**
 * Newer versions per installed package from catalogues: the newest version in the catalogue it came from that fits
 * the app and is not pinned without an update path; a package that moved to a new id (`replaces`) counts too.
 */
export function updatesFor(
  installed: readonly InstalledPackage[],
  catalogues: ReadonlyArray<{ url: string; catalogue: Catalogue | null }>,
  appVersion: string,
): NewVersion[] {
  const out: NewVersion[] = [];
  for (const p of installed) {
    if (p.origin.kind !== "catalogue") continue;
    const url = p.origin.url;
    const k = catalogues.find((x) => x.url === url)?.catalogue;
    const kp = k ? cataloguePackageFor(k, p.id) : undefined;
    if (!k || !kp) continue;
    const v = [...kp.versions]
      .sort((a, b) => compareVersions(b.version, a.version))
      .find((x) => appFits(appVersion, x.app) && !pinnedWithoutUpdate(k, kp.id, x.version));
    if (v && (kp.id !== p.id || compareVersions(v.version, p.version) > 0))
      out.push({
        id: kp.id,
        name: kp.name,
        installed: p.version,
        available: v.version,
        source: url,
      });
  }
  return out;
}

export class PackageUpdates {
  constructor(private readonly o: UpdatesOptions) {}

  private now() {
    return this.o.now?.() ?? Date.now();
  }

  async settings(): Promise<UpdateSettings> {
    return (await this.o.store.get<UpdateSettings>(UPDATE_SETTINGS_KEY)) ?? { daily: false };
  }

  async setDaily(daily: boolean, by: Actor): Promise<UpdateSettings> {
    const s: UpdateSettings = {
      daily,
      changedBy: by.name ?? by.id,
      changed: new Date(this.now()).toISOString(),
    };
    await this.o.store.set(UPDATE_SETTINGS_KEY, s);
    if (!daily) await this.o.store.set(UPDATES_FOUND_KEY, undefined);
    this.o.logger.info(
      "Daily update check switched",
      { daily, by: s.changedBy },
      "workbench.log.line.package-daily-check",
    );
    return s;
  }

  /** "Search for new versions": fetches every enabled catalogue and marks the installed packages with a newer one. */
  async search(): Promise<UpdateSearch> {
    const { catalogues } = await this.o.catalogues.fetchAll(true);
    const installed = await this.o.manager.installed();
    const found: UpdateSearch = {
      checked: new Date(this.now()).toISOString(),
      updates: updatesFor(installed, catalogues, this.o.app.version),
      errors: catalogues.filter((c) => c.error).map((c) => ({ url: c.url, error: c.error! })),
    };
    return found;
  }

  /** "Update all": one shared preview for every package with a newer version (or the ones named). */
  async planAll(by: Actor, ids?: readonly string[]): Promise<InstallPlan> {
    const { updates } = await this.search();
    const chosen = updates.filter((u) => !ids || ids.includes(u.id));
    return this.o.manager.planInstall(
      chosen.map((u) => ({ id: u.id, version: u.available, source: u.source })),
      by,
    );
  }

  /** The notice of the daily check: only while it is on and found something. */
  async notice(): Promise<UpdateSearch | null> {
    if (!(await this.settings()).daily) return null;
    const f = await this.o.store.get<UpdateSearch>(UPDATES_FOUND_KEY);
    return f && f.updates.length ? f : null;
  }

  /** One run of the daily check: searches only when it is switched on, and keeps what it found for the notice. */
  async dailyCheck(): Promise<UpdateSearch | null> {
    if (!(await this.settings()).daily) return null;
    try {
      const found = await this.search();
      await this.o.store.set(UPDATES_FOUND_KEY, found);
      if (found.updates.length)
        this.o.logger.info(
          "New package versions found",
          { count: found.updates.length },
          "workbench.log.line.package-updates-found",
        );
      return found;
    } catch (e) {
      this.o.logger.warn(
        "Daily update check failed",
        { error: (e as Error).message },
        "workbench.log.line.package-check-failed",
      );
      return null;
    }
  }

  /** Starts the timer of the daily check (it does nothing while switched off). Returns a function that stops it. */
  startDaily(intervalMs = DAY_MS): () => void {
    const timer = setInterval(() => void this.dailyCheck(), intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }
}
