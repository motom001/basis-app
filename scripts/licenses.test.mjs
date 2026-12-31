import { addBundled, analyse, check, DEFAULT_ALLOW, overview, satisfies } from "./licenses.mjs";
import { groupOf } from "../packages/licenses/src/rule.ts";

const lock = {
  lockfileVersion: 3,
  packages: {
    "": { name: "root", workspaces: ["packages/app"], devDependencies: { tool: "^1.0.0" } },
    "packages/app": { name: "@x/app", dependencies: { lib: "^1.0.0" } },
    "node_modules/@x/app": { resolved: "packages/app", link: true },
    "node_modules/lib": { version: "1.0.0", license: "MIT", dependencies: { types: "^8.0.0" } },
    "node_modules/types": { version: "9.0.0", license: "BSD-3-Clause" },
    "node_modules/lib/node_modules/types": { version: "8.0.2", license: "BSD-2-Clause" },
    "node_modules/tool": { version: "2.0.0", license: "GPL-3.0-only", dev: true },
  },
};

describe("licences", () => {
  it("reads SPDX expressions", () => {
    expect(satisfies("MIT", DEFAULT_ALLOW)).toBe(true);
    expect(satisfies("(MIT OR GPL-3.0-only)", DEFAULT_ALLOW)).toBe(true);
    expect(satisfies("MIT AND GPL-3.0-only", DEFAULT_ALLOW)).toBe(false);
    expect(satisfies("GPL-2.0-only WITH Classpath-exception-2.0", DEFAULT_ALLOW)).toBe(false);
    expect(satisfies("", DEFAULT_ALLOW)).toBe(false);
    expect(satisfies("SEE LICENSE IN LICENSE.md", DEFAULT_ALLOW)).toBe(false);
  });

  it("allows what the rule of the family allows", () => {
    // MPL-2.0 works per file, so an unchanged dependency is fine (packages/licenses/src/check.ts).
    for (const id of DEFAULT_ALLOW)
      expect([id, groupOf(id)]).toEqual([id, id === "MPL-2.0" ? "beside" : "allowed"]);
  });

  it("resolves nested versions and tells runtime from build", () => {
    const result = analyse(lock);
    const types = result.packages.filter((p) => p.name === "types");
    expect(types.map((p) => p.version)).toEqual(["8.0.2", "9.0.0"]);
    const nested = types.find((p) => p.version === "8.0.2");
    expect([...nested.requiredBy]).toEqual(["lib"]);
    expect(nested.usedBy.get("@x/app")).toMatchObject({ runtime: true });
    // The top-level 9.0.0 is in the lockfile but nothing needs it.
    expect(types.find((p) => p.version === "9.0.0").usedBy.size).toBe(0);
    const tool = result.packages.find((p) => p.name === "tool");
    expect(tool.usedBy.get("root")).toMatchObject({ runtime: false });
  });

  it("fails on a licence that does not fit, unless excepted with the same licence", () => {
    const result = analyse(lock);
    expect(check(result, DEFAULT_ALLOW).problems.map((p) => p.package.name)).toEqual(["tool"]);
    const excepted = check(result, DEFAULT_ALLOW, [
      { package: "tool@2.0.0", license: "GPL-3.0-only", reason: "Only runs in CI" },
    ]);
    expect(excepted.problems).toEqual([]);
    const changed = check(result, DEFAULT_ALLOW, [
      { package: "tool", license: "GPL-2.0-only", reason: "old" },
    ]);
    expect(changed.problems).toHaveLength(1);
    expect(changed.unused).toHaveLength(1);
  });

  it("counts what another workspace needs at runtime for the module that uses it", () => {
    const withUi = structuredClone(lock);
    withUi.packages["packages/ui"] = { name: "@x/ui", dependencies: { icons: "^1.0.0" } };
    withUi.packages["node_modules/@x/ui"] = { resolved: "packages/ui", link: true };
    withUi.packages["node_modules/icons"] = { version: "1.0.0", license: "ISC" };
    withUi.packages["packages/app"].dependencies["@x/ui"] = "^1.0.0";
    const icons = analyse(withUi).packages.find((p) => p.name === "icons");
    expect(icons.usedBy.get("@x/app")).toMatchObject({ runtime: true });
    expect([...icons.requiredBy]).toEqual(["@x/ui"]);
  });

  it("adds bundled code for the modules of its carrier and asks again when the carrier changes", () => {
    const result = analyse(lock);
    const entry = { in: "lib@1.0.0", package: "inner", version: "2.0.0", license: "MIT" };
    expect(addBundled(result, [entry])).toEqual([]);
    const inner = result.packages.find((p) => p.name === "inner");
    expect(inner.usedBy.get("@x/app")).toMatchObject({ runtime: true });
    expect([...inner.requiredBy]).toEqual(["lib (bundled)"]);
    const stale = addBundled(analyse(lock), [{ ...entry, in: "lib@0.9.0" }]);
    expect(stale[0].message).toMatch(/lockfile has lib@1.0.0/u);
    const gpl = analyse(lock);
    addBundled(gpl, [{ ...entry, license: "GPL-3.0-only" }]);
    expect(check(gpl, DEFAULT_ALLOW).problems.map((p) => p.package.name)).toContain("inner");
  });

  it("writes an overview per licence and module", () => {
    const text = overview(analyse(lock));
    expect(text).toContain("| @x/app | 2 | MIT (1), BSD-2-Clause (1) |");
    expect(text).toContain("| types | 8.0.2 | runtime | lib | @x/app (lib) |");
  });
});
