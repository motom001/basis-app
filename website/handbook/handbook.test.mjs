import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "../build.mjs";
import { excerpt, find, pieces, wordsOf } from "./browser/search.mjs";
import { colours, entriesOf, PLACE, sourceOf, unknownRepositories } from "./build.mjs";
import { pages, words } from "./contents.mjs";
import { codeOf, exampleNames } from "./examples.mjs";
import { anchorOf, highlight } from "./markdown.mjs";

const folder = mkdtempSync(join(tmpdir(), "handbook-test-"));
beforeAll(() => build(folder), 60_000);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The lines of a Markdown file without code and addresses, and its headings. */
function proseOf(path) {
  let code = false;
  const prose = [];
  for (const line of readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").split("\n")) {
    if (/^\s*```/u.test(line)) code = !code;
    else if (!code) prose.push(line.replace(/`[^`]*`|\]\([^)]*\)/gu, ""));
  }
  return { prose, headings: prose.filter((line) => /^#{1,6} /u.test(line)) };
}
const read = (path) => readFileSync(join(folder, path), "utf8");
const idsOf = (html) => [...html.matchAll(/ id="([^"]+)"/gu)].map((match) => match[1]);
const indexOf = (lang) =>
  JSON.parse(read(`handbook/index-${lang}.js`).slice("window.handbookIndex=".length, -2));

describe("the handbook", () => {
  it("has every page in German and English", () => {
    expect(Object.keys(words.de)).toEqual(Object.keys(words.en));
    for (const page of pages) {
      expect(page.short.de && page.short.en).toBeTruthy();
      expect(sourceOf(page, "de").lang).toBe("de");
    }
  });

  it.each(["de", "en"])("tells how it is today, without numbers of issues (%s)", (lang) => {
    const found = [];
    // The decisions still tell how they came about.
    for (const page of pages.filter((one) => !one.id.startsWith("adr-"))) {
      const { prose } = proseOf(sourceOf(page, lang).file);
      for (const line of prose)
        if (/(?<![\w/&])#\d{1,4}\b/u.test(line)) found.push(`${page.id}: ${line.slice(0, 120)}`);
    }
    expect(found).toEqual([]);
  });

  it("begins every package with what, what for and when, alike in both languages", () => {
    const start = {
      de: ["Was steckt drin?", "Wofür ist es?", "Wann brauchst du es?"],
      en: ["What is in it", "What it is for", "When you need it"],
    };
    for (const page of pages.filter((one) => one.id.startsWith("package-"))) {
      const levels = {};
      for (const lang of ["de", "en"]) {
        const { headings } = proseOf(sourceOf(page, lang).file);
        expect(headings.slice(1, 4), page.id).toEqual(start[lang].map((text) => `## ${text}`));
        levels[lang] = headings.map((heading) => heading.split(" ")[0]);
      }
      expect(levels.de, page.id).toEqual(levels.en);
    }
  });

  it.each(["de", "en"])("leads nowhere into the void (%s)", (lang) => {
    const place = PLACE[lang].folder;
    const dead = [];
    for (const file of readdirSync(join(folder, place))) {
      const html = read(join(place, file));
      const ids = idsOf(html);
      expect(new Set(ids).size, `doubled ids in ${file}`).toBe(ids.length);
      expect(html).not.toMatch(/="undefined|<!-- (?:example|drawn|colours)/u);
      for (const [, target] of html.matchAll(/(?:href|src)="([^"]+)"/gu)) {
        if (/^(?:https?|mailto):/u.test(target) || target.includes("showcase/")) continue;
        const [path, hash] = target.replace(/\?v=\w+/u, "").split("#");
        const to = path ? join(place, dirname(file), path) : join(place, file);
        const full = existsSync(join(folder, to, "index.html")) ? join(to, "index.html") : to;
        if (!existsSync(join(folder, full))) dead.push(`${file}: ${target}`);
        else if (hash && !idsOf(read(full)).includes(decodeURIComponent(hash)))
          dead.push(`${file}: ${target}`);
      }
    }
    expect(dead).toEqual([]);
  });

  it("shows every example, drawn before any script runs", () => {
    const html = pages.map((page) => read(`handbuch/${page.id}.html`)).join("");
    for (const name of exampleNames)
      expect(html).toMatch(new RegExp(`data-example="${name}">.`, "u"));
  });

  it("shows code in one language, without the helper of the examples", async () => {
    for (const name of exampleNames)
      for (const lang of ["de", "en"]) expect(await codeOf(name, lang)).not.toMatch(/\bsay\b|Say/u);
    const code = await codeOf("save-bar", "de");
    expect(code).toContain('item="Raum"');
    expect(code).toContain("texts={SAVE_BAR_TEXTS_DE}");
    expect(code).not.toContain("_EN");
  });

  it("names public repositories only", () => {
    expect(unknownRepositories("motom001/basis-app and motom001/something-else.")).toEqual([
      "something-else",
    ]);
  });

  it("reads the colours in light and dark", () => {
    expect(colours()).toContainEqual({ name: "--ba-surface", light: "#ffffff", dark: "#1a2029" });
  });

  it("gives headings the anchors of GitHub", () => {
    expect(anchorOf("2. Areas & texts: über `x`")).toBe("2-areas--texts-über-x");
    expect(highlight('a = "<b>"; // c', "ts")).toBe(
      'a = <span class="code-text">&quot;&lt;b&gt;&quot;</span>; <span class="code-comment">// c</span>',
    );
  });
});

describe("the search", () => {
  it("finds pages, headings and words in the text, in both languages", () => {
    const first = (lang, query) => find(indexOf(lang), query).hits[0];
    expect(first("de", "schaltflachen").page.file).toBe("buttons.html");
    expect(first("en", "buttons").page.file).toBe("buttons.html");
    expect(first("de", "worterbuch").page.file).toBe("glossary.html");
    expect(find(indexOf("de"), "SaveBar").count).toBeGreaterThan(1);
    expect(find(indexOf("de"), "passkey").count).toBeGreaterThan(1);
  });

  it("wants every word and knows when there is nothing", () => {
    const index = { pages: [{ title: "Räume" }], entries: [[0, "", "", "Küche und Flur"]] };
    expect(find(index, "kuche flur").count).toBe(1);
    expect(find(index, "Küche Keller").count).toBe(0);
    expect(find(index, "  ").count).toBe(0);
  });

  it("splits a page at its headings and marks what it found", () => {
    expect(entriesOf('<p>Start</p><h2 id="a"><a href="#a">A</a></h2><p>x &amp; y</p>', 3)).toEqual([
      [3, "", "", "Start"],
      [3, "a", "A", "x & y"],
    ]);
    expect(pieces("Die Küche", wordsOf("KUCHE"))).toEqual([
      ["Die ", false],
      ["Küche", true],
    ]);
    expect(excerpt(`${"wort ".repeat(60)}Ziel und mehr`, ["ziel"])).toMatch(/^… .*Ziel und mehr$/u);
  });
});
