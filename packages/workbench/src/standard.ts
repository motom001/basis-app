/**
 * The standard areas: what the Workbench of every app brings. The app says for each one whether it shows from the
 * start. Hidden is not gone: search and links reach the area, "Show hidden areas" and "Customise Workbench" show it.
 */
import { DEFAULT_LEVELS, type AreaDefinition } from "./areas.js";
import { DESIGNS_AREA } from "./designs.js";
import { HEALTH_AREA } from "./health/health.js";
import { LANGUAGES_AREA } from "./languages.js";
import { LOGGING_AREA } from "./log/area.js";
import { MAINTENANCE_AREA } from "./maintenance/maintenance.js";
import { REGION_AREA } from "./region.js";
import { USERS_AREA } from "./users/users.js";

export const LOG_AREA: AreaDefinition = {
  path: "log",
  icon: "scroll-text",
  group: "maintenance",
  middle: true,
};
export const ERRORS_AREA: AreaDefinition = {
  path: "errors",
  icon: "triangle-alert",
  group: "maintenance",
  middle: true,
  counter: "errors",
};
export const VERSIONS_AREA: AreaDefinition = {
  path: "versions",
  icon: "package",
  group: "maintenance",
};

/** In the order of the navigation. A new one goes here; every app is then asked for it by its type check. */
const STANDARD = {
  // Brings the sign-in protection along, shown or hidden with it: no app has the one without the other.
  users: USERS_AREA,
  region: REGION_AREA,
  languages: LANGUAGES_AREA,
  designs: DESIGNS_AREA,
  logging: LOGGING_AREA,
  log: LOG_AREA,
  errors: ERRORS_AREA,
  "maintenance-mode": MAINTENANCE_AREA,
  health: HEALTH_AREA,
  versions: VERSIONS_AREA,
} as const satisfies Readonly<Record<string, AreaDefinition>>;

export type StandardArea = keyof typeof STANDARD;
export const STANDARD_AREAS = Object.keys(STANDARD) as readonly StandardArea[];

/**
 * - `shown`: in the navigation, at every level.
 * - `hidden`: there, but in the navigation only at the last level or once somebody shows it.
 * - `none`: the app does not have it. Only when it cannot work there; the app's `AGENTS.md` says why.
 */
export type StandardShow = "shown" | "hidden" | "none";

/**
 * The standard areas for `createAreaList({ areas: [...standardAreas({ … }), …] })`. Every one has to be named, so
 * none is forgotten. Give `createWorkbenchServer` a `defaultLevel` below the last one: the last level shows everything.
 */
export function standardAreas(
  show: Readonly<Record<StandardArea, StandardShow>>,
  /** The levels of the app's list, when it has its own. */
  levels: readonly string[] = DEFAULT_LEVELS,
): AreaDefinition[] {
  const last = levels.at(-1);
  return STANDARD_AREAS.flatMap((path) => {
    const { from: _from, ...area }: AreaDefinition = STANDARD[path];
    if (show[path] === "none") return [];
    return [show[path] === "hidden" && last !== undefined ? { ...area, from: last } : area];
  });
}
