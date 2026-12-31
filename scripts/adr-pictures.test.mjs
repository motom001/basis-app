import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { files } from "./adr-pictures.mjs";

const folder = new URL("../docs/adr/", import.meta.url);

describe("the pictures of the decisions", () => {
  it("are drawn from scripts/adr-pictures.mjs", () => {
    for (const { path, svg } of files())
      expect(readFileSync(path, "utf8") === svg, `${path}: run node scripts/adr-pictures.mjs`).toBe(
        true,
      );
  });

  it("stand on every decision, in its language", () => {
    for (const file of readdirSync(folder).filter((name) => /^\d{4}-.*\.md$/u.test(name))) {
      const picture = `pictures/${file.slice(0, 4)}.${file.endsWith(".de.md") ? "de" : "en"}.svg`;
      expect(readFileSync(new URL(file, folder), "utf8"), file).toContain(`](${picture})`);
      expect(existsSync(new URL(picture, folder)), picture).toBe(true);
    }
  });
});
