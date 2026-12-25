import { describe, expect, it } from "vitest";
import { categories, filterPackages, pinnedWithoutUpdate, readCatalogue } from "./catalogue.js";
import { demoCatalogue } from "./test-support.js";

describe("catalogue", () => {
  it("reads the English format", () => {
    const k = readCatalogue(demoCatalogue());
    expect(k.packages.map((p) => p.id)).toEqual(["garden", "garden.herbs"]);
    const garden = k.packages[0]!;
    expect(garden.versions.map((v) => v.version)).toEqual(["1.1.0", "1.0.0"]);
    expect(garden.publisher).toBe("app.example");
    expect(garden.versions[0]!.contents).toEqual({ rooms: [{ key: "shed", name: "Shed" }] });
    expect(k.packages[1]!.versions[0]!.extends).toEqual({ package: "garden", group: "Beds" });
  });

  it("reads Ablago's German format", () => {
    const k = readCatalogue({
      format: 1,
      erstellt: "2026-12-01T00:00:00Z",
      quelle: "https://example.org",
      empfohlen: ["haushalt"],
      pakete: [
        {
          id: "haushalt",
          name: "Haushalt",
          beschreibung: "Beispielpaket",
          autor: { name: "Demo", github: "demo" },
          lizenz: "Apache-2.0",
          aktuell: "1.0.0",
          herausgeber: "app.ablago",
          symbol: "house",
          kuerzel: "hh",
          kategorien: ["zuhause"],
          ersetzt: ["haushalt_alt"],
          versionen: [
            {
              version: "1.0.0",
              dms: ">=0.200.0",
              abhaengigkeiten: { basis: "^1.0.0" },
              inhalt: {
                mappentypen: [
                  { schluessel: "vertrag", name: "Vertrag", erkennbarAn: "Vertrag: Laufzeit" },
                ],
                sichten: [],
                beispiele: 2,
              },
              code: false,
              stufe: "vorlagen",
              archiv: "https://example.org/haushalt-1.0.0.zip",
              sha256: "b".repeat(64),
              groesse: 4096,
              veroeffentlicht: "2026-12-01T00:00:00Z",
              quelle: "https://example.org/q",
              readme: "https://example.org/r",
              changelog: "https://example.org/c",
              ergaenzt: { paket: "basis", gruppe: "Mehr" },
            },
          ],
        },
      ],
    });
    expect(k.created).toBe("2026-12-01T00:00:00Z");
    expect(k.recommended).toEqual(["haushalt"]);
    const p = k.packages[0]!;
    expect(p).toMatchObject({
      description: "Beispielpaket",
      licence: "Apache-2.0",
      publisher: "app.ablago",
      icon: "house",
      abbreviation: "HH",
      categories: ["zuhause"],
      replaces: ["haushalt_alt"],
    });
    expect(p.versions[0]).toMatchObject({
      app: ">=0.200.0",
      dependencies: { basis: "^1.0.0" },
      contents: {
        folderTypes: [{ key: "vertrag", name: "Vertrag", recognizedBy: "Vertrag: Laufzeit" }],
        views: [],
      },
      samples: 2,
      level: "templates",
      size: 4096,
      extends: { package: "basis", group: "Mehr" },
    });
  });

  it("leaves out invalid entries, keeps the rest", () => {
    const c = demoCatalogue();
    const k = readCatalogue({
      ...c,
      packages: [
        ...c.packages,
        { id: "Bad Id", versions: [] },
        {
          ...c.packages[0],
          id: "nosha",
          versions: [{ ...c.packages[0]!.versions[0], sha256: "x" }],
        },
      ],
    });
    expect(k.packages.map((p) => p.id)).toEqual(["garden", "garden.herbs"]);
  });

  it("drops a publisher that could pass for another (punycode)", () => {
    const c = demoCatalogue(undefined, "app.xn--blago-0ra");
    expect(readCatalogue(c).packages[0]!.publisher).toBeUndefined();
  });

  it("refuses what is no catalogue or an unknown format", () => {
    expect(() => readCatalogue({ hello: 1 })).toThrow("catalogue.notCatalogue");
    expect(() => readCatalogue({ format: 2, packages: [] })).toThrow("catalogue.unknownFormat");
  });

  it("knows versions without an update path", () => {
    const k = readCatalogue({ ...demoCatalogue(), no_update: ["garden-v1.1.0"] });
    expect(pinnedWithoutUpdate(k, "garden", "1.1.0")).toBe(true);
    expect(pinnedWithoutUpdate(k, "garden", "1.0.0")).toBe(false);
  });

  it("filters by category and search", () => {
    const k = readCatalogue(demoCatalogue());
    expect(categories(k)).toEqual([
      { category: "outdoor", count: 2 },
      { category: "kitchen", count: 1 },
    ]);
    expect(filterPackages(k.packages, { category: "kitchen" }).map((p) => p.id)).toEqual([
      "garden.herbs",
    ]);
    expect(filterPackages(k.packages, { search: "WATERING" }).map((p) => p.id)).toEqual(["garden"]);
  });
});
