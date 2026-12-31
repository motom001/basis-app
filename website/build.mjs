/**
 * Builds the website of the family (#598) into website/dist: German at /, English at /en/.
 *
 *   node website/build.mjs [folder]
 *
 * Static HTML without scripts and without packages to install. The look comes from tokens.css and web.css
 * of @basis-app/ui, the content from family.mjs and texts.mjs, the versions from the packages themselves.
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { apps, checked, gateway, layers, links, starter } from "./family.mjs";
import { houses } from "./houses.mjs";
import { texts } from "./texts.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

export const LANGUAGES = ["de", "en"];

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
  const kind = [app.uses.length === 0 && "earth", pile, used && "used"].filter(Boolean).join(" ");
  const said = `<span class="unseen">${used ? t.yes : t.no}</span>`;
  return `<td role="cell" data-app="${app.id}" class="${kind}">${said}</td>`;
}

function street(lang, t) {
  return `<table class="street" role="table">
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
  const uses = app.uses.length
    ? app.uses.map((id) => `<a href="#package-${id}">${id}</a>`).join(", ")
    : escape(t.standsOnNothing);
  const name = escape(app.name);
  return `<article class="resident" id="${app.id}" data-app="${app.id}">
  ${house(app.id)}
  <div>
    <h3 class="ba-site-h3">${name}</h3>
    <p class="resident__what">${escape(app.what[lang])}</p>
    <p>${escape(app.text[lang])}</p>
    <p class="resident__state">${escape(app.state[lang])}</p>
    <p class="resident__uses">${escape(t.standsOn)}: ${uses}</p>
    <p class="resident__links">${
      app.home
        ? `<a href="${app.home[lang]}">${escape(t.open)}<span class="unseen">: ${name}</span></a>`
        : ""
    }<a href="${app.repository}">${escape(t.code)}<span class="unseen">: ${name}</span></a></p>
  </div>
</article>`;
}

function together(t) {
  const row = (id) =>
    `<li data-app="${id}">${house(id)}<strong>${escape(byId(id).name)}</strong></li>`;
  const branch = (label, ids) =>
    `<div class="branch"><p>${escape(label)}</p><ul>${each(ids, row)}</ul></div>`;
  return `<div class="gate">
  <div class="gate__assistant"><strong>${escape(t.assistant)}</strong><span>${escape(t.assistantText)}</span></div>
  <div class="gate__house" data-app="${gateway.app}">${house(gateway.app)}<strong>${escape(byId(gateway.app).name)}</strong><span>${escape(t.gateText)}</span></div>
  <div class="gate__behind">
    ${branch(t.reads, gateway.reads)}
    ${branch(t.passes, gateway.passes)}
    <div class="branch"><p>${escape(t.others)}</p><p class="branch__more">${escape(t.othersText)}</p></div>
  </div>
</div>`;
}

const packageRow = (entry, lang) => `<div class="package" id="package-${entry.id}">
  <dt>${escape(entry.short[lang])} <code>@basis-app/${entry.id}</code></dt>
  <dd>${escape(entry.text[lang])}</dd>
  <dd class="package__version">${versionOf(entry.id)}</dd>
</div>`;

/** One page. `root` is the way back to the folder with the styles and pictures. */
export function page(lang) {
  const t = texts[lang];
  const root = lang === "de" ? "" : "../";
  const other = lang === "de" ? "en" : "de";
  const otherHref = lang === "de" ? "en/" : "../";
  const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${checked}T00:00:00Z`));
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(t.title)}</title>
<meta name="description" content="${escape(t.description)}">
<link rel="icon" href="${root}logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="${root}tokens.css">
<link rel="stylesheet" href="${root}web.css">
<link rel="stylesheet" href="${root}style.css">
</head>
<body class="ba-site">
<a class="ba-site-skip" href="#content">${escape(t.skip)}</a>
<header class="ba-site-header"><div class="ba-site-wrap ba-site-header__bar">
  <a class="ba-site-brand" href="./"><img src="${root}logo.svg" alt="" width="32" height="32">basis-app <span class="ba-site-brand__part">${escape(t.draft)}</span></a>
  <nav class="ba-site-nav" aria-label="${escape(t.navLabel)}">
    ${each(Object.entries(t.nav), ([id, label]) => `<a href="#${id}">${escape(label)}</a>`)}
  </nav>
  <div class="ba-site-header__end"><a href="${otherHref}" lang="${other}" hreflang="${other}">${escape(t.otherLanguage)}</a><a href="${links.repository}">${escape(t.source)}</a></div>
</div></header>
<main id="content">
<section class="hero">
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
  ${together(t)}
</div></section>

<section class="ba-site-band" id="packages"><div class="ba-site-wrap foundation">
  <div class="ba-site-stack">
    <h2 class="ba-site-h2">${escape(t.packagesHeading)}</h2>
    <p class="ba-site-lead">${escape(t.packagesLead)}</p>
    <p><a href="${links.rules[lang]}">${escape(t.rules)}</a></p>
  </div>
  <dl>
  ${each([...layers, starter], (entry) => packageRow(entry, lang))}
  </dl>
</div></section>

<section class="ba-site-band ba-site-band--surface"><div class="ba-site-wrap ba-site-split">
  <div class="ba-site-stack">
    <h2 class="ba-site-h2">${escape(t.sameHeading)}</h2>
    <p class="ba-site-lead">${escape(t.sameLead)}</p>
    <ul class="ba-site-checks">${each(t.same, (line) => `<li>${escape(line)}</li>`)}</ul>
    <div class="ba-site-buttons"><a class="ba-site-button ba-site-button--primary" href="${root}${links.showcase}">${escape(t.showcase)}</a></div>
    <p class="quiet">${escape(t.showcaseText)}</p>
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
</div></section>

<section class="ba-site-band ba-site-band--deep" id="start"><div class="ba-site-wrap ba-site-stack">
  <h2 class="ba-site-h2">${escape(t.startHeading)}</h2>
  <p class="ba-site-lead">${escape(t.startLead)}</p>
  <pre class="command" tabindex="0" role="region" aria-label="${escape(t.startLabel)}"><code>npm create @basis-app@beta</code></pre>
  <p><a href="${links.guide[lang]}">${escape(t.guide)}</a></p>
</div></section>
</main>
<footer class="ba-site-footer"><div class="ba-site-wrap">
  <div><p class="ba-site-brand">basis-app</p><p class="footer__note">${escape(t.checked(date))}</p></div>
  <div><h2>${escape(t.footFamily)}</h2><ul>${each(apps, (app) => `<li><a href="${app.repository}">${escape(app.name)}</a></li>`)}</ul></div>
  <div><h2>${escape(t.footMore)}</h2><ul>
    <li><a href="${links.docs[lang]}">${escape(t.docs)}</a></li>
    <li><a href="${root}${links.showcase}">${escape(t.showcase)}</a></li>
    <li><a href="${links.licence}">${escape(t.licence)}</a></li>
  </ul></div>
</div></footer>
</body>
</html>
`;
}

export function build(folder) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, "en"), { recursive: true });
  writeFileSync(join(folder, "index.html"), page("de"));
  writeFileSync(join(folder, "en/index.html"), page("en"));
  copyFileSync(at("../packages/ui/src/tokens.css"), join(folder, "tokens.css"));
  copyFileSync(at("../packages/ui/src/web/web.css"), join(folder, "web.css"));
  copyFileSync(at("style.css"), join(folder, "style.css"));
  copyFileSync(at("logo.svg"), join(folder, "logo.svg"));
  const shots = "../docs/screenshots/showcase/";
  copyFileSync(at(`${shots}overview-de.png`), join(folder, "showcase-de.png"));
  copyFileSync(at(`${shots}rooms-en.png`), join(folder, "showcase-en.png"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = resolve(process.argv[2] ?? at("dist"));
  build(folder);
  console.log(`Website written to ${folder}`);
}
