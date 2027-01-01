import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The lines of the checklist (docs/guides/app-audit.md): id and everything after it. */
const linesOf = (file) =>
  [
    ...readFileSync(new URL(`../docs/guides/${file}`, import.meta.url), "utf8").matchAll(
      /^\| ([A-Z]+-\d+) +\|(.*)$/gmu,
    ),
  ].map(([, id, rest]) => ({ id, rest }));

const en = linesOf("app-audit.md");
const de = linesOf("app-audit.de.md");
const ids = (lines) => lines.map((line) => line.id);

describe("the checklist for auditing an app", () => {
  it("has the same lines in English and German, each id once", () => {
    expect(en.length).toBeGreaterThan(40);
    expect(ids(de)).toEqual(ids(en));
    expect(new Set(ids(en)).size).toBe(en.length);
  });

  it("links the rule behind every line", () => {
    expect(ids([...en, ...de].filter((line) => !line.rest.includes("](")))).toEqual([]);
  });
});
