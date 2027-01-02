import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  LEGAL,
  anchorOf,
  buildManual,
  codeBlock,
  manualLayout,
  plain,
  render,
  sizeOf,
  way,
  website,
} from "../website/index.mjs";
import { find } from "../website/browser/search.mjs";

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
    expect(setup.main).toContain('ba-site-picture--tall"><a href="../../../images/shelf.png">');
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

describe("areas, start page and search", () => {
  const start = {
    path: PAGES[0].path,
    title: { de: "Handbuch für Vorrat", en: "Manual of Pantry" },
    lead: { de: "Alles.", en: "All of it." },
    example: { de: "Regal", en: "shelf" },
  };
  const inArea = (page, area, path = page.path) => ({ ...page, area, path });
  const first = inArea(PAGES[0], "use", { de: "de/manual/stock/", en: "en/manual/stock/" });
  const pages = [first, inArea(PAGES[1], "install")];

  it("makes a tile for each area in the order of the family", () => {
    const made = build({}, { start, pages });
    const home = made.pages.find((p) => p.path === "en/manual/");
    expect(home.main.indexOf(">Install<")).toBeLessThan(home.main.indexOf(">Use<"));
    expect(home.main).not.toContain("Contribute");
    expect(home.main).toContain('data-search="../../manual/index-en.js"');
    const html = site.page({ ...home, current: "manual" });
    expect(html).toContain('<script src="../../manual/manual.js" defer>');
    expect(html).toContain('<span class="ba-site-brand__part">Manual</span>');
  });

  it("puts the bar on every page and goes on in the order of the areas", () => {
    const made = build({}, { start, pages }).pages;
    const setup = made.find((p) => p.path === "en/manual/setup/");
    expect(setup.bar).toContain('<a href="./" aria-current="true">Install</a>');
    expect(setup.main).toContain('<a rel="next" href="../stock/">');
    expect(setup.main).toContain('<a href="../">Manual</a> › Install');
    expect(site.page({ ...setup, current: "manual" })).toContain(setup.bar);
  });

  it("shows only the open area on the left when the manual is large, with its groups", () => {
    const paths = Array.from({ length: 21 }, (_, i) => ({ path: `m/${i}/`, name: `Page ${i}` }));
    const many = paths.map((p, i) => ({
      ...p,
      area: i < 9 ? "use" : "manage",
      ...(i > 9 ? { group: "More" } : {}),
    }));
    const text = { title: "x", html: "", headings: [] };
    const layout = manualLayout({
      lang: "en",
      pages: many,
      start: { path: "m/", title: "M", lead: "" },
      files: "manual/",
    });
    const { main, bar } = layout.page(many[12], text);
    expect(main).toContain("<p>More</p>");
    expect(main).not.toContain("Page 3<");
    expect(bar).toContain("Page 3<");
    expect(layout.start()).toContain("All 9 pages");
    const few = manualLayout({ lang: "en", pages: many.slice(5, 12), files: "manual/" });
    expect(few.page(many[10], text).main).toContain("Page 6<");
  });

  it("writes an index from which every page is found", () => {
    const { files } = build({}, { start, pages });
    expect(files.map((f) => f.path)).toEqual([
      "manual/manual.js",
      "manual/index-de.js",
      "manual/index-en.js",
    ]);
    expect(() => new Function(files[0].content)).not.toThrow();
    const index = JSON.parse(files[2].content.slice("window.manualIndex=".length, -2));
    expect(index.root).toBe("../");
    const [hit] = find(index, "first start").hits;
    expect(hit).toMatchObject({
      anchor: "first-start",
      page: { path: "en/manual/setup/", part: "Install" },
    });
  });

  it.each([
    ["an area for some pages only", { pages: [pages[0], PAGES[1]] }, "needs one of the areas"],
    ["an area nobody knows", { pages: [inArea(PAGES[0], "misc")] }, "needs one of the areas"],
    ["a start page without areas", { start: { ...start, path: { de: "a/", en: "b/" } } }, "area"],
    ["two pages at one address", { start, pages: [inArea(PAGES[0], "use")] }, "same address"],
  ])("stops at %s", (_, options, message) => {
    expect(() => build({ "docs/start.md": "# A\n", "docs/start.de.md": "# A\n" }, options)).toThrow(
      message,
    );
  });

  it("makes a player from a picture that leads to a film, and loads nothing of it", () => {
    const film = "# A\n\n[![Fill the shelf](shelf.png)](https://films.example/fill.mp4)\n";
    const { html } = build({ "docs/start.md": film }).pages[2];
    expect(html).toContain('preload="none"');
    expect(html).toContain('src="https://films.example/fill.mp4" poster="../../images/shelf.png"');
    expect(html).toContain('aria-label="Fill the shelf"');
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

  it("keeps the navigation in the order of the family", () => {
    const more = website({
      app: { id: "pantry", name: "Pantry" },
      address: "https://pantry.example/",
      repository,
      home: { de: "de/", en: "en/" },
      manual: PAGES[0].path,
      navigation: () => ["demo", "packages", "videos"].map((id) => ({ id, href: id, text: id })),
    });
    const html = more.header({ ...options, lang: "en" });
    const nav = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
    expect([...nav.matchAll(/>([^<>]+)<\/a>/gu)].map((m) => m[1])).toEqual([
      ...["Website", "Manual", "videos", "packages", "demo", "Source code"],
    ]);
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

  it("makes a part of another website: its chip, its pages below, and the way back", () => {
    const part = website({
      app: { id: "pantry-packages", name: "Pantry" },
      address: "https://packages.pantry.example/",
      repository,
      home: { de: "https://pantry.example/", en: "https://pantry.example/en/" },
      manual: { de: "https://pantry.example/manual/", en: "https://pantry.example/en/manual/" },
      part: { de: "Pakete", en: "Packages" },
    });
    const html = part.page({
      ...options,
      lang: "en",
      path: "en/list.html",
      current: undefined,
      sections: [
        { href: "en/", text: "Overview" },
        { href: "en/list.html", text: "List", current: true },
      ],
    });
    expect(html).toContain('<span class="ba-site-brand__part">Packages</span>');
    expect(html).toContain('class="ba-site-brand" href="https://pantry.example/en/"');
    expect(html).toContain('<a href="./">Overview</a>');
    expect(html).toContain('<a href="list.html" aria-current="page">List</a>');
    expect(html).toContain("This page belongs to the");
    expect(html).toContain("<h2>Pantry</h2>");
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
