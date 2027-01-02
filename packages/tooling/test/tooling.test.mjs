import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { project, testDefaults } from "../vitest.js";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const json = (path) => JSON.parse(readFileSync(here(path), "utf8"));
const pkg = json("../package.json");

describe("@basis-app/tooling", () => {
  it("ships every file it exports", () => {
    for (const target of Object.values(pkg.exports)) {
      for (const file of typeof target === "string" ? [target] : Object.values(target)) {
        expect(existsSync(here(`../${file}`)), file).toBe(true);
        if (file !== "./package.json") expect(pkg.files, file).toContain(file.split("/")[1]);
      }
    }
  });

  it("keeps TypeScript strict", () => {
    const { compilerOptions } = json("../tsconfig.base.json");
    expect(compilerOptions).toMatchObject({
      strict: true,
      noUncheckedIndexedAccess: true,
      exactOptionalPropertyTypes: true,
    });
  });

  it("formats with 100 characters and double quotes", () => {
    expect(json("../prettier.json")).toEqual({ printWidth: 100, singleQuote: false });
  });

  it("lints with the correctness category and names no path of basis-app", () => {
    const config = json("../oxlint.json");
    expect(config.categories.correctness).toBe("error");
    expect(config.extends).toBeUndefined();
    for (const override of config.overrides ?? [])
      for (const files of override.files) expect(files).toMatch(/^\*\*\//);
  });

  it("gives a Vitest project the family's defaults, and lets it override them", () => {
    expect(project("web", { test: { environment: "jsdom" }, resolve: { alias: {} } })).toEqual({
      resolve: { alias: {} },
      test: { globals: true, environment: "jsdom", name: "web" },
    });
    expect(project("server").test).toEqual({ ...testDefaults, name: "server" });
  });

  it("brings base rules for dependency-cruiser and gitleaks", () => {
    const cruiser = createRequire(import.meta.url)("../dependency-cruiser.cjs");
    expect(cruiser.forbidden.map((rule) => rule.name)).toContain("no-circular");
    expect(readFileSync(here("../gitleaks.toml"), "utf8")).toMatch(/useDefault = true/);
  });

  it("is what basis-app itself uses", () => {
    expect(json("../../../.oxlintrc.json").extends).toEqual(["./packages/tooling/oxlint.json"]);
    expect(json("../../../.prettierrc.json")).toBe("@basis-app/tooling/prettier");
    expect(json("../../../tsconfig.base.json").extends).toBe(
      "@basis-app/tooling/tsconfig.base.json",
    );
  });
});
