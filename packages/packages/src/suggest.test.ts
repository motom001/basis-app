import { describe, expect, it } from "vitest";
import { readCatalogue, type Catalogue } from "./catalogue.js";
import { suggestPackages } from "./suggest.js";
import { demoCatalogue } from "./test-support.js";

/** The made-up catalogue with a few more packages of the demo house. */
function catalogue(): Catalogue {
  const raw = demoCatalogue();
  const base = raw.packages[0]!;
  const more = (id: string, extra: Record<string, unknown> = {}) => ({
    ...base,
    id,
    name: id,
    ...extra,
  });
  return readCatalogue({
    ...raw,
    recommended: ["lights", "garden"],
    packages: [
      ...raw.packages,
      more("weather", { goesWith: ["garden", "weather"] }),
      more("lights", { goes_with: ["sensors"] }),
      more("sensors"),
      more("pond", { replaces: ["pond_old"], goesWith: ["garden"] }),
    ],
  });
}

const ids = (list: ReturnType<typeof suggestPackages>) => list.map((s) => s.package.id);

describe("suggestPackages", () => {
  it("reads goesWith in both spellings, and none where it names itself", () => {
    const k = catalogue();
    expect(k.packages.find((p) => p.id === "weather")?.goesWith).toBeUndefined();
    expect(k.packages.find((p) => p.id === "lights")?.goesWith).toEqual(["sensors"]);
    expect(k.packages.find((p) => p.id === "pond")?.goesWith).toEqual(["garden"]);
  });

  it("suggests what goes well with an installed package, in both directions", () => {
    const k = catalogue();
    expect(ids(suggestPackages(k, { installed: ["lights", "a", "b"] }))).toEqual(["sensors"]);
    const got = suggestPackages(k, { installed: ["garden", "a", "b"] });
    expect(ids(got)).toEqual(["pond"]);
    expect(got[0]!.because).toEqual({ kind: "goes-with", with: ["garden"] });
  });

  it("puts the app's hints first, with their reason, and skips unknown ids", () => {
    const got = suggestPackages(catalogue(), {
      installed: ["garden", "a", "b"],
      hints: [{ package: "nothing" }, { package: "sensors", reason: "found" }],
    });
    expect(got.map((s) => [s.package.id, s.because.kind])).toEqual([
      ["sensors", "hint"],
      ["pond", "goes-with"],
    ]);
    expect(got[0]!.because).toEqual({ kind: "hint", reason: "found" });
  });

  it("leaves out what runs, what replaces something that runs, and what someone dismissed", () => {
    const k = catalogue();
    expect(ids(suggestPackages(k, { installed: ["garden", "pond_old", "x"] }))).toEqual([]);
    expect(
      ids(suggestPackages(k, { installed: ["garden", "a", "b"], dismissed: ["pond"] })),
    ).toEqual([]);
  });

  it("offers an add-on only where its base runs", () => {
    const k = catalogue();
    const got = suggestPackages(k, { installed: [], hints: [{ package: "garden.herbs" }] });
    expect(ids(got)).not.toContain("garden.herbs");
    const withBase = suggestPackages(k, {
      installed: ["garden"],
      hints: [{ package: "garden.herbs" }],
    });
    expect(ids(withBase)[0]).toBe("garden.herbs");
  });

  it("names the catalogue's packages for the start only while little is installed", () => {
    const k = catalogue();
    const got = suggestPackages(k, { installed: [] });
    expect(got.map((s) => [s.package.id, s.because.kind])).toEqual([
      ["lights", "recommended"],
      ["garden", "recommended"],
    ]);
    expect(ids(suggestPackages(k, { installed: ["x", "y", "z"] }))).toEqual([]);
  });

  it("stops at the maximum", () => {
    const got = suggestPackages(catalogue(), {
      installed: [],
      hints: ["weather", "sensors", "pond", "lights"].map((p) => ({ package: p })),
      max: 2,
    });
    expect(ids(got)).toEqual(["weather", "sensors"]);
  });
});
