/**
 * Head, header and footer for the website of an app, as the guide "Website and README" asks for. The classes are
 * those of web.css in @basis-app/ui.
 */
import { posix } from "node:path";
import { escape } from "./markdown.mjs";

export const LANGUAGES = ["de", "en"];
const NAMES = { de: "Deutsch", en: "English" };
const FAMILY = { de: "https://basis-app.de/", en: "https://basis-app.de/en/" };
const SUPPORT = "https://github.com/sponsors/motom001";

/** The pages that hold for every website of the family (docs/guides/legal-pages.md). */
export const LEGAL = {
  notice: {
    de: "https://basis-app.de/impressum.html",
    en: "https://basis-app.de/en/legal-notice.html",
  },
  privacy: {
    de: "https://basis-app.de/datenschutz.html",
    en: "https://basis-app.de/en/privacy.html",
  },
};

const T = {
  de: {
    skip: "Zum Inhalt",
    navigation: "Seiten der Webseite",
    sections: "Auf dieser Seite",
    start: "Webseite",
    manual: "Handbuch",
    source: "Quellcode",
    language: "Sprache",
    family: (name) => `${name} gehört zur <a href="${FAMILY.de}">Basis-App-Familie</a>.`,
    belongs: `Diese Seite gehört zur <a href="${FAMILY.de}">Basis-App-Familie</a>.`,
    app: "Die App",
    project: "Das Projekt",
    licence: "Lizenz",
    support: "Projekt unterstützen",
    legal: "Rechtliches",
    notice: "Impressum",
    privacy: "Datenschutz",
  },
  en: {
    skip: "Skip to the content",
    navigation: "Pages of the website",
    sections: "On this page",
    start: "Website",
    manual: "Manual",
    source: "Source code",
    language: "Language",
    family: (name) => `${name} belongs to the <a href="${FAMILY.en}">basis-app family</a>.`,
    belongs: `This page belongs to the <a href="${FAMILY.en}">basis-app family</a>.`,
    app: "The app",
    project: "The project",
    licence: "Licence",
    support: "Support the project",
    legal: "Legal",
    notice: "Legal notice",
    privacy: "Privacy policy",
  },
};

/** More entries of the header in the order of the family; what it does not know comes last. */
const ORDER = ["videos", "packages", "demo"];
const rank = ({ id }) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

const WHOLE = /^(?:[a-z][a-z\d+.-]*:|#|\{\{)/iu;
const folderOf = (path) => (path.endsWith("/") ? path.slice(0, -1) : posix.dirname(path));

/** The way from one page of the website to another; both are paths below its root, a folder ends in "/". */
export function way(from, to) {
  if (WHOLE.test(to)) return to;
  const [path, hash] = to.split("#");
  const short = posix.relative(folderOf(from || "./"), path || ".") || ".";
  const folder = path === "" || path.endsWith("/");
  return `${short}${folder ? "/" : ""}${hash === undefined ? "" : `#${hash}`}`;
}

export function website({
  app,
  address,
  repository,
  home,
  manual,
  logo = "logo.svg",
  styles = [],
  navigation = () => [],
  links = () => [],
  licence = "Apache-2.0",
  legal = LEGAL,
  part: whole,
}) {
  const name = escape(app.name);
  const anchor = (to, href, text, more = "") =>
    `<a href="${escape(to(href))}"${more}>${escape(text)}</a>`;
  const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  /** `base` for a page that is shown at any address, such as 404.html, and for the package catalogue. */
  const from = ({ path = "", base }) =>
    base === undefined ? (to) => way(path, to) : (to) => (WHOLE.test(to) ? to : base + to);

  function header({ lang, current, languages, sections = [], ...where }) {
    const t = T[lang];
    const part = where.part ?? whole?.[lang] ?? (current === "manual" ? t.manual : undefined);
    const to = from(where);
    const pages = [
      { id: "start", href: home[lang], text: t.start },
      { id: "manual", href: manual[lang], text: t.manual },
      ...navigation(lang).toSorted((a, b) => rank(a) - rank(b)),
      { id: "source", href: repository, text: t.source },
    ];
    const one = (l) =>
      l === lang
        ? `<span aria-current="true">${l.toUpperCase()}</span>`
        : anchor(
            to,
            languages[l],
            l.toUpperCase(),
            ` hreflang="${l}" lang="${l}" title="${NAMES[l]}"`,
          );
    return `<header class="ba-site-header"><div class="ba-site-wrap ba-site-header__bar">
<a class="ba-site-brand" href="${escape(to(home[lang]))}"><img src="${escape(to(logo))}" alt="" width="34" height="34">${name}${part ? `<span class="ba-site-brand__part">${escape(part)}</span>` : ""}</a>
<nav class="ba-site-nav" aria-label="${t.navigation}">${pages.map((p) => anchor(to, p.href, p.text, p.id === current ? ' aria-current="page"' : "")).join("")}</nav>
<div class="ba-site-header__end"><div class="ba-site-language" role="group" aria-label="${t.language}">${LANGUAGES.map(one).join("")}</div></div>
</div>${sections.length ? `\n<nav class="ba-site-wrap ba-site-sections" aria-label="${t.sections}"><div>${sections.map((s) => anchor(to, s.href ?? `#${s.id}`, s.text, s.current ? ' aria-current="page"' : "")).join("")}</div></nav>` : ""}</header>`;
  }

  function footer({ lang, extra = "", ...where }) {
    const t = T[lang];
    const to = from(where);
    return `<footer class="ba-site-footer"><div class="ba-site-wrap">
<div><p class="ba-site-brand"><img src="${escape(to(logo))}" alt="" width="34" height="34">${name}</p><p>${whole ? t.belongs : t.family(name)}</p>${extra ? `<p>${extra}</p>` : ""}</div>
<div><h2>${whole ? name : t.app}</h2>${list([anchor(to, home[lang], t.start), anchor(to, manual[lang], t.manual), ...links(lang).map((l) => anchor(to, l.href, l.text))])}</div>
<div><h2>${t.project}</h2>${list([anchor(to, repository, t.source), anchor(to, `${repository}/blob/main/LICENSE`, `${t.licence}: ${licence}`), anchor(to, SUPPORT, t.support)])}</div>
<div><h2>${t.legal}</h2>${list([anchor(to, legal.notice[lang], t.notice), anchor(to, legal.privacy[lang], t.privacy)])}</div>
</div></footer>`;
  }

  function page(options) {
    const { lang, path, title, description, main, languages, base, head = "" } = options;
    const to = from({ path, base });
    const whole = (to_) => (WHOLE.test(to_) ? to_ : address + to_);
    const other = LANGUAGES.map(
      (l) => `<link rel="alternate" hreflang="${l}" href="${escape(whole(languages[l]))}">`,
    ).join("\n");
    const social = `https://basis-app.de/social/${app.id}-${lang}.png`;
    return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${base === undefined ? `<link rel="canonical" href="${escape(whole(path))}">\n${other}` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${name}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${escape(whole(path))}">
<meta property="og:image" content="${social}">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${escape(to(logo))}">
${[...styles, ...(options.styles ?? [])].map((href) => `<link rel="stylesheet" href="${escape(to(href))}">`).join("\n")}
${head}</head>
<body class="ba-site">
<a class="ba-site-skip" href="#content">${T[lang].skip}</a>
${header(options)}${options.bar ? `\n${options.bar}` : ""}
<main id="content">
${main}
</main>
${footer(options)}
${(options.scripts ?? []).map((src) => `<script src="${escape(to(src))}" defer></script>\n`).join("")}</body>
</html>
`;
  }

  return { page, header, footer };
}
