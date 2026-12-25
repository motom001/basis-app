/** The areas of the Workbench: the app's own first, then the standard ones. Browser and server read the same list. */
import {
  createAreaList,
  DESIGNS_AREA,
  LANGUAGES_AREA,
  REGION_AREA,
  USERS_AREA,
} from "@basis-app/workbench";

export const areas = createAreaList({
  groups: ["own", "accounts", "settings", "maintenance"],
  areas: [
    { path: "notes", group: "own", middle: true, counter: "notes", onTheGo: 1 },
    USERS_AREA,
    REGION_AREA,
    LANGUAGES_AREA,
    DESIGNS_AREA,
    { path: "log", group: "maintenance", middle: true },
    { path: "errors", group: "maintenance", middle: true, counter: "errors" },
    { path: "versions", group: "maintenance" },
  ],
});
