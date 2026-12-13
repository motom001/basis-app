// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(join(dir, e.name))
      : /\.tsx?$/u.test(e.name) && !/\.test\.tsx?$/u.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );

describe("default fetcher", () => {
  it("is one function for the module, never a new arrow per render", () => {
    // `fetcher = (...a) => fetch(...a)` as a default makes a new function on every render; a request function
    // in useCallback then changes every render, and an effect that loads on it loads again without end.
    const inline = /fetcher(?::\s*typeof fetch)?\s*=\s*\([^)]*\)\s*=>\s*fetch\(/u;
    const found = files(src).filter((f) => inline.test(readFileSync(f, "utf8")));
    expect(found).toEqual([]);
  });
});
