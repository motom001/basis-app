/**
 * Customise the Workbench: which areas stand in the navigation. From Ablago (motom001/dms), path
 * shared/src/werkbankansicht.ts (`WerkbankAnsicht`, `EigeneAnsicht`, `fuerAlle`, `sichtbar`,
 * `ansichtAus`).
 *
 * Hiding is navigation only: nothing is switched off, links and search still reach a hidden area,
 * and notices of the overview always show. The installation has a level (preset) plus areas shown
 * or hidden for everyone; each person may choose their own level and show further areas for
 * themselves. Without an own level a person follows the installation, also when it changes later.
 */
import { CUSTOMISE, OVERVIEW, type AreaList } from "./areas.js";

/** For the whole installation: a level plus differences from it. */
export interface InstallationView {
  readonly level: string;
  readonly on: readonly string[];
  readonly off: readonly string[];
}

/** Per person: an own level (without it the installation's) and areas shown only for them. */
export interface OwnView {
  readonly on: readonly string[];
  readonly level?: string;
}

/** What `GET <api>/view` answers. */
export interface ViewAnswer {
  readonly installation: InstallationView;
  /** Has anyone chosen a view for the installation yet? */
  readonly configured: boolean;
  readonly own: OwnView;
  /** Areas that are set up (they say so through the `Areas` port), to say "3 of them set up". */
  readonly setUp: readonly string[];
  /** May this person change the view for everyone (full admin rights only)? */
  readonly mayChangeAll: boolean;
}

/** Without a setting every area stays visible: nothing changes for existing installations. */
export const allVisible = (list: AreaList): InstallationView => ({
  level: list.levels[list.levels.length - 1] as string,
  on: [],
  off: [],
});

const paths = (list: AreaList, value: unknown): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((x): x is string => typeof x === "string")
            .map((x) => list.movedTo(x) ?? x)
            .filter((x) => list.get(x) !== undefined),
        ),
      ]
    : [];

/** Reads a stored value; unknown areas drop out. `null` = not set yet (or not valid). */
export function readInstallation(list: AreaList, value: unknown): InstallationView | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if (typeof o.level !== "string" || !list.levels.includes(o.level)) return null;
  return { level: o.level, on: paths(list, o.on), off: paths(list, o.off) };
}

export function readOwn(list: AreaList, value: unknown): OwnView {
  const o = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const level = typeof o.level === "string" && list.levels.includes(o.level) ? o.level : undefined;
  return { on: paths(list, o.on), ...(level ? { level } : {}) };
}

/** Visible for everyone (installation). */
export function forEveryone(list: AreaList, view: InstallationView, path: string): boolean {
  if (path === OVERVIEW || path === CUSTOMISE) return true;
  if (view.off.includes(path)) return false;
  return view.on.includes(path) || list.inLevel(view.level, path);
}

/**
 * Visible for this person: the installation, with their own level instead when they chose one
 * (what is shown or hidden for everyone still holds), plus their own additions.
 */
export const visibleFor = (
  list: AreaList,
  installation: InstallationView,
  own: OwnView,
  path: string,
) =>
  forEveryone(list, own.level ? { ...installation, level: own.level } : installation, path) ||
  own.on.includes(path);

/** Stores only the differences from the level. */
export function viewFrom(
  list: AreaList,
  level: string,
  visible: Iterable<string>,
): InstallationView {
  const shown = new Set(visible);
  const areas = list.all().filter((a) => !a.searchOnly);
  return {
    level,
    on: areas.filter((a) => shown.has(a.path) && !list.inLevel(level, a.path)).map((a) => a.path),
    off: areas.filter((a) => !shown.has(a.path) && list.inLevel(level, a.path)).map((a) => a.path),
  };
}
