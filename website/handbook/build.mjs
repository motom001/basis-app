/**
 * Builds the handbook for developers (#604) as a part of the website: German under handbuch/, English under
 * en/handbook/, styles, scripts and pictures of both under handbook/. Called by website/build.mjs.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLIC, pages, parts, words } from "./contents.mjs";
import { codeOf, drawer, writeExamples, writeSearch } from "./examples.mjs";
import { codeBlock, escape, plain, render } from "./markdown.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const repository = at("../..");
const ui = (path) => at(`../../packages/ui/src/${path}`);

/** Where the pages of a language are, from the top of the website, and the way back up. */
export const PLACE = {
  de: { folder: "handbuch", root: "../", other: "../en/handbook/" },
  en: { folder: "en/handbook", root: "../../", other: "../../handbuch/" },
};

/** Which file a page is made from: a German page without a German file is English and says so. */
export function sourceOf(page, lang) {
  const german = `${page.source}.de.md`;
  return lang === "de" && existsSync(join(repository, german))
    ? { file: german, lang }
    : { file: `${page.source}.md`, lang: "en" };
}

const byPath = new Map(pages.map((page) => [page.source, page]));
/** The page made from a file or, for a folder with a README, from that README. */
const pageIn = (lang) => (path, hash) => {
  const name = path.replace(/(?:\.de)?\.md$/u, "");
  const page = byPath.get(name) ?? (name === path ? byPath.get(`${path}/README`) : undefined);
  if (!page) return undefined;
  const { file } = sourceOf(page, lang);
  // An English page inside the German handbook links to English headings: the German one in the same place.
  const anchor =
    hash && path.endsWith(".md") && path !== file ? sameHeading(path, file, hash) : hash;
  return `${page.id}.html${anchor ? `#${anchor}` : ""}`;
};

/** The headings of a file. The links in it do not matter here. */
const headingsOf = (file) =>
  render(readFileSync(join(repository, file), "utf8"), {
    repository,
    file,
    lang: "en",
    root: "",
    words: words.en,
    pageAt: () => "-",
    image: () => ({ src: "", width: 0, height: 0 }),
  }).headings.map((heading) => heading.id);

function sameHeading(from, to, hash) {
  const [here, there] = [headingsOf(from), headingsOf(to)];
  return here.length === there.length ? there[here.indexOf(hash)] : undefined;
}

/** Width and height of a PNG or SVG, so the page does not jump while its pictures load. */
function sizeOf(file) {
  if (file.endsWith(".svg")) {
    const [, width, height] = /width="(\d+)" height="(\d+)"/u.exec(readFileSync(file, "utf8"));
    return { width, height };
  }
  const head = readFileSync(file).subarray(16, 24);
  return { width: head.readUInt32BE(0), height: head.readUInt32BE(4) };
}

/** Names of repositories that are not known to be public. */
export const unknownRepositories = (text) =>
  [...text.matchAll(/motom001\/([\w-]+(?:\.[\w-]+)*)/gu)]
    .map((match) => match[1])
    .filter((name) => !PUBLIC.includes(name));

/** The colours of tokens.css, each in its light and its dark value. */
export function colours() {
  const css = readFileSync(ui("tokens.css"), "utf8");
  const read = (start) => {
    const from = css.indexOf(start);
    const block = css.slice(from, css.indexOf("}", from));
    return new Map(
      [...block.matchAll(/(--ba-[\w-]+): (#[\da-f]+|rgb\([^)]*\));/gu)].map((m) => [m[1], m[2]]),
    );
  };
  const light = read(":root {");
  const dark = read(':root[data-ba-scheme="dark"]');
  return [...light].map(([name, value]) => ({ name, light: value, dark: dark.get(name) ?? value }));
}

function colourTable(t) {
  const cell = (value) =>
    `<td><span class="swatch" style="background:${value}"></span><code>${escape(value)}</code></td>`;
  return `<div class="ba-site-table" tabindex="0" role="region" aria-label="${escape(t.table)}"><table><thead><tr><th scope="col">${escape(t.token)}</th><th scope="col">${escape(t.light)}</th><th scope="col">${escape(t.dark)}</th></tr></thead><tbody>${colours()
    .map((one) => `<tr><td><code>${one.name}</code></td>${cell(one.light)}${cell(one.dark)}</tr>`)
    .join("")}</tbody></table></div>`;
}

/** Fills the places `<!-- example: name -->`, `<!-- drawn: name -->` (without code) and `<!-- colours -->`. */
async function fill(html, lang, t, draw) {
  let result = html.replace("<!-- colours -->", () => colourTable(t));
  for (const [mark, kind, name] of html.matchAll(/<!-- (example|drawn): ([\w-]+) -->/gu)) {
    const drawn = `<div class="example" data-example="${name}">${draw(name, lang)}</div>`;
    const code =
      kind === "example" ? codeBlock(await codeOf(name, lang), "tsx", `${t.code}: ${name}`) : "";
    result = result.replace(
      mark,
      () => `<div class="shown" id="example-${name}">${drawn}${code}</div>`,
    );
  }
  return result;
}

const nameOf = (page, lang) => page.short[lang];

function navigation(lang, t, current) {
  const link = (page) =>
    `<li><a href="${page.id}.html"${page.id === current ? ' aria-current="page"' : ""}>${escape(nameOf(page, lang))}</a></li>`;
  const list = parts
    .map(
      (
        part,
      ) => `<details${part.groups.some((g) => g.pages.some((p) => p.id === current)) || !current ? " open" : ""}>
<summary>${escape(part.title[lang])}</summary>
${part.groups.map((group) => `${group.title ? `<p>${escape(group.title[lang])}</p>` : ""}<ul>${group.pages.map(link).join("")}</ul>`).join("\n")}
</details>`,
    )
    .join("\n");
  return `<nav class="contents" aria-label="${escape(t.contents)}">${list}</nav>`;
}

function search(lang, t, placeholder = t.search) {
  const said = { none: t.none, found: t.found, foundOne: t.foundOne, failed: t.failed };
  return `<div class="search" data-search="${PLACE[lang].root}handbook/index-${lang}.js" data-words="${escape(JSON.stringify(said))}" hidden>
  <input type="search" role="combobox" aria-expanded="false" aria-controls="hits" aria-autocomplete="list" aria-label="${escape(t.search)}" placeholder="${escape(placeholder)}" autocomplete="off" spellcheck="false">
  <div class="search__found"><p role="status"></p><div id="hits" role="listbox" aria-label="${escape(t.search)}"></div></div>
</div>`;
}

function article(page, made, lang, t) {
  const place = pages.findIndex((one) => one.id === page.id);
  const step = (to, rel, word) =>
    to
      ? `<a rel="${rel}" href="${to.id}.html"><small>${escape(word)}</small>${escape(nameOf(to, lang))}</a>`
      : "<span></span>";
  const inEnglish = made.lang !== lang;
  const jumps = made.headings.filter((one) => one.depth === 2);
  return `<article${inEnglish ? ' lang="en"' : ""}>
<p class="part">${escape(parts.find((part) => part.id === page.part).title[lang])}</p>
<h1>${escape(made.title)}</h1>
${inEnglish ? `<p class="english" lang="${lang}">${escape(t.english)}</p>` : ""}
${made.html}
<footer lang="${lang}">
  <p><a href="https://github.com/motom001/basis-app/edit/main/${made.file}">${escape(t.edit)}</a></p>
  <nav aria-label="${escape(`${t.before}, ${t.after}`)}">${step(pages[place - 1], "prev", t.before)}${step(pages[place + 1], "next", t.after)}</nav>
</footer>
</article>
${
  jumps.length > 1
    ? `<nav class="jumps" aria-label="${escape(t.onPage)}"><p>${escape(t.onPage)}</p><ul${inEnglish ? ' lang="en"' : ""}>${jumps.map((one) => `<li><a href="#${one.id}">${escape(one.text)}</a></li>`).join("")}</ul></nav>`
    : ""
}`;
}

function start(lang, t) {
  return `<div class="start">
<h1 class="ba-site-title">${escape(t.title)}</h1>
<p class="ba-site-lead">${escape(t.lead)}</p>
${search(lang, t, t.placeholder)}
<div class="start__parts">${parts
    .map(
      (
        part,
      ) => `<section><h2><a href="${part.groups[0].pages[0].id}.html">${escape(part.title[lang])}</a></h2><p>${escape(part.text[lang])}</p>
${part.groups.map((group) => `${group.title ? `<h3>${escape(group.title[lang])}</h3>` : ""}<ul>${group.pages.map((page) => `<li><a href="${page.id}.html">${escape(nameOf(page, lang))}</a></li>`).join("")}</ul>`).join("\n")}</section>`,
    )
    .join("\n")}</div>
</div>`;
}

/** The entries of the search: one for each page and one for each heading down to the third level. */
export function entriesOf(html, place) {
  // Titles inside an example carry a class: they are no places of the page.
  const [intro, ...sections] = html.split(/(?=<h[23] id="[^"]*">)/u);
  const entries = [[place, "", "", plain(intro)]];
  for (const section of sections) {
    const [, id, heading, text] = /^<h[23] id="([^"]*)">(.*?)<\/h[23]>(.*)$/su.exec(section);
    entries.push([place, id, plain(heading), plain(text)]);
  }
  return entries;
}

/** `shell` puts header and footer of the website around a page (website/build.mjs). */
export async function buildHandbook(folder, shell) {
  const files = join(folder, "handbook");
  mkdirSync(files, { recursive: true });
  const image = (root) => (path) => {
    const name = path.replace(/^docs\//u, "").replaceAll("/", "-");
    const from = join(repository, path);
    copyFileSync(from, join(files, name));
    return { src: `${root}handbook/${name}`, ...sizeOf(from) };
  };
  const draw = await drawer();

  for (const lang of Object.keys(PLACE)) {
    const t = words[lang];
    const { folder: place, root, other } = PLACE[lang];
    const index = { pages: [], entries: [] };
    mkdirSync(join(folder, place), { recursive: true });
    const write = (id, title, description, content, scripts = []) => {
      const html = shell(lang, {
        root,
        path: `${place}/${id === "index" ? "" : `${id}.html`}`,
        twin: other + (id === "index" ? "" : `${id}.html`),
        current: "handbook",
        title,
        description,
        styles: ["parts", "dialog", "picker", "app-bar", "cards", "manual", "handbook"].map(
          (name) => `${root}handbook/${name}.css`,
        ),
        main: `${content}\n${["search", ...scripts].map((name) => `<script src="${root}handbook/${name}.js" defer></script>`).join("\n")}`,
      });
      const unknown = unknownRepositories(html);
      if (unknown.length > 0)
        throw new Error(
          `${id} (${lang}) names ${unknown.join(", ")}: only public repositories may appear (PUBLIC in contents.mjs)`,
        );
      writeFileSync(join(folder, place, `${id}.html`), html);
    };

    write("index", `${t.title} · basis-app`, t.description, start(lang, t));
    for (const page of pages) {
      const from = sourceOf(page, lang);
      const made = render(readFileSync(join(repository, from.file), "utf8"), {
        repository,
        file: from.file,
        lang,
        root,
        words: t,
        pageAt: pageIn(lang),
        image: image(root),
      });
      const full = { ...from, ...made, html: await fill(made.html, lang, t, draw) };
      index.entries.push(...entriesOf(full.html, index.pages.length));
      index.pages.push({
        file: `${page.id}.html`,
        title: made.title,
        part: parts.find((part) => part.id === page.part).title[lang],
      });
      const intro = plain(/<p>(.*?)<\/p>/su.exec(made.html)?.[1] ?? t.description);
      write(
        page.id,
        `${made.title} · ${t.name} · basis-app`,
        intro.length > 160 ? `${intro.slice(0, 159)}…` : intro,
        `<div class="handbook">
<div class="side">${search(lang, t)}
<details class="side__contents"><summary>${escape(t.contents)}</summary>${navigation(lang, t, page.id)}</details>
${navigation(lang, t, page.id)}</div>
${article(page, full, lang, t)}
</div>`,
        full.html.includes("data-example") ? ["examples"] : [],
      );
    }
    writeFileSync(
      join(files, `index-${lang}.js`),
      `window.handbookIndex=${JSON.stringify(index)};\n`,
    );
  }

  copyFileSync(at("handbook.css"), join(files, "handbook.css"));
  copyFileSync(at("../../packages/tooling/website/manual.css"), join(files, "manual.css"));
  for (const path of [
    "parts/parts.css",
    "dialog/dialog.css",
    "picker/picker.css",
    "app-bar/app-bar.css",
    "cards/cards.css",
  ])
    copyFileSync(ui(path), join(files, basename(path)));
  await writeSearch(join(files, "search.js"));
  await writeExamples(join(files, "examples.js"));
}
