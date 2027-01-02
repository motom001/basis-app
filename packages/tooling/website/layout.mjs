/**
 * How every manual of the family looks: a start page with a tile for each area, and on every other page a bar with
 * the areas and the search, the pages on the left and "On this page" on the right. The look is in manual.css.
 */
import { readFileSync } from "node:fs";
import { way } from "./frame.mjs";
import { escape, plain } from "./markdown.mjs";

const T = {
  de: {
    manual: "Handbuch",
    contents: "Inhalt",
    areas: "Bereiche des Handbuchs",
    pages: "Seiten des Handbuchs",
    inside: "Auf dieser Seite",
    steps: "Zurück und weiter",
    before: "Zurück",
    next: "Weiter",
    edit: "Diese Seite auf GitHub bearbeiten",
    all: (n) => `Alle ${n} Seiten`,
    search: "Im Handbuch suchen",
    example: (text) => `Suchen, zum Beispiel: ${text}`,
    said: {
      none: "Nichts gefunden. Versuch es mit einem anderen oder kürzeren Wort.",
      found: "{count} Treffer",
      foundOne: "1 Treffer",
      best: "{count} Treffer, die {shown} besten zuerst",
      failed: "Die Suche konnte nicht geladen werden.",
    },
  },
  en: {
    manual: "Manual",
    contents: "Contents",
    areas: "Areas of the manual",
    pages: "Pages of the manual",
    inside: "On this page",
    steps: "Back and next",
    before: "Back",
    next: "Next",
    edit: "Edit this page on GitHub",
    all: (n) => `All ${n} pages`,
    search: "Search the manual",
    example: (text) => `Search, for example: ${text}`,
    said: {
      none: "Nothing found. Try another or a shorter word.",
      found: "{count} results",
      foundOne: "1 result",
      best: "{count} results, the best {shown} first",
      failed: "The search could not be loaded.",
    },
  },
};

const ICONS = {
  idea: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z",
  download: "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4 20h16",
  book: "M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14",
  tool: "M14.5 6.5a4.5 4.5 0 0 0-6 5.7L3 17.7 6.3 21l5.5-5.5a4.5 4.5 0 0 0 5.7-6l-2.8 2.8-3-3z",
  question:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  list: "M4 6h16M4 12h16M4 18h10",
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[name]}"/></svg>`;

/** The areas of a manual, the same in every app. An app leaves out those it has no page for. */
export const AREAS = [
  {
    id: "learn",
    icon: "idea",
    title: { de: "Kennenlernen", en: "Getting to know" },
    text: {
      de: "Wofür es gut ist, was es kann und wie du es ausprobierst.",
      en: "What it is good for, what it can do and how to try it.",
    },
  },
  {
    id: "install",
    icon: "download",
    title: { de: "Installieren", en: "Install" },
    text: {
      de: "Auf deinem NAS, Server oder Rechner, Schritt für Schritt.",
      en: "On your NAS, server or computer, step by step.",
    },
  },
  {
    id: "use",
    icon: "book",
    title: { de: "Benutzen", en: "Use" },
    text: { de: "Alles für den täglichen Gebrauch.", en: "Everything for every day." },
  },
  {
    id: "manage",
    icon: "tool",
    title: { de: "Verwalten", en: "Manage" },
    text: {
      de: "Die Werkbank: einrichten, Benutzer, Sicherung und Updates.",
      en: "The Workbench: settings, users, backup and updates.",
    },
  },
  {
    id: "help",
    icon: "question",
    title: { de: "Wenn etwas klemmt", en: "When something goes wrong" },
    text: { de: "Häufige Fragen, Fehler und der Notfall.", en: "Questions, errors, emergencies." },
  },
  {
    id: "contribute",
    icon: "code",
    title: { de: "Mitmachen", en: "Contribute" },
    text: { de: "Für alle, die am Projekt mitbauen.", en: "For everyone who helps to build it." },
  },
];

/** Up to this many pages the left side shows all of them, above it only those of the open area. */
const SMALL = 20;
/** A tile shows all its pages up to MOST, otherwise the first FIRST and a link to all. */
const MOST = 7;
const FIRST = 5;

const SCRIPT = ["search", "start"]
  .map((name) => readFileSync(new URL(`browser/${name}.mjs`, import.meta.url), "utf8"))
  .join("\n")
  .replace(/^import .*$/gmu, "")
  .replace(/^export /gmu, "");

/** The entries of the search: one for the page and one for each heading down to the third level. */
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

/** A picture alone in its paragraph opens large, and on a wide screen it stands beside the text. */
const withPictures = (html) =>
  html.replace(/<p>(<img src="([^"]*)"[^>]*>)<\/p>/gu, (_, image, src) => {
    const [, width, height] = / width="(\d+)" height="(\d+)"/u.exec(image) ?? [];
    const kind = !width || image.includes(" style=") ? "" : +height > +width ? "tall" : "wide";
    return `<p class="ba-site-picture${kind && ` ba-site-picture--${kind}`}"><a href="${src}">${image}</a></p>`;
  });

/**
 * `pages` are those of one language in the order people read them: { path, name, area?, group? }. `start` is the
 * start page: { path, title, lead, example? }. `files` is the folder of the search below the root of the website.
 */
export function manualLayout({ lang, pages, areas = AREAS, start, files }) {
  const t = T[lang];
  const known = new Set(areas.map((area) => area.id));
  for (const page of pages) {
    if (page.area === undefined ? pages.some((p) => p.area) : !known.has(page.area))
      throw new Error(`${page.name}: the page needs one of the areas ${[...known].join(", ")}`);
  }
  if (start && !pages.some((page) => page.area))
    throw new Error("The start page of the manual shows its areas, so every page needs an area");
  const shown = areas
    .map((area) => ({ ...area, pages: pages.filter((page) => page.area === area.id) }))
    .filter((area) => area.pages.length);
  const order = shown.length ? shown.flatMap((area) => area.pages) : pages;
  const areaOf = (page) => shown.find((area) => area.id === page.area);

  const link = (from, to, text = to.name, more = "") =>
    `<a href="${escape(way(from.path, to.path))}"${more}>${escape(text)}</a>`;
  const list = (from, some) =>
    `<ul>${some.map((to) => `<li>${link(from, to, to.name, to === from ? ' aria-current="page"' : "")}</li>`).join("")}</ul>`;
  /** Pages with the heading of their group above them, in the order of the groups. */
  const groups = (from, some) =>
    [...new Set(some.map((page) => page.group))]
      .map(
        (group) =>
          `${group ? `<p>${escape(group)}</p>` : ""}${list(
            from,
            some.filter((page) => page.group === group),
          )}`,
      )
      .join("");
  const small = (from) =>
    shown.length
      ? shown.map((area) => `<p>${escape(area.title[lang])}</p>${list(from, area.pages)}`).join("")
      : groups(from, pages);
  const side = (from) =>
    pages.length > SMALL && shown.length ? groups(from, areaOf(from).pages) : small(from);
  const everything = (from) =>
    pages.length > SMALL && shown.length
      ? shown
          .map(
            (area) =>
              `<details${area === areaOf(from) ? " open" : ""}><summary>${escape(area.title[lang])}</summary>${groups(from, area.pages)}</details>`,
          )
          .join("")
      : small(from);

  const search = (from, kind, placeholder = t.search) =>
    `<div class="ba-site-find${kind}" data-search="${escape(way(from.path, `${files}index-${lang}.js`))}" data-words="${escape(JSON.stringify(t.said))}" hidden><div class="ba-site-find__field">${icon("search")}<input type="search" role="combobox" aria-expanded="false" aria-controls="hits" aria-autocomplete="list" aria-label="${escape(t.search)}" placeholder="${escape(placeholder)}" autocomplete="off" spellcheck="false"><kbd aria-hidden="true">/</kbd></div>
<div class="ba-site-find__found"><p role="status"></p><div id="hits" role="listbox" aria-label="${escape(t.search)}"></div></div></div>`;

  function bar(from) {
    return `<div class="ba-site-manual-bar"><div class="ba-site-wrap">
<details class="ba-site-manual-bar__contents"><summary>${icon("list")}${t.contents}</summary><nav class="ba-site-manual__list" aria-label="${t.pages}">${everything(from)}</nav></details>
<nav class="ba-site-manual-bar__areas" aria-label="${t.areas}">${shown.map((area) => link(from, area.pages[0], area.title[lang], area === areaOf(from) ? ' aria-current="true"' : "")).join("")}</nav>
${search(from, "")}
</div></div>`;
  }

  /** `text`: { title, html, headings, edit?, lang?, note? }; `lang` when the text is in another language. */
  function page(from, text) {
    const at = order.indexOf(from);
    const step = (to, rel, word) =>
      to
        ? `<a rel="${rel}" href="${escape(way(from.path, to.path))}"><small>${word}</small>${escape(to.name)}</a>`
        : "";
    const main = text.headings.filter((h) => h.depth === 2);
    const both = text.headings.filter((h) => h.depth === 2 || h.depth === 3);
    const inside = (some) =>
      `<ul>${some.map((h) => `<li><a href="#${h.id}"${h.depth === 3 ? ' class="ba-site-manual__deep"' : ""}>${escape(h.text)}</a></li>`).join("")}</ul>`;
    const other = text.lang && text.lang !== lang ? ` lang="${text.lang}"` : "";
    const area = areaOf(from);
    const trail = [start && link(from, start, t.manual), area && escape(area.title[lang])];
    return {
      bar: bar(from),
      main: `<div class="ba-site-wrap ba-site-manual">
<nav class="ba-site-manual__pages ba-site-manual__list" aria-label="${t.pages}">${side(from)}</nav>
<article class="ba-site-text"${other}>
${trail.some(Boolean) ? `<p class="ba-site-manual__trail" lang="${lang}">${trail.filter(Boolean).join(" › ")}</p>\n` : ""}<h1>${escape(text.title)}</h1>
${text.note ?? ""}${main.length > 1 ? `<details class="ba-site-manual__short"><summary lang="${lang}">${t.inside}</summary>${inside(main)}</details>\n` : ""}${withPictures(text.html)}<footer lang="${lang}"><nav class="ba-site-manual__steps" aria-label="${t.steps}">${step(order[at - 1], "prev", t.before)}${step(order[at + 1], "next", t.next)}</nav>
${text.edit ? `<p class="ba-site-manual__edit"><a href="${escape(text.edit)}">${t.edit}</a></p>\n` : ""}</footer></article>
${main.length > 1 ? `<nav class="ba-site-manual__inside" aria-label="${t.inside}"><p>${t.inside}</p>${inside(both.length > 16 ? main : both).replace("<ul>", `<ul${other}>`)}</nav>\n` : ""}</div>`,
    };
  }

  function first() {
    const tile = (area) => {
      const few = area.pages.length > MOST ? area.pages.slice(0, FIRST) : area.pages;
      return `<section class="ba-site-tile"><div class="ba-site-tile__head"><span class="ba-site-tile__icon">${icon(area.icon)}</span><div><h2>${link(start, area.pages[0], area.title[lang])}</h2><p>${escape(area.text[lang])}</p></div></div>
${list(start, few)}${few.length < area.pages.length ? `<p class="ba-site-tile__all">${link(start, area.pages[0], t.all(area.pages.length))}</p>` : ""}</section>`;
    };
    return `<div class="ba-site-wrap ba-site-manual-start">
<h1>${escape(start.title)}</h1>
<p class="ba-site-lead">${escape(start.lead)}</p>
${search(start, " ba-site-find--large", start.example && t.example(start.example))}
<div class="ba-site-tiles">${shown.map(tile).join("\n")}</div>
</div>`;
  }

  /** The index of the search, from { page, title, html } of every page. */
  const index = (texts) => ({
    path: `${files}index-${lang}.js`,
    content: `window.manualIndex=${JSON.stringify({
      root: way(files, "./"),
      pages: texts.map(({ page: to, title }) => ({
        path: to.path,
        title,
        part: areaOf(to)?.title[lang] ?? "",
      })),
      entries: texts.flatMap(({ html }, place) => entriesOf(html, place)),
    })};\n`,
  });

  return { order, page, start: first, index };
}

/** The script of every page: search, the mark in "On this page", and the place of the open page on the left. */
export const manualScript = (files) => ({
  path: `${files}manual.js`,
  content: `(() => {\n${SCRIPT}})();\n`,
});
