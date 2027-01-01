// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/* The rule: website/handbook/pages/small-screens.md */
const packages = fileURLToPath(new URL("../../", import.meta.url));
const styles = ["ui/src", "workbench/src"].flatMap((folder) =>
  readdirSync(join(packages, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => join(packages, folder, file)),
);

/** The page changes up to 767 px, a single control up to 600 px. */
const WIDTHS = ["600", "767"];
const REASONS: Record<string, string> = {
  "ui/src/parts/parts.css 420": "the eight columns of the calendar",
  "workbench/src/discover/discover.css 1100": "editor and preview side by side, not about phones",
};

describe("small screens", () => {
  it("change at the two widths of the rule", () => {
    expect(styles.length).toBeGreaterThan(10);
    const others = styles.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/@media[^{]*max-width:\s*(\d+)px/gu)]
        .map((match) => match[1] ?? "")
        .filter((width) => !WIDTHS.includes(width))
        .map((width) => `${relative(packages, file)} ${width}`),
    );
    expect(others.filter((other) => !(other in REASONS))).toEqual([]);
  });
});
