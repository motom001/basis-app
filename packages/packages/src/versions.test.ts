// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readCatalogue } from "./catalogue.js";
import { demoCatalogue } from "./test-support.js";
import {
  appFits,
  byDependencies,
  cataloguePackageFor,
  compareVersions,
  newVersions,
  satisfies,
} from "./versions.js";

describe("versions", () => {
  it("compares", () => {
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareVersions("v1.2.3", "1.2.3-rc1")).toBe(0);
    expect(compareVersions("0.9.9", "1.0.0")).toBeLessThan(0);
  });

  it("checks ranges", () => {
    expect(satisfies("1.4.0", "^1.2.0")).toBe(true);
    expect(satisfies("2.0.0", "^1.2.0")).toBe(false);
    expect(satisfies("0.3.1", "^0.3.0")).toBe(true);
    expect(satisfies("0.4.0", "^0.3.0")).toBe(false);
    expect(satisfies("1.2.9", "~1.2.0")).toBe(true);
    expect(satisfies("1.3.0", "~1.2.0")).toBe(false);
    expect(satisfies("1.5.0", ">=1.2.0 <2.0.0")).toBe(true);
    expect(satisfies("2.0.0", ">=1.2.0 <2.0.0")).toBe(false);
    expect(satisfies("1.2.0", "1.2.0")).toBe(true);
    expect(satisfies("1.2.0", "nonsense")).toBe(false);
  });

  it("lets a development build fit every range", () => {
    expect(appFits("development", ">=9.0.0")).toBe(true);
    expect(appFits("0.1.0", ">=0.2.0")).toBe(false);
  });

  it("orders by dependencies and finds cycles", () => {
    const a = { id: "a", dependencies: { b: "^1.0.0" } };
    const b = { id: "b", dependencies: {} };
    expect(byDependencies([a, b])?.map((x) => x.id)).toEqual(["b", "a"]);
    expect(
      byDependencies([
        { id: "a", dependencies: { b: "" } },
        { id: "b", dependencies: { a: "" } },
      ]),
    ).toBeNull();
  });

  it("finds newer versions and moved packages", () => {
    const k = readCatalogue({
      ...demoCatalogue(),
      packages: [{ ...demoCatalogue().packages[0], replaces: ["old_garden"] }],
    });
    expect(cataloguePackageFor(k, "old_garden")?.id).toBe("garden");
    const url = "https://example.org/catalogue.json";
    const installed = [
      {
        id: "garden",
        name: "Garden",
        version: "1.0.0",
        origin: { kind: "catalogue", url } as const,
      },
      {
        id: "other",
        name: "Other",
        version: "1.0.0",
        origin: { kind: "upload", by: null, at: "" } as const,
      },
    ];
    expect(newVersions(installed, [{ url, catalogue: k }])).toEqual([
      { id: "garden", name: "Garden", installed: "1.0.0", available: "1.1.0", source: url },
    ]);
    expect(newVersions(installed, [])).toEqual([]);
  });
});
