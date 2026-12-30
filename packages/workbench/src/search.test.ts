import { describe, expect, it } from "vitest";
import { createAreaList } from "./areas.js";
import { DESIGNS_AREA } from "./designs.js";
import { LANGUAGES_AREA } from "./languages.js";
import { REGION_AREA } from "./region.js";
import { STANDARD_SETTINGS, searchWorkbench } from "./search.js";
import { createTexts } from "./texts/texts.js";

const areas = createAreaList({
  areas: [
    REGION_AREA,
    LANGUAGES_AREA,
    DESIGNS_AREA,
    { path: "backup", group: "maintenance" },
    { path: "users", group: "accounts" },
  ],
});
const find = (
  query: string,
  {
    language = "en",
    managed = null as string[] | null | undefined,
    entries = undefined as never,
  } = {},
) =>
  searchWorkbench({
    areas,
    texts: createTexts(language),
    managed,
    query,
    ...(entries ? { entries } : {}),
  });
const names = (...of: Parameters<typeof find>) =>
  find(...of).map((h) => [h.path, h.label].filter(Boolean).join(" › "));

describe("search over the Workbench (#577)", () => {
  it("finds areas by name first, and the settings on their pages", () => {
    expect(names("designs")[0]).toBe("Designs");
    // The area itself comes after it: its "when" names the time zone too.
    expect(names("time zone")).toEqual(["Region › Time zone", "Region"]);
    expect(find("time zone")[0]?.href).toBe("/workbench/region");
  });

  it("works in both languages, without accents and with parts of long words", () => {
    expect(names("wochrung", { language: "de" })).toEqual([]);
    expect(names("wahrung", { language: "de" })).toContain("Region › Standardwährung");
    expect(names("primarfarbe", { language: "de" })).toEqual(["Designs › Primärfarbe"]);
  });

  it("needs every word; the area's name helps but does not bring all its settings", () => {
    expect(names("region zone")).toEqual(["Region › Time zone"]);
    expect(names("region")).toEqual(["Region"]);
    expect(names("zone colours")).toEqual([]);
    expect(names("  ")).toEqual([]);
  });

  it("finds only what the person may open, and nothing before that is known", () => {
    expect(names("time zone", { managed: ["designs"] })).toEqual([]);
    expect(names("designs", { managed: ["designs"] })[0]).toBe("Designs");
    expect(
      searchWorkbench({ areas, texts: createTexts("en"), managed: undefined, query: "designs" }),
    ).toEqual([]);
  });

  it("takes entries of the app, each with a page of its own", () => {
    const entries = [
      { area: "users", id: "a 1", title: "Lea Muster", also: ["lea@example.org"], sub: "User" },
      { area: "elsewhere", title: "Lea" },
    ] as never;
    expect(find("lea@example", { entries })).toEqual([
      {
        id: "users/a 1/Lea Muster",
        label: "Lea Muster",
        path: createTexts("en").t("workbench.area.users.name"),
        sub: "User",
        href: "/workbench/users/a%201",
      },
    ]);
  });

  it("names every standard setting in both languages", () => {
    for (const language of ["en", "de"]) {
      const texts = createTexts(language);
      for (const key of Object.values(STANDARD_SETTINGS).flat())
        expect(texts.has(`workbench.${key}`), `${language} ${key}`).toBe(true);
    }
  });
});
