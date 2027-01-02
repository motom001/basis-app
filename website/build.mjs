/**
 * Builds the website of the family (#598) into website/dist: German at /, English at /en/, with the handbook
 * for developers (handbook/, #604).
 *
 *   node website/build.mjs [folder]
 *
 * Static HTML; only the handbook brings scripts and needs `npm ci` before. The look comes from tokens.css and web.css
 * of @basis-app/ui, the content from family.mjs and texts.mjs, the versions from the packages themselves.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { apps, checked, layers, links, relations, starter } from "./family.mjs";
import { buildHandbook, PLACE } from "./handbook/build.mjs";
import { words } from "./handbook/contents.mjs";
import { houses } from "./houses.mjs";
import { legal } from "./legal.mjs";
import { texts } from "./texts.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

export const LANGUAGES = ["de", "en"];

/** Where the site lives: search engines need whole addresses, whatever place it was built for. */
export const SITE = "https://basis-app.de/";

const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const each = (list, make) => list.map(make).join("\n");

export const versionOf = (id) =>
  JSON.parse(readFileSync(at(`../packages/${id}/package.json`), "utf8")).version;

const house = (id) =>
  `<svg class="house" viewBox="0 0 120 150" aria-hidden="true" focusable="false">${houses[id]}</svg>`;

const byId = (id) => apps.find((app) => app.id === id);

/** One cell under a house: a pile down to the deepest package, a dot at every package in use. */
function cell(app, index, t) {
  const deepest = Math.max(...app.uses.map((id) => layers.findIndex((layer) => layer.id === id)));
  const used = app.uses.includes(layers[index].id);
  const pile = index < deepest ? "through" : index === deepest ? "end" : "";
  const kind = [pile, used && "used"].filter(Boolean).join(" ");
  const said = `<span class="unseen">${used ? t.yes : t.no}</span>`;
  return `<td role="cell" data-app="${app.id}" class="${kind}" style="--column: ${apps.indexOf(app) + 1}">${said}</td>`;
}

function street(lang, t) {
  return `<table class="street" role="table" style="--apps: ${apps.length}">
  <caption class="unseen">${escape(t.street)}</caption>
  <thead role="rowgroup"><tr role="row">
    <th role="columnheader" scope="col" class="street__corner"><span class="unseen">${escape(t.layer)}</span></th>
    ${each(
      apps,
      (app) =>
        `<th role="columnheader" scope="col" data-app="${app.id}"><a href="#${app.id}">${house(app.id)}<span class="street__name">${escape(app.name)}</span></a></th>`,
    )}
  </tr></thead>
  <tbody role="rowgroup">
  ${each(
    layers,
    (layer, index) => `<tr role="row">
    <th role="rowheader" scope="row"><a href="#package-${layer.id}">${escape(layer.short[lang])}</a> <code>${layer.id}</code></th>
    ${each(apps, (app) => cell(app, index, t))}
  </tr>`,
  )}
  </tbody>
</table>`;
}

function appEntry(app, lang, t) {
  const uses = app.uses.map((id) => `<a href="#package-${id}">${id}</a>`).join(", ");
  const name = escape(app.name);
  return `<article class="resident" id="${app.id}" data-app="${app.id}">
  ${house(app.id)}
  <div>
    <h3 class="ba-site-h3">${name}</h3>
    <p class="resident__what">${escape(app.what[lang])}</p>
    <p>${escape(app.text[lang])}</p>
    <p class="resident__state">${escape(app.state[lang])}</p>
    <p class="resident__uses">${escape(t.standsOn)}: ${uses}</p>
    <p class="resident__links"><a href="${app.home[lang]}">${escape(t.open)}<span class="unseen">: ${name}</span></a><a href="${app.repository}">${escape(t.code)}<span class="unseen">: ${name}</span></a></p>
  </div>
</article>`;
}

/**
 * The map: CustosHome above, between the two that ask through it (the assistant and DomusVigil), and the
 * other apps in a row below it. Where the middles of the row are, in its own units.
 */
const MAP = { domuspagina: 110, domusvox: 415, ablago: 720, domusarca: 1025 };

const lines = (list, x, y, anchor) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}">${list
    .map((line, index) => `<tspan x="${x}" dy="${index ? 19 : 0}">${escape(line)}</tspan>`)
    .join("")}</text>`;

/** A picture of `relations` for wide screens; the list below it says the same in words. */
function map(lang, t) {
  const gate = 568;
  const guard = 1025;
  const home = (id, x, y) =>
    `<svg data-app="${id}" x="${x - 60}" y="${y}" width="120" height="150" viewBox="0 0 120 150">${houses[id]}</svg>`;
  const line = (relation, d, ends, words) =>
    `<g class="map__line${relation.now ? "" : " map__line--later"}"><path d="${d}"/>${ends.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6"/>`).join("")}${words}</g>`;
  const drawn = relations.map((relation) => {
    const words = relation.map[lang];
    if (relation.to === "domusvigil")
      return line(
        relation,
        `M642 140H${guard - 74}`,
        [
          [642, 140],
          [guard - 74, 140],
        ],
        lines(words, (642 + guard - 74) / 2, 167, "middle"),
      );
    const to = MAP[relation.to];
    if (relation.from === "custoshome") {
      // Each line leaves the gate at its own place, so none hides another.
      const order = Object.keys(MAP).indexOf(relation.to);
      const start = gate - 45 + order * 30;
      const turn = order === 0 || order === 3 ? 235 : 265;
      return line(
        relation,
        `M${start} 176V${turn}H${to}V345`,
        [
          [start, 176],
          [to, 345],
        ],
        // The last one has no room to its right.
        order === 3 ? lines(words, to - 14, 298, "end") : lines(words, to + 14, 298, "start"),
      );
    }
    const from = MAP[relation.from];
    return line(
      relation,
      `M${from + 74} 470H${to - 74}`,
      [
        [from + 74, 470],
        [to - 74, 470],
      ],
      lines(words, (from + to) / 2, 432, "middle"),
    );
  });
  const row = Object.entries(MAP).map(
    ([id, x]) =>
      `${home(id, x, 365)}<text class="map__name" x="${x}" y="543" text-anchor="middle">${escape(byId(id).name)}</text><text x="${x}" y="565" text-anchor="middle">${escape(byId(id).what[lang])}</text>`,
  );
  return `<svg class="map" viewBox="0 0 1136 575" aria-hidden="true" focusable="false">
  <g class="map__line"><path d="M250 85H494"/><circle cx="250" cy="85" r="6"/><circle cx="494" cy="85" r="6"/></g>
  <rect class="map__assistant" x="50" y="50" width="190" height="70" rx="18"/>
  <text class="map__name" x="145" y="91" text-anchor="middle">${escape(t.assistant)}</text>
  ${home("custoshome", gate, 12)}
  <text class="map__name" x="650" y="40">${escape(byId("custoshome").name)}</text>
  ${lines(t.gate, 650, 63, "start")}
  ${home("domusvigil", guard, 12)}
  <text class="map__name" x="${guard}" y="186" text-anchor="middle">${escape(byId("domusvigil").name)}</text>
  <text x="${guard}" y="207" text-anchor="middle">${escape(byId("domusvigil").what[lang])}</text>
  ${drawn.join("\n  ")}
  ${row.join("\n  ")}
</svg>`;
}

function together(lang, t) {
  const pair = ({ from, to, text }) => `<li>
    <span class="pair" aria-hidden="true"><span data-app="${from}">${house(from)}</span><span class="pair__line"></span><span data-app="${to}">${house(to)}</span></span>
    <h4>${escape(byId(from).name)} ${lang === "de" ? "und" : "and"} ${escape(byId(to).name)}</h4>
    <p>${escape(text[lang])}</p>
  </li>`;
  const group = (now) => `<div class="pairs${now ? "" : " pairs--later"}">
    <h3 class="ba-site-h3">${escape(now ? t.now : t.later)}</h3>
    <ul>${each(
      relations.filter((relation) => relation.now === now),
      pair,
    )}</ul>
  </div>`;
  return `${map(lang, t)}
  ${group(true)}
  ${group(false)}
  <p class="quiet">${escape(t.others)}</p>`;
}

const packageRow = (entry, lang, t) => `<div class="package" id="package-${entry.id}">
  <dt>${escape(entry.short[lang])} <code>@basis-app/${entry.id}</code></dt>
  <dd>${escape(entry.text[lang])}</dd>
  <dd class="package__more"><a href="${links.handbook[lang]}package-${entry.id}.html">${escape(t.inHandbook)}<span class="unseen">: ${entry.id}</span></a></dd>
  <dd class="package__version">${versionOf(entry.id)}</dd>
</div>`;

/** The way from a page back to the folder with the styles, pictures and the showcase. */
const rootOf = (lang) => (lang === "de" ? "" : "../");

/** DE | EN at the end of the header; `twin` is the same page in the other language. */
function language(lang, twin, t) {
  const names = { de: ["DE", "Deutsch"], en: ["EN", "English"] };
  const one = (code) =>
    code === lang
      ? `<span aria-current="true">${names[code][0]}</span>`
      : `<a href="${twin}" hreflang="${code}" lang="${code}" title="${names[code][1]}">${names[code][0]}</a>`;
  return `<div class="ba-site-language" role="group" aria-label="${escape(t.language)}">${LANGUAGES.map(one).join("")}</div>`;
}

/**
 * For search engines: the one address of a page, and the same page in each language. Whoever reads neither
 * of them gets the English one.
 */
function addresses(lang, path, twin) {
  const own = new URL(path, SITE).href;
  const other = new URL(twin, own).href;
  const of = (code) => (code === lang ? own : other);
  return [
    `<link rel="canonical" href="${own}">`,
    ...LANGUAGES.map((code) => `<link rel="alternate" hreflang="${code}" href="${of(code)}">`),
    `<link rel="alternate" hreflang="x-default" href="${of("en")}">`,
  ].join("\n");
}

/** What a link to the page shows where somebody shares it, with the picture from social/. */
const shared = (lang, { title, description, path }) =>
  Object.entries({
    "og:type": "website",
    "og:site_name": "basis-app",
    "og:title": title,
    "og:description": description,
    "og:url": new URL(path, SITE).href,
    "og:image": `${SITE}social/basis-app-${lang}.png`,
    "og:image:width": 1280,
    "og:image:height": 640,
  })
    .map(([name, value]) => `<meta property="${name}" content="${escape(value)}">`)
    .concat('<meta name="twitter:card" content="summary_large_image">')
    .join("\n");

/**
 * Header and footer around the content of a page.
 *   title, description   for the browser and for links to the page
 *   path                 address of the page, seen from the top folder ("" for the start page)
 *   twin                 address of the same page in the other language, seen from this one
 *   main                 the content, as HTML
 *   sections             shows the sections of the start page below "Website"
 *   root                 the way back to the top folder, for pages that lie deeper (such as "../../")
 *   styles               further style sheets, addresses seen from the page
 */
export function shell(
  lang,
  {
    title,
    description,
    path,
    twin,
    bar = "",
    main,
    sections = false,
    current,
    root = rootOf(lang),
    styles = [],
  },
) {
  const t = texts[lang];
  const home = `${root}${lang === "de" ? "" : "en/"}` || "./";
  const own = (file) => `${home === "./" ? "" : home}${file}`;
  const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${checked}T00:00:00Z`));
  const below = sections
    ? `<ul class="sections" aria-label="${escape(t.navLabel)}">${Object.entries(t.nav)
        .map(([id, label]) => `<li><a href="#${id}">${escape(label)}</a></li>`)
        .join("")}</ul>`
    : "";
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${addresses(lang, path, twin)}
${shared(lang, { title, description, path })}
<link rel="icon" href="${root}logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="${root}tokens.css">
<link rel="stylesheet" href="${root}web.css">
<link rel="stylesheet" href="${root}style.css">${styles.map((href) => `\n<link rel="stylesheet" href="${href}">`).join("")}
</head>
<body class="ba-site">
<a class="ba-site-skip" href="#content">${escape(t.skip)}</a>
<header class="ba-site-header"><nav class="ba-site-wrap head${sections ? " head--sections" : ""}" aria-label="${escape(t.site.label)}">
  <a class="ba-site-brand" href="${home}"><img src="${root}logo.svg" alt="" width="34" height="34">basis-app${current === "handbook" ? `<span class="ba-site-brand__part">${escape(words[lang].name)}</span>` : ""}</a>
  <ul class="head__links">
    <li class="head__home"><a href="${home}"${sections ? ' aria-current="page"' : ""}>${escape(t.site.home)}</a>${below}</li>
    <li><a href="${root}${PLACE[lang].folder}/"${current === "handbook" ? ' aria-current="page"' : ""}>${escape(words[lang].name)}</a></li>
    <li><a href="${root}${links.showcase}">${escape(t.site.showcase)}</a></li>
    <li><a href="${links.repository}">${escape(t.site.source)}</a></li>
  </ul>
  ${language(lang, twin, t)}
</nav></header>${bar}
<main id="content">
${main}
</main>
<footer class="ba-site-footer"><div class="ba-site-wrap">
  <div><p class="ba-site-brand">basis-app</p><p class="footer__note">${escape(t.checked(date))}</p></div>
  <div><h2>${escape(t.footFamily)}</h2><ul>${each(apps, (app) => `<li><a href="${app.repository}">${escape(app.name)}</a></li>`)}</ul></div>
  <div><h2>${escape(t.footMore)}</h2><ul>
    <li><a href="${root}${PLACE[lang].folder}/">${escape(words[lang].title)}</a></li>
    <li><a href="${links.docs[lang]}">${escape(t.docs)}</a></li>
    <li><a href="${root}${links.showcase}">${escape(t.showcase)}</a></li>
    <li><a href="${links.repository}">${escape(t.site.source)}</a></li>
    <li><a href="${links.licences[lang]}">${escape(t.licences)}</a></li>
    <li><a href="${links.licence}">${escape(t.licence)}</a></li>
    <li><a href="${links.support}">${escape(t.support)}</a></li>
    ${each(Object.entries(legal), ([id, entry]) => `<li><a href="${own(entry.file[lang])}">${escape(t.legal[id])}</a></li>`)}
  </ul></div>
</div></footer>
</body>
</html>
`;
}

/** The start page. */
export function page(lang) {
  const t = texts[lang];
  const root = rootOf(lang);
  return shell(lang, {
    title: t.title,
    description: t.description,
    path: lang === "de" ? "" : "en/",
    twin: lang === "de" ? "en/" : "../",
    sections: true,
    main: `<section class="hero">
  <div class="ba-site-wrap hero__words">
    <h1 class="ba-site-title">${escape(t.heading)}</h1>
    <p class="ba-site-lead">${escape(t.lead)}</p>
  </div>
  ${street(lang, t)}
  <p class="hero__hint ba-site-wrap">${escape(t.hint)}</p>
</section>

<section class="ba-site-band" id="apps"><div class="ba-site-wrap ba-site-stack">
  <h2 class="ba-site-h2">${escape(t.appsHeading)}</h2>
  <p class="ba-site-lead">${escape(t.appsLead)}</p>
  <div class="residents">
  ${each(apps, (app) => appEntry(app, lang, t))}
  </div>
</div></section>

<section class="ba-site-band ba-site-band--surface" id="together"><div class="ba-site-wrap ba-site-stack">
  <h2 class="ba-site-h2">${escape(t.togetherHeading)}</h2>
  <p class="ba-site-lead">${escape(t.togetherLead)}</p>
  ${together(lang, t)}
</div></section>

<section class="ba-site-band" id="packages"><div class="ba-site-wrap foundation">
  <div class="ba-site-stack">
    <h2 class="ba-site-h2">${escape(t.packagesHeading)}</h2>
    <p class="ba-site-lead">${escape(t.packagesLead)}</p>
    <p>${escape(t.packagesNote)}</p>
    <p><a href="${links.rules[lang]}">${escape(t.rules)}</a></p>
  </div>
  <dl>
  ${each([...layers, starter], (entry) => packageRow(entry, lang, t))}
  </dl>
</div></section>

<section class="ba-site-band ba-site-band--surface"><div class="ba-site-wrap ba-site-split">
  <div class="ba-site-stack">
    <h2 class="ba-site-h2">${escape(t.sameHeading)}</h2>
    <p class="ba-site-lead">${escape(t.sameLead)}</p>
    <ul class="ba-site-checks">${each(t.same, (line) => `<li>${escape(line)}</li>`)}</ul>
    <div class="ba-site-buttons"><a class="ba-site-button ba-site-button--primary" href="${root}${links.showcase}">${escape(t.showcase)}</a><a class="ba-site-button" href="${links.controls[lang]}">${escape(t.controls)}</a></div>
    <p class="quiet">${escape(t.showcaseText)}</p>
    <p><a href="${links.everyApp[lang]}">${escape(t.everyApp)}</a></p>
  </div>
  <img class="ba-site-shot" src="${root}showcase-${lang}.png" alt="${escape(t.picture)}" width="2560" height="1440" loading="lazy">
</div></section>

<section class="ba-site-band" id="changes"><div class="ba-site-wrap ba-site-stack">
  <h2 class="ba-site-h2">${escape(t.changesHeading)}</h2>
  <p class="ba-site-lead">${escape(t.changesLead)}</p>
  <ol class="way">
  ${each(t.changes, ([when, name, text]) => `<li><span class="way__when">${escape(when)}</span><strong>${escape(name)}</strong><span>${escape(text)}</span></li>`)}
  </ol>
  <p class="way__end">${escape(t.changesEnd)}</p>
  <p><a href="${links.releases[lang]}">${escape(t.releases)}</a></p>
</div></section>

<section class="ba-site-band ba-site-band--deep" id="start"><div class="ba-site-wrap ba-site-stack">
  <h2 class="ba-site-h2">${escape(t.startHeading)}</h2>
  <p class="ba-site-lead">${escape(t.startLead)}</p>
  <pre class="command" tabindex="0" role="region" aria-label="${escape(t.startLabel)}"><code>npm create @basis-app@beta</code></pre>
  <p class="further"><a href="${links.guide[lang]}">${escape(t.guide)}</a><a href="${links.contribute[lang]}">${escape(t.contribute)}</a></p>
</div></section>`,
  });
}

/** Legal notice or privacy policy. */
export function legalPage(id, lang) {
  const { file, body } = legal[id];
  const heading = texts[lang].legal[id];
  return shell(lang, {
    title: `${heading}: basis-app`,
    description: `${heading}: basis-app`,
    path: lang === "de" ? file.de : `en/${file.en}`,
    twin: lang === "de" ? `en/${file.en}` : `../${file.de}`,
    main: `<article class="ba-site-wrap legal"><h1 class="ba-site-title">${escape(heading)}</h1>${body[lang]}</article>`,
  });
}

/**
 * Adds a stamp of their content to the addresses of styles, scripts and pictures (`style.css?v=1a2b3c4d`).
 * Browsers keep every file for a while, each on its own: without it a new page meets the old styles.
 */
function stamp(folder) {
  const stamps = new Map();
  const stampOf = (file) => {
    if (!stamps.has(file))
      stamps.set(
        file,
        existsSync(file)
          ? `?v=${createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8)}`
          : "",
      );
    return stamps.get(file);
  };
  for (const page of readdirSync(folder, { recursive: true })) {
    if (!page.endsWith(".html")) continue;
    const path = join(folder, page);
    const html = readFileSync(path, "utf8").replace(
      /( (?:href|src|data-search)=")([^":?#]+\.(?:css|js|svg|png))"/gu,
      (_, start, file) => `${start}${file}${stampOf(join(dirname(path), file))}"`,
    );
    writeFileSync(path, html);
  }
}

export async function build(folder) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, "en"), { recursive: true });
  writeFileSync(join(folder, "index.html"), page("de"));
  writeFileSync(join(folder, "en/index.html"), page("en"));
  for (const [id, { file }] of Object.entries(legal)) {
    writeFileSync(join(folder, file.de), legalPage(id, "de"));
    writeFileSync(join(folder, "en", file.en), legalPage(id, "en"));
  }
  copyFileSync(at("legal.json"), join(folder, "legal.json"));
  copyFileSync(at("../packages/ui/src/tokens.css"), join(folder, "tokens.css"));
  copyFileSync(at("../packages/ui/src/web/web.css"), join(folder, "web.css"));
  copyFileSync(at("style.css"), join(folder, "style.css"));
  copyFileSync(at("logo.svg"), join(folder, "logo.svg"));
  const shots = "../docs/screenshots/showcase/";
  copyFileSync(at(`${shots}overview-de.png`), join(folder, "showcase-de.png"));
  copyFileSync(at(`${shots}rooms-en.png`), join(folder, "showcase-en.png"));
  // Every website of the family names its picture at this address, so the files keep their names.
  cpSync(at("social/pictures"), join(folder, "social"), {
    recursive: true,
    filter: (path) => !path.endsWith(".json"),
  });
  await buildHandbook(folder, shell);
  stamp(folder);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = resolve(process.argv[2] ?? at("dist"));
  await build(folder);
  console.log(`Website written to ${folder}`);
}
