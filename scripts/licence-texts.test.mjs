// Every package passes on its licence and the notices of what it contains of others (docs/guides/licenses.md).
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const packages = readdirSync(new URL("packages", root), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** What a package would hold on npm; the scripts are left out, so no build is needed. */
const packed = (name) =>
  JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: new URL(`packages/${name}`, root),
      encoding: "utf8",
    }),
  )[0].files.map((file) => file.path);

describe("the licence texts of the packages", () => {
  it.each(packages)("%s holds the licence of the repository", (name) => {
    expect(read(`packages/${name}/LICENSE`)).toBe(read("LICENSE"));
  });

  it.each([
    ["ui", ["Lucide", "ISC License", "The MIT License (MIT)"]],
    ["packages", ["Lucide", "ISC License", "Public Suffix List", "MPL-2.0"]],
  ])("%s passes on the notices of others", (name, words) => {
    const notices = read(`packages/${name}/THIRD-PARTY-NOTICES.txt`);
    for (const word of words) expect(notices).toContain(word);
    expect(packed(name)).toEqual(expect.arrayContaining(["LICENSE", "THIRD-PARTY-NOTICES.txt"]));
  });
});
