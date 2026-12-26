import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/** The built file, in lower case: `Offsite.tsx` and `offsite.ts` both become `offsite.js` on Windows and macOS. */
const built = (file) => file.toLowerCase().replace(/\.[jt]sx?$/u, ".js");

/** Files that overwrite each other where upper and lower case do not count. */
function clashes(files) {
  const seen = new Map();
  for (const file of files) seen.set(built(file), [...(seen.get(built(file)) ?? []), file]);
  return [...seen.values()].filter((same) => same.length > 1);
}

describe("file names", () => {
  it("differ in more than upper and lower case", () => {
    const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean);
    expect(files.length).toBeGreaterThan(100);
    expect(clashes(files)).toEqual([]);
  });

  it("finds a source file whose build overwrites another", () => {
    expect(clashes(["a/offsite.ts", "a/Offsite.tsx", "b/offsite.ts"])).toEqual([
      ["a/offsite.ts", "a/Offsite.tsx"],
    ]);
  });
});
