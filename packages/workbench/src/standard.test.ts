import { describe, expect, it } from "vitest";
import { isIconName } from "@basis-app/ui";
import { createAreaList } from "./areas.js";
import { forEveryone } from "./customise.js";
import { searchWorkbench } from "./search.js";
import { STANDARD_AREAS, standardAreas, type StandardArea, type StandardShow } from "./standard.js";
import { createTexts } from "./texts/texts.js";

const all = (show: StandardShow) =>
  Object.fromEntries(STANDARD_AREAS.map((path) => [path, show])) as Record<
    StandardArea,
    StandardShow
  >;
const visible = (areas: ReturnType<typeof createAreaList>, level: string) =>
  areas
    .all()
    .map((a) => a.path)
    .filter((path) => forEveryone(areas, { level, on: [], off: [] }, path));

describe("standard areas (#727)", () => {
  it("bring an icon, a name and a description in both languages", () => {
    const areas = createAreaList({ areas: standardAreas(all("shown")) });
    for (const language of ["en", "de"]) {
      const texts = createTexts(language);
      for (const path of STANDARD_AREAS) {
        expect(areas.name(path, texts), `${language} ${path}`).not.toContain("workbench.");
        expect(isIconName(areas.get(path)?.icon ?? ""), path).toBe(true);
        expect(areas.when(path, texts), `${language} ${path}`).not.toBe("");
      }
    }
  });

  it("show at every level, or only at the last one when hidden", () => {
    const areas = createAreaList({
      areas: standardAreas({ ...all("shown"), region: "hidden", "maintenance-mode": "hidden" }),
    });
    for (const level of ["start", "household", "business"]) {
      expect(visible(areas, level)).not.toContain("region");
      expect(visible(areas, level)).not.toContain("maintenance-mode");
      expect(visible(areas, level)).toHaveLength(STANDARD_AREAS.length - 1);
    }
    // One more than named: the users bring the sign-in protection along.
    expect(visible(areas, "all")).toHaveLength(STANDARD_AREAS.length + 1);
  });

  it("bring the sign-in protection with the users, shown and hidden alike", () => {
    const withUsers = (users: StandardShow) =>
      createAreaList({ areas: standardAreas({ ...all("shown"), users }) });
    expect(visible(withUsers("shown"), "start")).toContain("sign-in-protection");
    expect(visible(withUsers("hidden"), "start")).not.toContain("sign-in-protection");
    expect(visible(withUsers("hidden"), "all")).toContain("sign-in-protection");
    expect(withUsers("none").get("sign-in-protection")).toBeUndefined();
  });

  it("are found by the search and shown by an admin while hidden", () => {
    const areas = createAreaList({ areas: standardAreas(all("hidden")) });
    const hits = searchWorkbench({
      areas,
      texts: createTexts("en"),
      managed: null,
      query: "maintenance mode",
    });
    expect(hits[0]?.href).toBe("/workbench/maintenance-mode");
    const view = { level: "household", on: ["maintenance-mode"], off: [] };
    expect(forEveryone(areas, view, "maintenance-mode")).toBe(true);
    expect(forEveryone(areas, view, "region")).toBe(false);
  });

  it("follow the app's own levels and leave out what it does not have", () => {
    const levels = ["few", "many"];
    const areas = createAreaList({
      levels,
      areas: standardAreas({ ...all("hidden"), users: "none" }, levels),
    });
    expect(areas.get("users")).toBeUndefined();
    expect(visible(areas, "few")).toEqual([]);
    expect(visible(areas, "many")).toHaveLength(STANDARD_AREAS.length - 1);
  });
});
