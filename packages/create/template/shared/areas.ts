/**
 * The areas of the Workbench, where the app is run. Browser and server read the same list. An area of the
 * app's own goes here too (`{ path: "shelves", group: "own", middle: true }`, with its texts and content);
 * what people do every day belongs into the work area (`work.ts`).
 */
import { createAreaList, standardAreas } from "@basis-app/workbench";

export const areas = createAreaList({
  groups: ["accounts", "settings", "maintenance"],
  areas: standardAreas({
    // What every app has. An area few people need is `hidden`, not gone: the search finds it, and an admin
    // shows it under "Customise Workbench".
    users: "shown",
    region: "hidden",
    languages: "hidden",
    designs: "hidden",
    logging: "shown",
    log: "shown",
    errors: "shown",
    "maintenance-mode": "hidden",
    health: "shown",
    versions: "shown",
  }),
});

/** What the navigation shows until an admin chooses otherwise; only the last level, "all", shows the hidden areas. */
export const START_LEVEL = "household";
