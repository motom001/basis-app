import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  LEGAL,
  anchorOf,
  buildManual,
  codeBlock,
  plain,
  render,
  sizeOf,
  way,
  website,
} from "../website/index.mjs";

const repository = "https://github.com/motom001/pantry";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==",
  "base64",
);
const folders = [];
afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true })));

const PAGES = [
  { id: "", source: "docs/start", path: { de: "de/manual/", en: "en/manual/" } },
  { id: "setup", source: "docs/setup", path: { de: "de/manual/setup/", en: "en/manual/setup/" } },
];
const FILES = {
  LICENSE: "-",
  "docs/start.md":
    "# Pantry\n\n**English** · [Deutsch](start.de.md)\n\nKeeps **stock**.\n\n[Set up](setup.md#first-start)\n",
  "docs/start.de.md":
    "# Vorrat\n\n[English](start.md) · **Deutsch**\n\nHält den Vorrat.\n\n[Einrichten](setup.de.md#erster-start)\n",
  "docs/setup.md":
    "# Set up\n\nShort.\n\n## First start\n\n[Licence](../LICENSE)\n\n![Shelf](shelf.png)\n\n| A | B |\n| - | - |\n| 1 | 2 |\n",
  "docs/setup.de.md": "# Einrichten\n\nKurz.\n\n## Erster Start\n\n![Regal](shelf.png)\n",
  "docs/shelf.png": PNG,
};
function build(change = {}, options = {}) {
  const root = mkdtempSync(join(tmpdir(), "website-test-"));
  folders.push(root);
  for (const [name, text] of Object.entries({ ...FILES, ...change })) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return buildManual({ root, repository, pages: PAGES, ...options });
}
const site = website({
  app: { id: "pantry", name: "Pantry" },
  address: "https://pantry.example/",
  repository,
  home: { de: "de/", en: "en/" },
  manual: PAGES[0].path,
});

describe("the manual", () => {
  it("links pages, headings, pictures and files of the repository", () => {
    const { pages, pictures } = build();
    const [start, setup] = pages.filter((p) => p.lang === "en");
    expect(pages.map((p) => p.path)).toEqual([
      ...["de/manual/", "de/manual/setup/"],
      ...["en/manual/", "en/manual/setup/"],
    ]);
    expect(start).toMatchObject({ title: "Pantry", description: "Keeps stock." });
    expect(start.html).toContain('<a href="setup/#first-start">Set up</a>');
    expect(start.html).not.toContain("Deutsch");
    expect(setup.html).toContain(`<a href="${repository}/blob/main/LICENSE">`);
    expect(setup.html).toContain(
      '<img src="../../../images/shelf.png" alt="Shelf" width="2" height="3"',
    );
    expect(setup.html).toContain('class="ba-site-table" tabindex="0"');
    expect(setup.main).toContain('<a href="./" aria-current="page">');
    expect(setup.main).toContain('<a rel="prev" href="../">');
    expect(pictures).toEqual([{ from: "docs/shelf.png", to: "images/shelf.png" }]);
  });

  it.each([
    ["a page", { "docs/setup.de.md": null }, "setup.de.md is missing"],
    ["a file", { "docs/setup.md": "# A\n\n[x](gone.md)" }, "leads nowhere"],
    ["a heading elsewhere", { "docs/start.md": "# A\n\n[x](setup.md#gone)" }, "no heading #gone"],
    ["a heading here", { "docs/start.md": "# A\n\n[x](#gone)" }, "no heading #gone"],
    ["a picture", { "docs/shelf.png": null }, "picture docs/shelf.png is missing"],
    ["a title", { "docs/setup.md": "Text" }, "needs a title"],
  ])("stops when %s is missing", (_, change, message) => {
    expect(() => build(change)).toThrow(message);
  });

  it("shows HTML as text unless the app takes it over", () => {
    const change = { "docs/start.md": "# A\n\n<video></video>\n" };
    expect(build(change).pages[2].html).toContain("&lt;video&gt;");
    const html = (text) => (text.startsWith("<video") ? "<b>film</b>" : undefined);
    expect(build(change, { html }).pages[2].html).toContain("<b>film</b>");
  });

  it("takes a picture with a width, and its description is needed", () => {
    const shelf = (tag) => build({ "docs/start.md": `# A\n\n${tag}\n` }).pages[2].html;
    expect(shelf('<img src="shelf.png" width="300" alt="Shelf">')).toContain(
      '<img src="../../images/shelf.png" alt="Shelf" width="2" height="3" style="width: 300px"',
    );
    expect(() => shelf('<img src="shelf.png">')).toThrow("needs src and alt");
  });

  it("gives headings the anchors of GitHub, also when two are alike", () => {
    expect(anchorOf("2. Areas & texts: über `x`")).toBe("2-areas--texts-über-x");
    const { headings } = render("# A\n\n## B\n\n## B", { lang: "en", file: "a.md", github: "" });
    expect(headings.map((h) => h.id)).toEqual(["b", "b-1"]);
  });

  it("takes the words of HTML without its drawings, quickly also when a tag stays open", () => {
    expect(plain('a <svg><path d="M0"/><text>x</text></svg><b>b</b> &amp; <br>c')).toBe("a b & c");
    const start = performance.now();
    plain("<svg".repeat(100_000));
    plain("<a".repeat(100_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("marks comments and texts in code", () => {
    expect(codeBlock('a = "<b>"; // c', "ts", "Code")).toContain(
      'a = <span class="ba-site-pre__text">&quot;&lt;b&gt;&quot;</span>; <span class="ba-site-pre__comment">// c</span>',
    );
  });
});

describe("header and footer", () => {
  const options = {
    path: "en/manual/setup/",
    languages: PAGES[1].path,
    title: "Set up",
    description: "How to <start>",
    current: "manual",
    main: "<p>Text</p>",
  };

  it.each([
    ["de", "Projekt unterstützen", "gehört zur", "Impressum"],
    ["en", "Support the project", "belongs to the", "Legal notice"],
  ])("has in %s all the guide asks for", (lang, support, family, notice) => {
    const html = site.page({ ...options, lang });
    for (const text of [support, family, notice, LEGAL.notice[lang], LEGAL.privacy[lang]])
      expect(html).toContain(text);
    expect(html).toContain(`https://basis-app.de/social/pantry-${lang}.png`);
    expect(html).toContain('content="How to &lt;start&gt;"');
    expect(html).toContain('aria-current="page"');
  });

  it("leads to the same page in the other language", () => {
    expect(site.header({ ...options, lang: "en" })).toContain('href="../../../de/manual/setup/"');
  });

  it("puts a base before every path, for a page shown at any address", () => {
    const html = site.page({ ...options, lang: "en", base: "/pantry/" });
    expect(html).toContain('href="/pantry/en/manual/"');
    expect(html).toContain('content="noindex"');
    const languages = { de: "{{DE}}", en: "{{EN}}" };
    expect(site.header({ lang: "en", base: "https://pantry.example/", languages })).toContain(
      'href="{{DE}}"',
    );
  });

  it("names the legal pages of basis-app.de", () => {
    const file = new URL("../../../website/legal.json", import.meta.url);
    expect(LEGAL).toEqual(JSON.parse(readFileSync(file, "utf8")).pages);
  });
});

it("finds the way between pages", () => {
  expect(way("index.html", "en/")).toBe("en/");
  expect(way("de/", "de/")).toBe("./");
  expect(way("handbuch/a.html", "handbuch/b.html#c")).toBe("b.html#c");
  expect(way("en/manual/a/", "logo.svg")).toBe("../../../logo.svg");
  expect(way("en/", "https://example.org/")).toBe("https://example.org/");
});

it("reads the size of a WebP", () => {
  const folder = mkdtempSync(join(tmpdir(), "website-test-"));
  folders.push(folder);
  const data = Buffer.alloc(30);
  data.write("RIFF", 0);
  data.write("WEBPVP8X", 8);
  data.writeUIntLE(389, 24, 3);
  data.writeUIntLE(843, 27, 3);
  writeFileSync(join(folder, "a.webp"), data);
  expect(sizeOf(join(folder, "a.webp"))).toEqual({ width: 390, height: 844 });
});
