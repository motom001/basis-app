/**
 * The catalogue website of a registry, built from `catalogue.json`: overview with "for the start", filters and
 * search, a page per package, "install in my app", and a page that puts an offline bundle together in the browser.
 * Every page exists in German (root) and English (`en/`); everything is readable without JavaScript.
 *
 * The app version comes from the app only in the fragment (`#app=<X.Y.Z>`), never as a query: the fragment goes to
 * no server. The address of one's own app is kept only in the browser (localStorage); the button opens
 * `<app><installPath><id>@<version>`.
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/webseite.py (generic part). Apps add sections per
 * content kind (`kindSection`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  readCatalogue,
  versionTexts,
  type Catalogue,
  type CataloguePackage,
  type CatalogueVersion,
} from "../catalogue.js";
import { escapeHtml as e, markdown, safeHref } from "./markdown.js";
import type { Category } from "./cli.js";

type Lang = "de" | "en";

export interface WebsiteOptions {
  /** `catalogue.json` as published (bytes or parsed). */
  catalogue: Uint8Array | unknown;
  /** Name of the registry, e.g. "CustosHome packages". */
  title: string;
  /** Name of the app, e.g. "CustosHome". */
  app: string;
  /** Address of the registry (repository) and its rules. */
  registryUrl?: string;
  rulesUrl?: string;
  /** Path in the app that installs a package. Default `/workbench/packages?install=`. */
  installPath?: string;
  categories?: readonly Category[];
  /** Extra section of a package page per content kind (HTML, already escaped). */
  kindSection?: (kind: string, v: CatalogueVersion, p: CataloguePackage, lang: Lang) => string;
}

const T = {
  de: {
    lang: "Deutsch",
    packages: "Pakete",
    intro:
      "Pakete erweitern {app} um Vorlagen, Inhalte und Funktionen. Jedes Paket ist geprüft und signiert.",
    start: "Für den Start",
    all: "Alle Pakete",
    search: "Pakete durchsuchen",
    allCategories: "Alle",
    withCode: "Mit Code",
    install: "In meinem {app} installieren",
    appAddress: "Adresse meines {app}",
    appAddressHelp:
      "Die Adresse bleibt nur in diesem Browser. Die Seite sendet nichts an {app} und speichert keine Zugangsdaten.",
    save: "Speichern",
    cancel: "Abbrechen",
    badAddress: "Bitte eine Adresse mit https:// oder http:// angeben.",
    offline: "Ohne Internet",
    registry: "Registry",
    rules: "Regeln",
    version: "Version",
    versions: "Versionen",
    published: "Veröffentlicht",
    needs: "Braucht {app}",
    publisher: "Herausgeber",
    author: "Autor",
    licence: "Lizenz",
    source: "Quelle",
    dependencies: "Braucht diese Pakete",
    contents: "Was das Paket mitbringt",
    code: "Code",
    level: {
      templates: "Nur Vorlagen und Inhalte, kein Code.",
      local: "Bringt Code mit, der nur in {app} arbeitet und das Netz nicht erreicht.",
      network:
        "Bringt Code mit, der Adressen im Netz erreicht. {app} zeigt vor dem Installieren, welche.",
    },
    readme: "Beschreibung",
    changelog: "Änderungen",
    archive: "Archiv",
    checksum: "Prüfsumme (SHA-256)",
    samples: "Beispiele",
    tooNew: "Braucht ein neueres {app}",
    bundleTitle: "Pakete für {app} ohne Internet",
    bundleIntro:
      "Wähle Pakete aus. Die Seite stellt sie mit allen Abhängigkeiten und dem signierten Katalog zu einer Sammeldatei zusammen. Lade sie in {app} unter Pakete > Aus Datei installieren hoch.",
    bundleButton: "Sammeldatei herunterladen",
    bundleNoScript: "Für die Sammeldatei braucht diese Seite JavaScript.",
    nothing: "Keine Pakete gefunden.",
    catalogue: "Katalog vom {date}",
  },
  en: {
    lang: "English",
    packages: "Packages",
    intro:
      "Packages add templates, contents and features to {app}. Every package is checked and signed.",
    start: "For the start",
    all: "All packages",
    search: "Search packages",
    allCategories: "All",
    withCode: "With code",
    install: "Install in my {app}",
    appAddress: "Address of my {app}",
    appAddressHelp:
      "The address stays in this browser only. The page sends nothing to {app} and keeps no credentials.",
    save: "Save",
    cancel: "Cancel",
    badAddress: "Please give an address with https:// or http://.",
    offline: "Without internet",
    registry: "Registry",
    rules: "Rules",
    version: "Version",
    versions: "Versions",
    published: "Published",
    needs: "Needs {app}",
    publisher: "Publisher",
    author: "Author",
    licence: "Licence",
    source: "Source",
    dependencies: "Needs these packages",
    contents: "What the package brings",
    code: "Code",
    level: {
      templates: "Templates and contents only, no code.",
      local: "Brings code that works only inside {app} and does not reach the network.",
      network:
        "Brings code that reaches addresses on the network. {app} shows which before installing.",
    },
    readme: "Description",
    changelog: "Changes",
    archive: "Archive",
    checksum: "Checksum (SHA-256)",
    samples: "Samples",
    tooNew: "Needs a newer {app}",
    bundleTitle: "Packages for {app} without internet",
    bundleIntro:
      "Choose packages. The page puts them together with all dependencies and the signed catalogue into one bundle file. Upload it in {app} under Packages > Install from file.",
    bundleButton: "Download bundle",
    bundleNoScript: "This page needs JavaScript for the bundle.",
    nothing: "No packages found.",
    catalogue: "Catalogue of {date}",
  },
} as const;

/** Names of the built-in content kinds; apps name their own kinds through `kindSection`. */
const KIND_NAMES: Record<string, Record<Lang, string>> = {
  tours: { de: "Rundgänge", en: "Tours" },
  tips: { de: "Tipps", en: "Tips" },
  language: { de: "Sprache", en: "Language" },
  region: { de: "Region", en: "Region" },
};

/** Folder of the browser files (style, scripts) shipped with the package. */
export const siteAssets = (): string => join(dirname(fileURLToPath(import.meta.url)), "../../site");

const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");
const date = (iso: string, lang: Lang) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
};
const nameOf = (p: CataloguePackage, lang: Lang) => (lang === "de" && p.de ? p.de.name : p.name);
const descOf = (p: CataloguePackage, lang: Lang) =>
  lang === "de" && p.de ? p.de.description : p.description;
const prefix = (lang: Lang) => (lang === "de" ? "" : "en/");

/** Builds every file of the website: path → content. */
export function buildWebsite(o: WebsiteOptions): Map<string, string | Uint8Array> {
  const json =
    o.catalogue instanceof Uint8Array
      ? JSON.parse(Buffer.from(o.catalogue).toString("utf8"))
      : o.catalogue;
  const k = readCatalogue(json);
  const files = new Map<string, string | Uint8Array>();
  for (const lang of ["de", "en"] as const) {
    files.set(`${prefix(lang)}index.html`, overview(k, o, lang));
    files.set(`${prefix(lang)}bundle.html`, bundlePage(k, o, lang));
    for (const p of k.packages)
      files.set(`${prefix(lang)}package/${p.id}/index.html`, packagePage(k, p, o, lang));
  }
  const assets = siteAssets();
  for (const f of ["style.css", "site.js", "bundle.js"])
    files.set(f, readFileSync(join(assets, f), "utf8"));
  return files;
}

function frame(
  o: WebsiteOptions,
  lang: Lang,
  depth: number,
  title: string,
  body: string,
  here: string,
  scripts: string[] = [],
) {
  const t = T[lang];
  const v = { app: o.app };
  const root = "../".repeat(depth + (lang === "en" ? 1 : 0));
  const other: Lang = lang === "de" ? "en" : "de";
  const texts = JSON.stringify({
    badAddress: t.badAddress,
    tooNew: fill(t.tooNew, v),
    nothing: t.nothing,
  });
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(title)}</title>
  <link rel="alternate" hreflang="${other}" href="${root}${prefix(other)}${here}">
  <link rel="stylesheet" href="${root}style.css">
  <script src="${root}site.js" defer></script>${scripts.map((s) => `\n  <script src="${root}${s}" defer></script>`).join("")}
</head>
<body data-install-path="${e(o.installPath ?? "/workbench/packages?install=")}" data-texts="${e(texts)}">
  <header class="top">
    <a class="brand" href="${root}${prefix(lang)}index.html">${e(o.title)}</a>
    <nav>
      <a href="${root}${prefix(lang)}bundle.html">${e(t.offline)}</a>
      ${o.registryUrl && safeHref(o.registryUrl) ? `<a href="${e(o.registryUrl)}">${e(t.registry)}</a>` : ""}
      <button type="button" class="link" data-app-address>${e(fill(t.appAddress, v))}</button>
      <a href="${root}${prefix(other)}${here}" hreflang="${other}" lang="${other}">${e(T[other].lang)}</a>
    </nav>
  </header>
  <main>
${body}
  </main>
  <dialog id="app-dialog">
    <form method="dialog" class="stack">
      <h2>${e(fill(t.appAddress, v))}</h2>
      <p class="quiet">${e(fill(t.appAddressHelp, v))}</p>
      <input type="url" id="app-url" required placeholder="https://…" autocomplete="url">
      <p class="error" id="app-error" hidden></p>
      <div class="buttons"><button value="ok" class="button primary">${e(t.save)}</button><button value="cancel" class="link" formnovalidate>${e(t.cancel)}</button></div>
    </form>
  </dialog>
  <footer>${o.rulesUrl && safeHref(o.rulesUrl) ? `<a href="${e(o.rulesUrl)}">${e(t.rules)}</a> · ` : ""}<a href="${root}catalogue.json">catalogue.json</a></footer>
</body>
</html>
`;
}

function tile(p: CataloguePackage, o: WebsiteOptions, lang: Lang, base: string) {
  const v = p.versions.find((x) => x.version === p.current) ?? p.versions[0]!;
  const icon = p.abbreviation ?? nameOf(p, lang).slice(0, 2).toUpperCase();
  return `<li class="tile" data-id="${e(p.id)}" data-categories="${e((p.categories ?? []).join(" "))}" data-code="${v.code}" data-app="${e(v.app)}" data-search="${e(`${p.id} ${p.name} ${p.description} ${p.de?.name ?? ""} ${p.de?.description ?? ""}`.toLowerCase())}">
  <a href="${base}package/${e(p.id)}/index.html"><span class="icon" aria-hidden="true">${e(icon)}</span><strong>${e(nameOf(p, lang))}</strong></a>
  <p>${e(descOf(p, lang))}</p>
  <p class="quiet small">${e(p.current)}${v.code ? ` · ${e(T[lang].code)}` : ""}</p>
</li>`;
}

function overview(k: Catalogue, o: WebsiteOptions, lang: Lang) {
  const t = T[lang];
  const v = { app: o.app };
  const start = (k.recommended ?? [])
    .map((id) => k.packages.find((p) => p.id === id))
    .filter((p): p is CataloguePackage => !!p);
  const used = new Set(k.packages.flatMap((p) => p.categories ?? []));
  const cats = (
    o.categories?.length ? o.categories : [...used].map((key) => ({ key, en: key, de: key }))
  ).filter((c) => used.has(c.key));
  const body = `    <h1>${e(t.packages)}</h1>
    <p class="lead">${e(fill(t.intro, v))}</p>
    ${k.created ? `<p class="quiet small">${e(fill(t.catalogue, { date: date(k.created, lang) }))}</p>` : ""}
    ${start.length ? `<section><h2>${e(t.start)}</h2><ul class="tiles">${start.map((p) => tile(p, o, lang, "")).join("\n")}</ul></section>` : ""}
    <section>
      <h2>${e(t.all)}</h2>
      <div class="filters" data-filters hidden>
        <input type="search" data-search placeholder="${e(t.search)}" aria-label="${e(t.search)}">
        <button type="button" class="chip" data-category="" aria-pressed="true">${e(t.allCategories)}</button>
        ${cats.map((c) => `<button type="button" class="chip" data-category="${e(c.key)}" aria-pressed="false">${e(c[lang])}</button>`).join("\n        ")}
        <label class="chip"><input type="checkbox" data-code-only> ${e(t.withCode)}</label>
      </div>
      <ul class="tiles" data-all>${k.packages.map((p) => tile(p, o, lang, "")).join("\n")}</ul>
      <p class="quiet" data-none hidden>${e(t.nothing)}</p>
    </section>`;
  return frame(o, lang, 0, `${o.title}`, body, "index.html");
}

function packagePage(k: Catalogue, p: CataloguePackage, o: WebsiteOptions, lang: Lang) {
  const t = T[lang];
  const vv = { app: o.app };
  const cur = p.versions.find((x) => x.version === p.current) ?? p.versions[0]!;
  const shown = versionTexts(cur, lang);
  const base = "../../";
  const dep = Object.entries(cur.dependencies).map(([id, r]) => {
    const d = k.packages.find((x) => x.id === id);
    return `<li>${d ? `<a href="../${e(id)}/index.html">${e(nameOf(d, lang))}</a>` : e(id)} <span class="quiet">${e(r)}</span></li>`;
  });
  const kinds = Object.entries(cur.contents).filter(([, list]) => list.length);
  const archiveHref = (v: CatalogueVersion) =>
    /^[a-z]+:/i.test(v.archive)
      ? v.archive
      : `${base}${"../".repeat(lang === "en" ? 1 : 0)}${v.archive}`;
  const github =
    p.author.github && /^[A-Za-z0-9-]{1,39}$/.test(p.author.github)
      ? `https://github.com/${p.author.github}`
      : "";
  const source = safeHref(cur.source) && /^https?:/.test(cur.source) ? cur.source : "";
  const body = `    <article class="package">
    <header class="stack">
      <h1>${e(nameOf(p, lang))}</h1>
      <p class="lead">${e(descOf(p, lang))}</p>
      <p><button type="button" class="button primary" data-install="${e(`${p.id}@${cur.version}`)}" data-app="${e(cur.app)}">${e(fill(t.install, vv))}</button> <span class="error" data-too-new hidden></span></p>
    </header>
    <dl class="facts">
      <dt>${e(t.version)}</dt><dd>${e(cur.version)}${cur.published ? ` · ${e(date(cur.published, lang))}` : ""}</dd>
      <dt>${e(fill(t.needs, vv))}</dt><dd>${e(cur.app)}</dd>
      ${p.publisher ? `<dt>${e(t.publisher)}</dt><dd>${e(p.publisher)}</dd>` : ""}
      <dt>${e(t.author)}</dt><dd>${github ? `<a href="${e(github)}">${e(p.author.name)}</a>` : e(p.author.name)}</dd>
      <dt>${e(t.licence)}</dt><dd>${e(p.licence)}</dd>
      ${source ? `<dt>${e(t.source)}</dt><dd><a href="${e(source)}">${e(source)}</a></dd>` : ""}
      <dt>${e(t.code)}</dt><dd>${e(fill(t.level[cur.level ?? (cur.code ? "local" : "templates")], vv))}</dd>
    </dl>
    ${dep.length ? `<section><h2>${e(t.dependencies)}</h2><ul>${dep.join("")}</ul></section>` : ""}
    ${
      kinds.length || cur.samples
        ? `<section><h2>${e(t.contents)}</h2>${kinds
            .map(
              ([kind, list]) =>
                o.kindSection?.(kind, cur, p, lang) ||
                `<h3>${e(KIND_NAMES[kind]?.[lang] ?? kind)}</h3><ul>${list.map((n) => `<li>${e(n.name)}</li>`).join("")}</ul>`,
            )
            .join("\n")}${cur.samples ? `<p>${e(t.samples)}: ${cur.samples}</p>` : ""}</section>`
        : ""
    }
    ${shown.readme ? `<section class="text"><h2>${e(t.readme)}</h2>${markdown(shown.readme, 2)}</section>` : ""}
    ${shown.changelog ? `<section class="text"><h2>${e(t.changelog)}</h2>${markdown(shown.changelog, 2)}</section>` : ""}
    <section><h2>${e(t.versions)}</h2>
      <table><thead><tr><th>${e(t.version)}</th><th>${e(t.published)}</th><th>${e(fill(t.needs, vv))}</th><th>${e(t.archive)}</th><th>${e(t.checksum)}</th></tr></thead>
      <tbody>${p.versions
        .map(
          (v) =>
            `<tr><td>${e(v.version)}</td><td>${e(v.published ? date(v.published, lang) : "")}</td><td>${e(v.app)}</td><td><a href="${e(archiveHref(v))}">${e(`${p.id}-${v.version}.zip`)}</a></td><td><code class="small">${e(v.sha256)}</code></td></tr>`,
        )
        .join("")}</tbody></table>
    </section>
    </article>`;
  return frame(o, lang, 2, `${nameOf(p, lang)} · ${o.title}`, body, `package/${p.id}/index.html`);
}

function bundlePage(k: Catalogue, o: WebsiteOptions, lang: Lang) {
  const t = T[lang];
  const v = { app: o.app };
  const body = `    <h1>${e(fill(t.bundleTitle, v))}</h1>
    <p class="lead">${e(fill(t.bundleIntro, v))}</p>
    <noscript><p class="error">${e(t.bundleNoScript)}</p></noscript>
    <form class="stack" data-bundle data-catalogue="${lang === "en" ? "../" : ""}catalogue.json">
      <ul class="choices">${k.packages
        .map(
          (p) =>
            `<li><label><input type="checkbox" name="id" value="${e(p.id)}"> <strong>${e(nameOf(p, lang))}</strong> <span class="quiet">${e(p.current)}</span></label></li>`,
        )
        .join("\n")}</ul>
      <p><button class="button primary" disabled>${e(t.bundleButton)}</button></p>
      <p class="quiet" data-status aria-live="polite"></p>
    </form>`;
  return frame(o, lang, 0, `${fill(t.bundleTitle, v)} · ${o.title}`, body, "bundle.html", [
    "bundle.js",
  ]);
}
