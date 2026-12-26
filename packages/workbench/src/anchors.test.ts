// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * `anchors.yaml` is the list of anchor points this package exports for tours and tips (`basis-registry` checks
 * them). It has to name every `data-anchor` the code sets, and nothing the code does not set.
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const listed = [
  ...readFileSync(join(root, "anchors.yaml"), "utf8").matchAll(/^- anchor: (\S+)$/gmu),
].map((m) => m[1]!);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : /\.tsx?$/u.test(e.name) && !/\.test\.tsx?$/u.test(e.name)
        ? [readFileSync(join(dir, e.name), "utf8")]
        : [],
  );
}
const code = sources(join(root, "src")).join("\n");
/** `data-anchor="x"`, and `data-anchor={`x.${…}`}` or `anchor: `x:${…}`` as the start `x.` of a family of anchors. */
const literal = [...code.matchAll(/data-anchor="([^"<]+)"/gu)].map((m) => m[1]!);
const families = [...code.matchAll(/(?:data-anchor=\{|anchor: )`([^`$]+)\$\{/gu)].map((m) => m[1]!);

describe("anchors.yaml", () => {
  it("names every anchor the code sets", () => {
    expect(literal.length).toBeGreaterThan(0);
    for (const anchor of literal) expect(listed).toContain(anchor);
    for (const start of families) expect(listed.some((a) => a.startsWith(start))).toBe(true);
  });

  it("names nothing the code does not set", () => {
    for (const anchor of listed)
      expect(
        literal.includes(anchor) || families.some((start) => anchor.startsWith(start)),
        anchor,
      ).toBe(true);
  });
});
