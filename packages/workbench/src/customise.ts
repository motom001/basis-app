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
export interface InstallationView extends StoredOrder {
  readonly level: string;
  readonly on: readonly string[];
  readonly off: readonly string[];
}

/** An own order of the navigation, only where it differs from the app's (#495). */
export interface StoredOrder {
  /** The groups in their order. */
  readonly groups?: readonly string[];
  /** The areas of a group in their order. */
  readonly order?: Readonly<Record<string, readonly string[]>>;
}

/** The whole order of the navigation: every group, and every area of each group. */
export interface NavigationOrder {
  readonly groups: readonly string[];
  readonly areas: Readonly<Record<string, readonly string[]>>;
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
  return {
    level: o.level,
    on: paths(list, o.on),
    off: paths(list, o.off),
    ...storedOrder(list, readOrder(list, o)),
  };
}

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];

/**
 * `known` in the wished order: unknown and repeated ones drop out, and what the wish does not name
 * follows as the app has it. So a new area comes at the end of its group after an update.
 */
function inOrder(known: readonly string[], wished: readonly string[]): string[] {
  const first = [...new Set(wished)].filter((x) => known.includes(x));
  return [...first, ...known.filter((x) => !first.includes(x))];
}

const sameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const areasOf = (list: AreaList, group: string) =>
  list
    .all()
    .filter((a) => a.group === group && !a.searchOnly)
    .map((a) => a.path);

/** The whole order from a stored one; without a stored one the app's own. */
export function navigationOrder(list: AreaList, stored: StoredOrder = {}): NavigationOrder {
  return readOrder(list, stored);
}

function readOrder(
  list: AreaList,
  stored: { readonly groups?: unknown; readonly order?: unknown },
): NavigationOrder {
  const order =
    stored.order && typeof stored.order === "object"
      ? (stored.order as Record<string, unknown>)
      : {};
  return {
    groups: inOrder(list.groups, texts(stored.groups)),
    areas: Object.fromEntries(
      list.groups.map((group) => [
        group,
        inOrder(
          areasOf(list, group),
          Object.hasOwn(order, group)
            ? texts(order[group]).map((path) => list.movedTo(path) ?? path)
            : [],
        ),
      ]),
    ),
  };
}

/** Keeps of an order only what differs from the app's own. */
export function storedOrder(list: AreaList, order: NavigationOrder): StoredOrder {
  const changed = list.groups.flatMap((group) => {
    const areas = inOrder(areasOf(list, group), order.areas[group] ?? []);
    return sameOrder(areas, areasOf(list, group)) ? [] : [[group, areas] as const];
  });
  const groups = inOrder(list.groups, order.groups);
  return {
    ...(sameOrder(groups, list.groups) ? {} : { groups }),
    ...(changed.length > 0 ? { order: Object.fromEntries(changed) } : {}),
  };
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
