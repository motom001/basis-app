/**
 * The showcase's areas (#166): one of its own ("rooms"), a page of building blocks, and the
 * Workbench's standard areas an app takes over as they are.
 */
import {
  APPROVALS_AREA,
  CALL_LOG_AREA,
  LOGGING_AREA,
  createAreaList,
  DESIGNS_AREA,
  LANGUAGES_AREA,
  MAINTENANCE_AREA,
  REGION_AREA,
  RIGHTS_AREA,
  TIPS_AREA,
  TOURS_AREA,
  CONNECTIONS_AREA,
  USERS_AREA,
  type AreaDefinition,
} from "@basis-app/workbench";

export const SHOWCASE_AREAS: readonly AreaDefinition[] = [
  { path: "rooms", group: "home", middle: true, counter: "rooms", onTheGo: 1 },
  { path: "blocks", group: "home", onTheGo: 2 },
  {
    path: "packages",
    group: "build",
    middle: true,
    counter: "packages",
    onTheGo: 4,
    sensitive: true,
  },
  // Several instances of a package (ADR 0004): one connection per device.
  { ...CONNECTIONS_AREA, sensitive: true },
  // Every tool, to look through and call over the REST API (ADR 0005).
  { path: "tools", group: "build", middle: true },
  TOURS_AREA,
  TIPS_AREA,
  USERS_AREA,
  REGION_AREA,
  RIGHTS_AREA,
  APPROVALS_AREA,
  LOGGING_AREA,
  CALL_LOG_AREA,
  { path: "ai-assistants", group: "settings", middle: true },
  // Every API key of the REST API, whoever made it (#319).
  { path: "api-keys", group: "settings", middle: true },
  // Hidden at the showcase's level "household", to show "Show … hidden areas" in the navigation.
  { ...LANGUAGES_AREA, from: "business" },
  { ...DESIGNS_AREA, from: "business" },
  { path: "backup", group: "data", help: "backup" },
  { path: "log", group: "maintenance", middle: true, onTheGo: 3 },
  { path: "calls", group: "maintenance", middle: true },
  { path: "errors", group: "maintenance", middle: true, counter: "errors" },
  MAINTENANCE_AREA,
  { path: "versions", group: "maintenance" },
  { path: "health", group: "maintenance" },
  { path: "services", group: "maintenance", from: "business" },
];

/** `base`: the path the site is served under, e.g. "/basis-app/". */
export const showcaseAreas = (base: string) =>
  createAreaList({
    base: `${base}workbench`,
    groups: ["home", "build", "accounts", "data", "settings", "maintenance"],
    areas: SHOWCASE_AREAS,
  });
