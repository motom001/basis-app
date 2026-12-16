import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { parseManifestText, readManifest } from "./manifest.js";

const good = {
  schema: 1,
  id: "garden",
  name: "Garden",
  description: "Made-up garden templates.",
  de: { name: "Garten", description: "Ausgedachte Gartenvorlagen." },
  version: "1.2.0",
  author: { name: "Demo Author", github: "demo-author" },
  licence: "MIT",
  app: ">=0.1.0",
  dependencies: { herbs: "^1.0.0" },
  contents: { tips: "contents/tips.yaml", plants: "contents/plants.yaml" },
};

describe("manifest", () => {
  it("reads an English manifest with app kinds", () => {
    const r = readManifest(good, ["plants"]);
    expect(r.problems).toEqual([]);
    expect(r.manifest).toMatchObject({
      id: "garden",
      de: { name: "Garten" },
      dependencies: { herbs: "^1.0.0" },
    });
  });

  it("reads settings of a package without code, and refuses them beside code (#223)", () => {
    const settings = [{ key: "url", name: "Address", type: "address", required: true }];
    const r = readManifest({ ...good, settings }, ["plants"]);
    expect(r.problems).toEqual([]);
    expect(r.manifest?.settings).toMatchObject([{ key: "url", type: "address", required: true }]);
    expect(
      readManifest({ ...good, settings: [{ key: "x", type: "colour" }] }, ["plants"]).manifest,
    ).toBeNull();
    const withCode = readManifest({ ...good, settings, code: { module: "code/a.wasm" } }, [
      "plants",
    ]);
    expect(withCode.problems.map((p) => p.key)).toEqual(["manifest.settingsWithCode"]);
  });

  it("reads the packages it goes well with (#311)", () => {
    expect(
      readManifest({ ...good, goes_with: ["weather", "pond"] }, ["plants"]).manifest?.goesWith,
    ).toEqual(["weather", "pond"]);
    expect(
      readManifest({ ...good, goes_with: ["garden"] }, ["plants"]).problems.map((p) => p.key),
    ).toEqual(["manifest.goesWith"]);
  });

  it("names every problem at once", () => {
    const r = readManifest({
      ...good,
      id: "Bad",
      de: undefined,
      licence: "Proprietary",
      contents: { plants: "../x.yaml" },
    });
    expect(r.manifest).toBeNull();
    const keys = r.problems.map((p) => p.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "manifest.id",
        "manifest.german",
        "manifest.licence",
        "manifest.unknownKind",
        "manifest.contentPath",
      ]),
    );
  });

  it("refuses a dependency on itself and add-ons that extend another package", () => {
    expect(
      readManifest({ ...good, dependencies: { garden: "^1.0.0" } }, ["plants"]).problems[0]!.key,
    ).toBe("manifest.dependency");
    const addon = {
      ...good,
      id: "garden.extra",
      dependencies: { herbs: "^1.0.0" },
      extends: { package: "herbs" },
    };
    expect(readManifest(addon, ["plants"]).problems.map((p) => p.key)).toContain(
      "manifest.addonExtends",
    );
  });

  it("reads Ablago's German manifest and maps its content kinds", () => {
    const r = readManifest({
      schema: 1,
      id: "kanzlei",
      name: "Kanzlei",
      beschreibung: "Ausgedachte Vorlagen.",
      version: "1.0.0",
      autor: { name: "Demo", github: "demo" },
      lizenz: "Apache-2.0",
      dms: ">=0.60.0",
      inhalt: { mappentypen: "inhalt/mappentypen.yaml" },
    });
    expect(r.problems).toEqual([]);
    expect(r.manifest).toMatchObject({
      german: true,
      app: ">=0.60.0",
      contents: { folderTypes: "inhalt/mappentypen.yaml" },
    });
  });

  it("turns YAML errors into a problem and limits aliases", () => {
    expect(parseManifestText("a: [").problem?.key).toBe("manifest.yaml");
    const bomb = [
      "a: &a [x,x,x,x,x,x,x,x,x,x]",
      ...Array.from({ length: 60 }, (_, i) => `b${i}: *a`),
    ].join("\n");
    expect(parseManifestText(bomb).problem?.key).toBe("manifest.yaml");
  });
});

describe("manifest schema", () => {
  it("names every field of the template and of the reader", () => {
    const schema = JSON.parse(
      readFileSync(new URL("../schema/manifest.schema.json", import.meta.url), "utf8"),
    );
    const template = parse(
      readFileSync(
        new URL("../../../registry/template/packages/my_package/manifest.yaml", import.meta.url),
        "utf8",
      ),
    );
    for (const f of [
      ...Object.keys(template),
      ...Object.keys(readManifest(good, ["plants"]).manifest!),
    ])
      expect(Object.keys(schema.properties)).toContain(f);
  });
});
