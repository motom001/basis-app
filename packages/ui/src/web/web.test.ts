// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./web.css", import.meta.url), "utf8");
const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\("data:[^"]*"\)/g, "");

describe("web.css", () => {
  it("names every class ba-site", () => {
    const classes = [...rules.matchAll(/\.(-?[a-z][\w-]*)/g)].map((m) => m[1] ?? "");
    const foreign = classes.filter((c) => !c.startsWith("ba-site") && !/^\d/.test(c));
    expect(foreign).toEqual([]);
  });

  it("takes its colours from the tokens", () => {
    const hexes = rules.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    // The light grey behind model previews is part of the previews, the same in both schemes.
    expect(hexes.filter((h: string) => !["#f1f0ec", "#f6f5f1"].includes(h.toLowerCase()))).toEqual(
      [],
    );
  });

  it("keeps the header at the top", () => {
    expect(css).toMatch(/\.ba-site-header \{[^}]*position: sticky;[^}]*top: 0;/);
  });
});
