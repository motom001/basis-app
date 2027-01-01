import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apps } from "../family.mjs";
import { draw, findBrowser, madeFrom } from "./draw.mjs";
import { colourOf, socialPage } from "./page.mjs";
import { LANGUAGES, pictures } from "./pictures.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url));
const made = JSON.parse(read("pictures/made.json"));
const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe("the pictures for shared links", () => {
  it("has one for every app, with its name", () => {
    for (const app of apps)
      expect(pictures.find((entry) => entry.id === app.id)?.name).toBe(app.name);
  });

  it("has each in both languages, up to date, in the size and weight GitHub takes", () => {
    const files = [];
    for (const entry of pictures)
      for (const lang of LANGUAGES) {
        const file = `${entry.id}-${lang}.png`;
        files.push(file);
        expect(made[file], `run node website/social/draw.mjs ${entry.id}`).toBe(
          madeFrom(entry, lang),
        );
        const png = read(`pictures/${file}`);
        expect(size(png)).toEqual([1280, 640]);
        expect(png.length).toBeLessThan(1_000_000);
      }
    expect(Object.keys(made).sort()).toEqual(files.sort());
  });

  it("names the family, except on the picture of basis-app, and escapes what it is given", () => {
    const logo = '<svg><rect width="9" height="9" fill="#1F4E79"/></svg>';
    const entry = { name: "Pots & <pans>", text: "Made up", address: "pots.example", logo };
    expect(colourOf(logo)).toBe("#1f4e79");
    expect(socialPage(entry, "de")).toContain("Teil der Familie");
    expect(socialPage(entry, "en")).toContain("Pots &amp; &lt;pans&gt;");
    expect(socialPage({ ...entry, family: false }, "en")).not.toContain("Part of the family");
    expect(() => socialPage({ ...entry, logo: "<svg/>" }, "en")).toThrow("colour");
  });
});

const browser = findBrowser();
describe.skipIf(!browser)("draw", () => {
  it("takes one picture of each page", { timeout: 60_000 }, async () => {
    const drawn = await draw(browser, ["<p>one</p>", "<p>two</p>"]);
    expect(drawn.map(size)).toEqual([
      [1280, 640],
      [1280, 640],
    ]);
  });
});
