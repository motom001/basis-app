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

  it("the way back above a page of the Workbench takes a finger", () => {
    const css = readFileSync(join(packages, "workbench/src/web/workbench.css"), "utf8");
    const touch = css.split("@media (pointer: coarse)").slice(1);
    const link = touch
      .map((part) => /\.ba-wb-phonehead a \{([^}]*)\}/u.exec(part)?.[1])
      .find(Boolean);
    expect(link).toMatch(/min-width: 44px/u);
    expect(link).toMatch(/min-height: 44px/u);
  });

  it.each([
    ["workbench/src/account/account.css", ".ba-acc__group", "min-height: 44px"],
    ["workbench/src/account/account.css", ".ba-about__links a", "min-height: 44px"],
    ["workbench/src/packages/packages.css", ".ba-pk-ranges__chip", "min-height: 44px"],
    ["workbench/src/log/log.css", ".ba-log__quiet a", "padding-block: 14px"],
    ["ui/src/parts/parts.css", ".ba-notice a:not(.ba-button)", "padding-block: 14px"],
    ["workbench/src/web/workbench.css", ".ba-wb-help::after", "inset: calc((100% - 46px) / 2)"],
  ])("%s: %s takes a finger", (file, selector, style) => {
    const touch = readFileSync(join(packages, file), "utf8")
      .split("@media (pointer: coarse)")
      .slice(1)
      .join("");
    const start = touch.indexOf(`  ${selector} {`);
    expect(start).toBeGreaterThan(-1);
    expect(touch.slice(start, touch.indexOf("}", start))).toContain(style);
  });
});
