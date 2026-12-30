/**
 * The catalogue website of a registry, built from `catalogue.json`: an overview with "for the start", search,
 * filters and tiles or a list; a page per package with what it brings, what it may do, its description, changes,
 * versions and the packages that go with it; "install in my app"; and a page that puts an offline bundle together
 * in the browser. Every page exists in German (root) and English (`en/`); everything is readable without JavaScript.
 *
 * The look follows Ablago's package catalogue (motom001/dms-registry, werkzeuge/webseite.py): an icon per package
 * (Lucide, `site/icons/`), small tiles with one sentence, a fit mark for the version of one's own app, and sections
 * that fold on the package page.
 *
 * The app version comes from the app only in the fragment (`#app=<X.Y.Z>`), never as a query: the fragment goes to
 * no server. The address of one's own app is kept only in the browser (localStorage); the button opens
 * `<app><installPath><id>@<version>`. Apps add sections per content kind (`kindSection`).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  readCatalogue,
  versionTexts,
  type Catalogue,
  type CataloguePackage,
  type CatalogueVersion,
  type Named,
} from "../catalogue.js";
import { escapeHtml as e, markdown, safeHref } from "./markdown.js";
import type { Category } from "./cli.js";

type Lang = "de" | "en";
type Texts = { en: string; de: string };

/** What the website reads from a package's manifest, beyond the catalogue: its tools and settings. */
export interface ManifestView {
  tools?: Array<{
    name: string;
    title?: string;
    description?: string;
    kind?: string;
    /** Default level for AI assistants: the tool is locked for them until allowed (#344). */
    assistant?: string;
    de?: { title?: string; description?: string };
  }>;
  settings?: Array<{
    key: string;
    name?: string;
    type?: string;
    required?: boolean;
    help?: string;
    de?: { name?: string; help?: string };
  }>;
  /** Settings whose value is an address the code may reach. */
  addresses?: string[];
  /** Several instances (connections) of the package. */
  instances?: string;
}

/**
 * Head and foot of the app's website, so that the catalogue looks like a part of it. The HTML comes from the
 * registry itself and goes into the pages as it is, with these placeholders filled in:
 *
 *   {{ROOT}}          from the page to the root of the catalogue ("", "../" …); the files are in {{ROOT}}frame/
 *   {{DE}}, {{EN}}    the same page in German and in English
 *   {{EXTRA}}         the catalogue's own notes: rules, catalogue.json, licence of the icons (belongs in the foot)
 */
export interface WebsiteFrame {
  header: Texts;
  footer: Texts;
  /** Further files by name (styles, logos), published in `frame/`; every `.css` is linked in all pages. */
  files?: ReadonlyMap<string, string | Uint8Array>;
}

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
  /** Website and manual of the app, linked in the head of every page; `{lang}` becomes the page's language. */
  homeUrl?: string;
  manualUrl?: string;
  /** The app's logo (SVG), shown next to the name and used as favicon. */
  logo?: string;
  /** The app's own head and foot for every page, in place of the built-in ones. */
  frame?: WebsiteFrame;
  /** Names of the app's own content kinds. */
  kinds?: Record<string, Texts>;
  /** Icon (Lucide name in `site/icons/`) per package id; wins over the icon of the catalogue entry. */
  icons?: Record<string, string>;
  /** What the manifests say beyond the catalogue (tools, settings), per package id. */
  manifests?: Record<string, ManifestView>;
  /** Extra section of a package page per content kind (HTML, already escaped). */
  kindSection?: (kind: string, v: CatalogueVersion, p: CataloguePackage, lang: Lang) => string;
}

const T = {
  de: {
    lang: "Deutsch",
    languages: "Sprache",
    catalogue: "Paketkatalog",
    packagesFor: "Pakete für {app}",
    intro:
      "Fertige Pakete für dein {app} – Open Source, geprüft und signiert. Installieren unter <strong>Werkbank → Pakete</strong> oder direkt von hier.",
    start: "Für den Anfang",
    startText: "Mit diesen Paketen fangen die meisten an – den Rest findest du darunter.",
    all: "Alle Pakete",
    more: "Weitere Pakete",
    moreText: "Suche, Kategorie und Autor grenzen die Liste ein.",
    search: "Paket suchen …",
    searchLabel: "Pakete durchsuchen",
    category: "Kategorie",
    allCategories: "Alle Kategorien",
    author: "Autor",
    allAuthors: "Alle Autoren",
    kind: "Paketart",
    allKinds: "Alle Paketarten",
    kindCode: "Mit Werkzeugen und Code",
    kindTemplates: "Nur Vorlagen und Inhalte",
    view: "Ansicht",
    tiles: "Kacheln",
    list: "Liste",
    yourVersion: "Deine {app}-Version",
    versionPlaceholder: "z. B. 0.3.0",
    versionHelp: "Steht in {app} in der Werkbank unter „Versionen“. Bleibt nur in diesem Browser.",
    onlyFitting: "Nur Pakete, die zu meinem {app} passen",
    onlyLocal: "Nur Pakete, die nichts im Netz erreichen",
    fits: "passt zu deinem {app}",
    older: "{app}-Update empfohlen",
    needs: "braucht {app} {version} oder neuer",
    nothing: "Keine Pakete gefunden.",
    state: "Stand",
    count: ["Paket", "Pakete"],
    install: "In meinem {app} installieren",
    appAddress: "{app}-Adresse",
    appAddressTitle: "Adresse deines {app}",
    appAddressHelp:
      "Zum Beispiel https://custoshome.example.org. Die Adresse bleibt nur in diesem Browser; die Seite sendet nichts an {app} und speichert keine Zugangsdaten.",
    save: "Speichern und öffnen",
    cancel: "Abbrechen",
    badAddress: "Bitte eine Adresse mit https:// oder http:// angeben.",
    offline: "Pakete herunterladen",
    manual: "Handbuch",
    home: "Website",
    registry: "Registry",
    rules: "Regeln für Pakete",
    icons: "Symbole: Lucide (ISC-Lizenz)",
    back: "← Alle Pakete",
    by: "von",
    version: "Version",
    versionOf: "{version} vom {date}",
    versions: "Alle Versionen",
    date: "Datum",
    download: "Download",
    archive: "Archiv",
    installShort: "installieren",
    needsApp: "Nötige {app}-Version",
    publisher: "Herausgeber",
    licence: "Lizenz",
    source: "Quellcode",
    sourceLink: "auf GitHub ansehen",
    checksum: "Prüfsumme (SHA-256)",
    dependencies: "Abhängigkeiten",
    none: "keine",
    report: "Fehler oder Wunsch zu diesem Paket melden",
    reportNote: "(auf GitHub; übertragen wird nur der Paketname)",
    brings: "Was mitkommt",
    may: "Was das Paket darf",
    readme: "Beschreibung",
    readmeShort: "ausführlich",
    changelog: "Änderungen",
    advanced: "Für Fortgeschrittene und Entwickler",
    advancedShort: "Version, Lizenz, Quellcode, Prüfsumme",
    tools: ["Werkzeug", "Werkzeuge"],
    toolsText:
      "Werkzeuge, die dein KI-Assistent über {app} aufrufen kann. Wer welches nutzen darf, legst du in {app} unter „Berechtigungen“ fest.",
    read: "liest",
    write: "ändert – fragt vorher",
    locked: "für KI-Assistenten gesperrt, bis du es erlaubst",
    settings: ["Einstellung", "Einstellungen"],
    required: "Pflicht",
    secret: "geheim, wird versiegelt gespeichert",
    instances:
      "Mehrere Verbindungen: ein Gerät oder Dienst je Verbindung, jede mit eigener Adresse und Anmeldung.",
    samples: ["Beispiel", "Beispiele"],
    nothingInside: "Das Paket bringt keine Inhalte mit, nur Code.",
    times: "{n}-mal",
    level: {
      templates: "Kein Code: Das Paket bringt nur Vorlagen und Inhalte für {app} mit.",
      local: "Bringt Code mit, der nur in {app} arbeitet und das Netz nicht erreicht.",
      network:
        "Bringt Code mit, der Adressen im Netz erreicht. {app} zeigt vor dem Installieren, welche, und fragt nach der Bestätigung.",
    },
    levelShort: {
      templates: "nur Vorlagen, kein Code",
      local: "kein Zugriff aufs Netz",
      network: "erreicht Adressen im Netz",
    },
    reaches: "Erreicht nur die Adressen aus diesen Einstellungen:",
    sandbox:
      "Der Code läuft in einer abgeschotteten WebAssembly-Umgebung von {app}: kein Zugriff auf Dateien, nur auf das, was {app} ihm gibt.",
    goesWith: "Passt dazu",
    needsPkgs: "Braucht",
    similar: "Ähnliche Pakete",
    moreBy: "Weitere Pakete von {author}",
    fitNote: "Passt zu deinem {app} {version}.",
    olderNote:
      "Die neueste Version braucht {app} {needed}. Zu deinem {app} {version} passt Version {fits}.",
    noFitNote: "Braucht {app} {needed} oder neuer – du hast {version}.",
    askVersion: "Passt das Paket zu deinem {app}? Deine {app}-Version:",
    change: "ändern",
    bundleTitle: "Pakete für {app} ohne Internet",
    bundleIntro:
      "Wähle Pakete aus. Die Seite stellt sie mit allen Abhängigkeiten und dem signierten Katalog zu einer Sammeldatei zusammen. Lade sie in {app} unter Pakete > Aus Datei installieren hoch.",
    bundleButton: "Sammeldatei herunterladen",
    bundleNoScript: "Für die Sammeldatei braucht diese Seite JavaScript.",
    description: "Pakete für {app}: geprüft und signiert",
  },
  en: {
    lang: "English",
    languages: "Language",
    catalogue: "Package catalogue",
    packagesFor: "Packages for {app}",
    intro:
      "Ready-made packages for your {app} – open source, checked and signed. Install them under <strong>Workbench → Packages</strong> or straight from here.",
    start: "For the start",
    startText: "Most start with these packages – the rest is below.",
    all: "All packages",
    more: "More packages",
    moreText: "Search, category and author narrow the list.",
    search: "Search packages …",
    searchLabel: "Search packages",
    category: "Category",
    allCategories: "All categories",
    author: "Author",
    allAuthors: "All authors",
    kind: "Kind of package",
    allKinds: "All kinds",
    kindCode: "With tools and code",
    kindTemplates: "Templates and contents only",
    view: "View",
    tiles: "Tiles",
    list: "List",
    yourVersion: "Your {app} version",
    versionPlaceholder: "e.g. 0.3.0",
    versionHelp: "{app} shows it in the Workbench under “Versions”. It stays in this browser only.",
    onlyFitting: "Only packages that fit my {app}",
    onlyLocal: "Only packages that reach nothing on the network",
    fits: "fits your {app}",
    older: "{app} update recommended",
    needs: "needs {app} {version} or newer",
    nothing: "No packages found.",
    state: "As of",
    count: ["package", "packages"],
    install: "Install in my {app}",
    appAddress: "{app} address",
    appAddressTitle: "Address of your {app}",
    appAddressHelp:
      "For example https://custoshome.example.org. The address stays in this browser only; the page sends nothing to {app} and keeps no credentials.",
    save: "Save and open",
    cancel: "Cancel",
    badAddress: "Please give an address with https:// or http://.",
    offline: "Download packages",
    manual: "Manual",
    home: "Website",
    registry: "Registry",
    rules: "Rules for packages",
    icons: "Icons: Lucide (ISC licence)",
    back: "← All packages",
    by: "by",
    version: "Version",
    versionOf: "{version} of {date}",
    versions: "All versions",
    date: "Date",
    download: "Download",
    archive: "Archive",
    installShort: "install",
    needsApp: "Needed {app} version",
    publisher: "Publisher",
    licence: "Licence",
    source: "Source code",
    sourceLink: "see it on GitHub",
    checksum: "Checksum (SHA-256)",
    dependencies: "Dependencies",
    none: "none",
    report: "Report a bug or a wish for this package",
    reportNote: "(on GitHub; only the package name is passed on)",
    brings: "What comes with it",
    may: "What the package may do",
    readme: "Description",
    readmeShort: "in full",
    changelog: "Changes",
    advanced: "For the advanced and developers",
    advancedShort: "version, licence, source code, checksum",
    tools: ["tool", "tools"],
    toolsText:
      "Tools your AI assistant can call through {app}. Who may use which one you set in {app} under “Rights”.",
    read: "reads",
    write: "changes – asks first",
    locked: "locked for AI assistants until you allow it",
    settings: ["setting", "settings"],
    required: "required",
    secret: "secret, stored sealed",
    instances:
      "Several connections: one device or service per connection, each with its own address and sign-in.",
    samples: ["sample", "samples"],
    nothingInside: "The package brings no contents, only code.",
    times: "{n} times",
    level: {
      templates: "No code: the package brings only templates and contents for {app}.",
      local: "Brings code that works only inside {app} and does not reach the network.",
      network:
        "Brings code that reaches addresses on the network. {app} shows which before installing and asks for confirmation.",
    },
    levelShort: {
      templates: "templates only, no code",
      local: "no network access",
      network: "reaches addresses on the network",
    },
    reaches: "Reaches only the addresses from these settings:",
    sandbox:
      "The code runs in a sealed-off WebAssembly sandbox of {app}: no access to files, only to what {app} hands it.",
    goesWith: "Goes with it",
    needsPkgs: "Needs",
    similar: "Similar packages",
    moreBy: "More packages by {author}",
    fitNote: "Fits your {app} {version}.",
    olderNote: "The newest version needs {app} {needed}. Version {fits} fits your {app} {version}.",
    noFitNote: "Needs {app} {needed} or newer – you have {version}.",
    askVersion: "Does the package fit your {app}? Your {app} version:",
    change: "change",
    bundleTitle: "Packages for {app} without internet",
    bundleIntro:
      "Choose packages. The page puts them together with all dependencies and the signed catalogue into one bundle file. Upload it in {app} under Packages > Install from file.",
    bundleButton: "Download bundle",
    bundleNoScript: "This page needs JavaScript for the bundle.",
    description: "Packages for {app}: checked and signed",
  },
} as const;

/** Names of the built-in content kinds; apps name their own kinds through `kinds` or `kindSection`. */
const KIND_NAMES: Record<string, Texts> = {
  tours: { de: "Rundgänge", en: "Tours" },
  tips: { de: "Tipps", en: "Tips" },
  language: { de: "Sprache", en: "Language" },
  region: { de: "Region", en: "Region" },
};

/** Folder of the browser files (style, scripts, icons) shipped with the package. */
export const siteAssets = (): string => join(dirname(fileURLToPath(import.meta.url)), "../../site");

/** The Lucide icons shipped in `site/icons/`, by name. */
let iconCache: Map<string, string> | undefined;
export function icons(): Map<string, string> {
  if (iconCache) return iconCache;
  const dir = join(siteAssets(), "icons");
  iconCache = new Map(
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".svg"))
          .map((f) => [f.slice(0, -4), readFileSync(join(dir, f), "utf8").trim()])
      : [],
  );
  return iconCache;
}

/** Fills `{name}`; an unknown name stays for the browser (`{version}` of the fit marks). */
const fill = (s: string, v: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (all, k: string) => v[k] ?? all);
const plural = (n: number, words: readonly [string, string] | readonly string[]) =>
  `${n} ${n === 1 ? words[0] : words[1]}`;
const date = (iso: string, lang: Lang) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
        day: "numeric",
        month: lang === "de" ? "2-digit" : "short",
        year: "numeric",
        timeZone: "UTC",
      });
};
/** Without trailing slashes; a loop, not a regular expression, so long runs of "/" stay cheap. */
const trimSlashes = (s: string) => {
  let end = s.length;
  while (end > 0 && s[end - 1] === "/") end--;
  return s.slice(0, end);
};
const nameOf = (p: CataloguePackage, lang: Lang) => (lang === "de" && p.de ? p.de.name : p.name);
const descOf = (p: CataloguePackage, lang: Lang) =>
  lang === "de" && p.de ? p.de.description : p.description;
const prefix = (lang: Lang) => (lang === "de" ? "" : "en/");
const currentOf = (p: CataloguePackage) =>
  p.versions.find((x) => x.version === p.current) ?? p.versions[0]!;
const levelOf = (v: CatalogueVersion) => v.level ?? (v.code ? "local" : "templates");
/** The first sentence of a description: small tiles show only that. */
const firstSentence = (text: string) => /^(.+?[.!?])(\s|$)/.exec(text.trim())?.[1] ?? text.trim();
/** Versions with the app they need, newest first, for the fit mark in the browser. */
const versionData = (p: CataloguePackage) =>
  JSON.stringify(p.versions.map((v) => [v.version, v.app]));
const githubOf = (p: CataloguePackage) =>
  p.author.github && /^[A-Za-z0-9-]{1,39}$/.test(p.author.github)
    ? `https://github.com/${p.author.github}`
    : "";

function icon(p: CataloguePackage, size: "" | "large" | "small" = "") {
  const cls = ["icon", ...(size ? [size] : [])].join(" ");
  const svg = p.icon ? icons().get(p.icon) : undefined;
  if (!svg)
    return `<span class="${cls}" aria-hidden="true">${e(p.abbreviation ?? p.name.slice(0, 1).toUpperCase())}</span>`;
  const abbr = p.abbreviation ? `<span class="abbr">${e(p.abbreviation)}</span>` : "";
  return `<span class="${cls} svg" aria-hidden="true">${svg}${abbr}</span>`;
}

/** Builds every file of the website: path → content. */
export function buildWebsite(o: WebsiteOptions): Map<string, string | Uint8Array> {
  const json =
    o.catalogue instanceof Uint8Array
      ? JSON.parse(Buffer.from(o.catalogue).toString("utf8"))
      : o.catalogue;
  const read = readCatalogue(json);
  const extra = o.icons ?? {};
  const k: Catalogue = {
    ...read,
    packages: read.packages.map((p): CataloguePackage => {
      const named = extra[p.id];
      return named ? { ...p, icon: named } : p;
    }),
  };
  const assets = siteAssets();
  const browser = new Map(
    ["style.css", "site.js", "bundle.js"].map((f) => [f, readFileSync(join(assets, f), "utf8")]),
  );
  // Changes with the browser files, so that a new style is fetched, not the cached one.
  const hash = createHash("sha256").update([...browser.values()].join("\n"));
  for (const c of o.frame?.files?.values() ?? []) hash.update(c);
  const stamp = hash.digest("hex").slice(0, 10);
  const files = new Map<string, string | Uint8Array>();
  const ctx: Ctx = { k, o, stamp, logo: o.logo && /<svg[\s>]/.test(o.logo) ? o.logo : undefined };
  for (const lang of ["de", "en"] as const) {
    files.set(`${prefix(lang)}index.html`, overview(ctx, lang));
    files.set(`${prefix(lang)}bundle.html`, bundlePage(ctx, lang));
    for (const p of k.packages)
      files.set(`${prefix(lang)}package/${p.id}/index.html`, packagePage(ctx, p, lang));
  }
  for (const [f, c] of browser) files.set(f, c);
  files.set("icons-LICENSE.txt", readFileSync(join(assets, "icons", "LICENSE"), "utf8"));
  if (ctx.logo) files.set("logo.svg", ctx.logo);
  for (const [f, c] of o.frame?.files ?? []) files.set(`frame/${f}`, c);
  return files;
}

interface Ctx {
  k: Catalogue;
  o: WebsiteOptions;
  stamp: string;
  logo: string | undefined;
}

function frame(
  c: Ctx,
  lang: Lang,
  depth: number,
  title: string,
  body: string,
  here: string,
  options: { description?: string; scripts?: string[] } = {},
) {
  const { o } = c;
  const t = T[lang];
  const v = { app: o.app };
  // From a page of the language to the root of the website.
  const root = "../".repeat(depth + (lang === "en" ? 1 : 0));
  const start = `${root}${prefix(lang)}index.html`;
  const texts = JSON.stringify({
    badAddress: t.badAddress,
    fits: fill(t.fits, v),
    older: fill(t.older, v),
    needs: fill(t.needs, v),
    fitNote: fill(t.fitNote, v),
    olderNote: fill(t.olderNote, v),
    noFitNote: fill(t.noFitNote, v),
    askVersion: fill(t.askVersion, v),
    versionPlaceholder: t.versionPlaceholder,
    change: t.change,
  });
  // `{lang}` in an address becomes the language of the page ("de", "en").
  const link = (address: string | undefined, text: string) => {
    const href = address?.replaceAll("{lang}", lang);
    return href && safeHref(href) && /^https?:/.test(href)
      ? `<a href="${e(href)}">${e(text)}</a>`
      : "";
  };
  const languages = (["de", "en"] as const)
    .map(
      (l) =>
        `<a href="${root}${prefix(l)}${here}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="page"' : ""}>${e(T[l].lang)}</a>`,
    )
    .join(" · ");
  const alternates = (["de", "en"] as const)
    .map((l) => `\n  <link rel="alternate" hreflang="${l}" href="${root}${prefix(l)}${here}">`)
    .join("");
  const bundle = `<a href="${root}${prefix(lang)}bundle.html">${e(t.offline)}</a>`;
  const registry = link(o.registryUrl, t.registry);
  const address = `<button type="button" class="link" data-app-address>${e(fill(t.appAddress, v))}</button>`;
  const extra = `${o.rulesUrl && safeHref(o.rulesUrl) ? `<a href="${e(o.rulesUrl)}">${e(t.rules)}</a> · ` : ""}<a href="${root}catalogue.json">catalogue.json</a> · <a href="${root}icons-LICENSE.txt">${e(t.icons)}</a>`;
  const own = (part: Texts) =>
    part[lang]
      .trim()
      .replaceAll("{{ROOT}}", () => root)
      .replaceAll("{{DE}}", () => `${root}${prefix("de")}${here}`)
      .replaceAll("{{EN}}", () => `${root}${prefix("en")}${here}`)
      .replaceAll("{{EXTRA}}", () => extra);
  const styles = [...(o.frame?.files?.keys() ?? [])]
    .filter((f) => f.endsWith(".css"))
    .map((f) => `\n  <link rel="stylesheet" href="${root}frame/${e(f)}?v=${c.stamp}">`)
    .join("");
  const head = o.frame
    ? own(o.frame.header)
    : `<header class="top">
    <a class="brand" href="${start}">${c.logo ? `<img src="${root}logo.svg" alt="" width="28" height="28">` : ""}${e(`${o.app} – ${t.catalogue}`)}</a>
    <nav>
      ${bundle}
      ${link(o.manualUrl, t.manual)}
      ${link(o.homeUrl, t.home)}
      ${registry}
      ${address}
    </nav>
    <nav class="languages" aria-label="${e(t.languages)}">${languages}</nav>
  </header>`;
  // With the app's own head, the links of the catalogue itself stand in a row above the foot.
  const foot = o.frame
    ? `<nav class="site-links" aria-label="${e(t.catalogue)}">${bundle}${registry}${address}</nav>
  ${own(o.frame.footer)}`
    : `<footer>${extra}</footer>`;
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(title)}</title>
  <meta name="description" content="${e(options.description ?? fill(t.description, v))}">${alternates}${c.logo ? `\n  <link rel="icon" href="${root}logo.svg" type="image/svg+xml">` : ""}
  <link rel="stylesheet" href="${root}style.css?v=${c.stamp}">${styles}
  <script src="${root}site.js?v=${c.stamp}" defer></script>${(options.scripts ?? []).map((s) => `\n  <script src="${root}${s}?v=${c.stamp}" defer></script>`).join("")}
</head>
<body data-install-path="${e(o.installPath ?? "/workbench/packages?install=")}" data-texts="${e(texts)}">
  ${head}
  <main>
${body}
  </main>
  <dialog id="app-dialog">
    <form method="dialog" class="stack">
      <h2>${e(fill(t.appAddressTitle, v))}</h2>
      <p class="quiet">${e(fill(t.appAddressHelp, v))}</p>
      <input type="url" id="app-url" required placeholder="https://…" autocomplete="url">
      <p class="error" id="app-error" hidden></p>
      <div class="buttons"><button value="ok" class="button primary">${e(t.save)}</button><button value="cancel" class="link" formnovalidate>${e(t.cancel)}</button></div>
    </form>
  </dialog>
  ${foot}
</body>
</html>
`;
}

/** Small marks on a tile: how many tools, settings, several connections. */
function marks(c: Ctx, p: CataloguePackage, lang: Lang) {
  const m = c.o.manifests?.[p.id];
  const t = T[lang];
  const out: string[] = [];
  if (m?.tools?.length) out.push(plural(m.tools.length, t.tools));
  const kinds = Object.entries(currentOf(p).contents).filter(([, l]) => l.length);
  for (const [kind] of kinds) {
    const name = c.o.kinds?.[kind]?.[lang] ?? KIND_NAMES[kind]?.[lang];
    if (name) out.push(name);
  }
  return out;
}

function tile(c: Ctx, p: CataloguePackage, lang: Lang, start = false) {
  const v = currentOf(p);
  const search = [
    p.id,
    p.name,
    p.description,
    p.de?.name ?? "",
    p.de?.description ?? "",
    p.author.name,
    ...(c.o.manifests?.[p.id]?.tools ?? []).flatMap((x) => [x.title ?? "", x.de?.title ?? ""]),
  ]
    .join(" ")
    .toLowerCase();
  const under = marks(c, p, lang);
  return `      <a class="tile" href="package/${e(p.id)}/index.html" data-id="${e(p.id)}"${start ? ' data-start="1"' : ""} data-kind="${v.code ? "code" : "templates"}" data-net="${levelOf(v) === "network" ? "network" : "local"}" data-categories="${e((p.categories ?? []).join(" "))}" data-author="${e(p.author.github || p.author.name)}" data-search="${e(search)}" data-versions="${e(versionData(p))}" title="${e(descOf(p, lang))}">
        ${icon(p)}
        <span class="name">${e(nameOf(p, lang))}</span>
        <span class="text">${e(firstSentence(descOf(p, lang)))}</span>${under.length ? `\n        <span class="under">${e(under.join(" · "))}</span>` : ""}
        <span class="fit" hidden></span>
      </a>`;
}

function overview(c: Ctx, lang: Lang) {
  const { k, o } = c;
  const t = T[lang];
  const v = { app: o.app };
  const start = (k.recommended ?? [])
    .map((id) => k.packages.find((p) => p.id === id))
    .filter((p): p is CataloguePackage => !!p);
  const count = (key: string) => k.packages.filter((p) => p.categories?.includes(key)).length;
  const cats = (
    o.categories?.length
      ? o.categories
      : [...new Set(k.packages.flatMap((p) => p.categories ?? []))].map((key) => ({
          key,
          en: key,
          de: key,
        }))
  ).filter((x) => count(x.key) > 0);
  const authors = [
    ...new Map(k.packages.map((p) => [p.author.github || p.author.name, p.author.name])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const kinds = { code: 0, templates: 0 };
  for (const p of k.packages) kinds[currentOf(p).code ? "code" : "templates"]++;
  const kindOptions = (
    [
      ["code", t.kindCode],
      ["templates", t.kindTemplates],
    ] as const
  )
    .filter(([key]) => kinds[key] > 0)
    .map(([key, name]) => `<option value="${key}">${e(name)} (${kinds[key]})</option>`)
    .join("");
  const body = `    <h1>${e(fill(t.packagesFor, v))}</h1>
    <p class="quiet lead">${fill(t.intro, { app: e(o.app) })}</p>
    <div class="tools">
      <input type="search" id="search" placeholder="${e(t.search)}" aria-label="${e(t.searchLabel)}">
      <select id="category" aria-label="${e(t.category)}"><option value="">${e(t.allCategories)}</option>${cats.map((x) => `<option value="${e(x.key)}">${e(x[lang])} (${count(x.key)})</option>`).join("")}</select>
      <select id="author" aria-label="${e(t.author)}"><option value="">${e(t.allAuthors)}</option>${authors.map(([key, name]) => `<option value="${e(key)}">${e(name)}</option>`).join("")}</select>
      <select id="kind" aria-label="${e(t.kind)}"><option value="">${e(t.allKinds)}</option>${kindOptions}</select>
      <span class="view" role="group" aria-label="${e(t.view)}" hidden><button type="button" class="switch" data-view="tiles" aria-pressed="true">${e(t.tiles)}</button><button type="button" class="switch" data-view="list" aria-pressed="false">${e(t.list)}</button></span>
    </div>
    <div class="appversion">
      <label for="app-version">${e(fill(t.yourVersion, v))}</label>
      <input id="app-version" inputmode="decimal" autocomplete="off" placeholder="${e(t.versionPlaceholder)}" aria-describedby="app-version-help">
      <label class="check"><input type="checkbox" id="only-fitting" disabled> ${e(fill(t.onlyFitting, v))}</label>
      <label class="check"><input type="checkbox" id="only-local"> ${e(t.onlyLocal)}</label>
      <span id="app-version-help" class="quiet small">${e(fill(t.versionHelp, v))}</span>
    </div>
    <section id="start" class="group"${start.length ? "" : " hidden"}>
      <h2>${e(t.start)}</h2>
      <p class="quiet small">${e(t.startText)}</p>
      <div class="tiles">
${start.map((p) => tile(c, p, lang)).join("\n")}
      </div>
    </section>
    <section class="group">
      <h2 id="all-title" data-all="${e(t.all)}" data-more="${e(t.more)}">${e(start.length ? t.more : t.all)}</h2>
      <p id="all-text" class="quiet small">${e(t.moreText)}</p>
      <div class="tiles" id="all">
${k.packages.map((p) => tile(c, p, lang, start.includes(p))).join("\n")}
      </div>
    </section>
    <p id="none" class="quiet" hidden>${e(t.nothing)}</p>
    <p class="quiet small">${k.created ? `${e(t.state)}: ${e(date(k.created, lang))} · ` : ""}${e(plural(k.packages.length, t.count))}</p>`;
  return frame(c, lang, 0, o.title, body, "index.html");
}

function section(title: string, inner: string, short = "", cls = "", open = true) {
  return `<details class="part${cls ? ` ${cls}` : ""}"${open ? " open" : ""}><summary><h2>${e(title)}</h2>${short ? ` <span class="quiet short">${e(short)}</span>` : ""}</summary><div class="inner">${inner}</div></details>`;
}

function mini(p: CataloguePackage, lang: Lang, base: string) {
  return `<a class="mini" href="${base}package/${e(p.id)}/index.html">${icon(p, "small")}<span><strong>${e(nameOf(p, lang))}</strong><br><span class="quiet clamp">${e(descOf(p, lang))}</span></span></a>`;
}

/** "What comes with it": tools grouped by their first part, settings, contents and samples. */
function brings(c: Ctx, p: CataloguePackage, v: CatalogueVersion, lang: Lang) {
  const t = T[lang];
  const vv = { app: c.o.app };
  const m = c.o.manifests?.[p.id];
  const parts: string[] = [];
  const short: string[] = [];
  const tools = m?.tools ?? [];
  if (tools.length) {
    short.push(plural(tools.length, t.tools));
    const groups = new Map<string, typeof tools>();
    for (const x of tools) {
      const g = x.name.includes(".") ? x.name.slice(0, x.name.indexOf(".")) : "";
      groups.set(g, [...(groups.get(g) ?? []), x]);
    }
    parts.push(
      `<h3>${e(tools.length === 1 ? t.tools[0] : t.tools[1]).replace(/^./, (s) => s.toUpperCase())}</h3><p class="quiet small">${e(fill(t.toolsText, vv))}</p><ul class="toolist">${tools
        .map((x) => {
          const title = (lang === "de" ? x.de?.title : undefined) ?? x.title ?? x.name;
          const desc = (lang === "de" ? x.de?.description : undefined) ?? x.description ?? "";
          const write = x.kind && x.kind !== "read";
          return `<li><span class="toolhead"><strong>${e(title)}</strong> <code>${e(`${p.id}.${x.name}`)}</code> <span class="kind${write ? " write" : ""}">${e(write ? t.write : t.read)}</span>${x.assistant ? ` <span class="kind locked">${e(t.locked)}</span>` : ""}</span>${desc ? `<span class="quiet small"${lang === "de" && !x.de?.description ? ' lang="en"' : ""}>${e(desc)}</span>` : ""}</li>`;
        })
        .join("")}</ul>`,
    );
  }
  const settings = m?.settings ?? [];
  if (settings.length) {
    short.push(plural(settings.length, t.settings));
    parts.push(
      `<h3>${e(t.settings[1]).replace(/^./, (s) => s.toUpperCase())}</h3><ul class="settings">${settings
        .map((s) => {
          const name = (lang === "de" ? s.de?.name : undefined) ?? s.name ?? s.key;
          const help = (lang === "de" ? s.de?.help : undefined) ?? s.help ?? "";
          return `<li><strong>${e(name)}</strong>${s.required ? ` <span class="required">${e(t.required)}</span>` : ""}${s.type === "secret" ? ` <span class="quiet small">– ${e(t.secret)}</span>` : ""}${help ? `<br><span class="quiet small">${e(help)}</span>` : ""}</li>`;
        })
        .join("")}</ul>${m?.instances === "many" ? `<p class="small">${e(t.instances)}</p>` : ""}`,
    );
  }
  const kinds = Object.entries(v.contents).filter(([, list]) => list.length);
  for (const [kind, list] of kinds) {
    const own = c.o.kindSection?.(kind, v, p, lang);
    const name = c.o.kinds?.[kind]?.[lang] ?? KIND_NAMES[kind]?.[lang] ?? kind;
    short.push(name);
    parts.push(
      own ||
        `<h3>${e(name)}</h3><ul>${grouped(list, lang)
          .map(
            ([n, count]) =>
              `<li>${e(n)}${count > 1 ? ` <span class="quiet small">(${e(fill(t.times, { n: String(count) }))})</span>` : ""}</li>`,
          )
          .join("")}</ul>`,
    );
  }
  if (v.samples) {
    short.push(plural(v.samples, t.samples));
    parts.push(`<p>${e(plural(v.samples, t.samples))}</p>`);
  }
  if (!parts.length) parts.push(`<p>${e(t.nothingInside)}</p>`);
  return { html: parts.join("\n"), short: short.join(" · ") };
}

/**
 * The names of a content list in this language, each once in the order they first come, with how often it comes:
 * a package that is recognised by 39 manufacturer prefixes of the same network card shows that card once.
 */
function grouped(list: Named[], lang: Lang): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const n of list) {
    const name = (lang === "de" ? n.de : undefined) || n.name || n.key;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts];
}

function may(c: Ctx, p: CataloguePackage, v: CatalogueVersion, lang: Lang) {
  const t = T[lang];
  const vv = { app: c.o.app };
  const level = levelOf(v);
  const m = c.o.manifests?.[p.id];
  const parts = [`<p>${e(fill(t.level[level], vv))}</p>`];
  const addresses = (m?.addresses ?? [])
    .map((key) => m?.settings?.find((s) => s.key === key))
    .filter((s): s is NonNullable<typeof s> => !!s);
  if (level === "network" && addresses.length)
    parts.push(
      `<p>${e(t.reaches)}</p><ul>${addresses.map((s) => `<li>${e((lang === "de" ? s.de?.name : undefined) ?? s.name ?? s.key)}</li>`).join("")}</ul>`,
    );
  if (v.code) parts.push(`<p class="quiet small">${e(fill(t.sandbox, vv))}</p>`);
  return { html: parts.join(""), short: t.levelShort[level] };
}

function packagePage(c: Ctx, p: CataloguePackage, lang: Lang) {
  const { k, o } = c;
  const t = T[lang];
  const vv = { app: o.app };
  const cur = currentOf(p);
  const shown = versionTexts(cur, lang);
  // From the package page to the root of this language, and to the root of the website.
  const base = "../../";
  const top = `${base}${lang === "en" ? "../" : ""}`;
  const archiveHref = (v: CatalogueVersion) =>
    /^[a-z]+:/i.test(v.archive) ? v.archive : `${top}${v.archive}`;
  const github = githubOf(p);
  const source = safeHref(cur.source) && /^https?:/.test(cur.source) ? cur.source : "";
  const categories = (p.categories ?? [])
    .map((key) => {
      const cat = o.categories?.find((x) => x.key === key);
      return `<a class="chip" href="${base}index.html?category=${encodeURIComponent(key)}">${e(cat?.[lang] ?? key)}</a>`;
    })
    .join("");
  const deps = Object.entries(cur.dependencies);
  const b = brings(c, p, cur, lang);
  const w = may(c, p, cur, lang);
  const facts = `<dl class="facts">
      <dt>${e(t.version)}</dt><dd>${e(cur.published ? fill(t.versionOf, { version: cur.version, date: date(cur.published, lang) }) : cur.version)}</dd>
      ${p.publisher ? `<dt>${e(t.publisher)}</dt><dd>${e(p.publisher)}</dd>` : ""}
      <dt>${e(t.licence)}</dt><dd>${e(p.licence)}</dd>
      <dt>${e(fill(t.needsApp, vv))}</dt><dd>${e(cur.app)}</dd>
      <dt>${e(t.dependencies)}</dt><dd>${
        deps.length
          ? deps
              .map(([id, r]) =>
                k.packages.some((x) => x.id === id)
                  ? `<a href="../${e(id)}/index.html">${e(id)}</a> ${e(r)}`
                  : `${e(id)} ${e(r)}`,
              )
              .join(", ")
          : e(t.none)
      }</dd>
      ${source ? `<dt>${e(t.source)}</dt><dd><a href="${e(source)}">${e(t.sourceLink)}</a></dd>` : ""}
      <dt>${e(t.checksum)}</dt><dd><code class="small">${e(cur.sha256)}</code></dd>
    </dl>
    <h3>${e(t.versions)}</h3>
    <div class="table"><table><thead><tr><th>${e(t.version)}</th><th>${e(t.date)}</th><th>${e(o.app)}</th><th>${e(t.download)}</th><th><span class="sr">${e(t.installShort)}</span></th></tr></thead>
    <tbody>${p.versions
      .map(
        (v) =>
          `<tr><td>${e(v.version)}</td><td>${e(v.published ? date(v.published, lang) : "")}</td><td>${e(v.app)}</td><td><a href="${e(archiveHref(v))}">${e(t.archive)}</a></td><td><button type="button" class="link" data-install="${e(`${p.id}@${v.version}`)}">${e(t.installShort)}</button></td></tr>`,
      )
      .join("")}</tbody></table></div>${
      o.registryUrl && o.registryUrl.startsWith("https://github.com/")
        ? `\n    <p><a href="${e(`${trimSlashes(o.registryUrl)}/issues/new?title=${encodeURIComponent(`[${p.name}] `)}`)}">${e(t.report)}</a> <span class="quiet small">${e(t.reportNote)}</span></p>`
        : ""
    }`;
  const parts = [
    section(t.brings, b.html, b.short),
    section(t.may, w.html, w.short),
    ...(shown.readme
      ? [section(t.readme, markdown(shown.readme, 1, true), t.readmeShort, "text")]
      : []),
    ...(shown.changelog
      ? [
          section(
            t.changelog,
            markdown(shown.changelog, 1, true),
            `${t.version} ${cur.version}`,
            "text",
            false,
          ),
        ]
      : []),
    section(t.advanced, facts, t.advancedShort, "small", false),
  ];
  // Goes with it: what it needs, packages of the same category, more by the same author.
  const needs = deps
    .map(([id]) => k.packages.find((x) => x.id === id))
    .filter((x): x is CataloguePackage => !!x);
  const similar = k.packages
    .filter(
      (x) =>
        x.id !== p.id &&
        !needs.includes(x) &&
        (x.categories ?? []).some((key) => p.categories?.includes(key)),
    )
    .slice(0, 6);
  const byAuthor = k.packages
    .filter(
      (x) =>
        x.id !== p.id &&
        !needs.includes(x) &&
        !similar.includes(x) &&
        (x.author.github || x.author.name) === (p.author.github || p.author.name),
    )
    .slice(0, 6);
  const goes = (
    [
      [t.needsPkgs, needs],
      [t.similar, similar],
      [fill(t.moreBy, { author: p.author.name }), byAuthor],
    ] as const
  )
    .filter(([, list]) => list.length)
    .map(
      ([title, list]) =>
        `<h3>${e(title)}</h3><div class="minis">${list.map((x) => mini(x, lang, base)).join("")}</div>`,
    )
    .join("");
  const body = `    <p class="back"><a href="${base}index.html">${e(t.back)}</a></p>
    <div class="pkghead" data-package="${e(p.id)}" data-versions="${e(versionData(p))}">
      ${icon(p, "large")}
      <div class="title">
        <h1>${e(nameOf(p, lang))}</h1>
        <button type="button" class="button primary install" data-install="${e(`${p.id}@${cur.version}`)}">${e(fill(t.install, vv))}</button>
        <p class="lead">${e(descOf(p, lang))}</p>
        <p class="quiet small meta">${e(t.version)} ${e(cur.version)} · ${e(t.by)} ${github ? `<a href="${e(github)}">${e(p.author.name)}</a>` : e(p.author.name)}</p>
        <p class="chips">${categories}</p>
      </div>
    </div>
    <div id="app-fit" class="app-fit"></div>
    ${parts.join("\n    ")}${goes ? `\n    <section class="goes"><h2>${e(t.goesWith)}</h2>${goes}</section>` : ""}`;
  return frame(
    c,
    lang,
    2,
    `${nameOf(p, lang)} – ${o.app} – ${t.catalogue}`,
    body,
    `package/${p.id}/index.html`,
    { description: descOf(p, lang) },
  );
}

function bundlePage(c: Ctx, lang: Lang) {
  const { k, o } = c;
  const t = T[lang];
  const v = { app: o.app };
  const body = `    <h1>${e(fill(t.bundleTitle, v))}</h1>
    <p class="quiet lead">${e(fill(t.bundleIntro, v))}</p>
    <noscript><p class="error">${e(t.bundleNoScript)}</p></noscript>
    <form class="stack" data-bundle data-catalogue="${lang === "en" ? "../" : ""}catalogue.json">
      <ul class="choices">${k.packages
        .map(
          (p) =>
            `<li><label><input type="checkbox" name="id" value="${e(p.id)}"> ${icon(p, "small")} <strong>${e(nameOf(p, lang))}</strong> <span class="quiet">${e(p.current)}</span></label></li>`,
        )
        .join("\n")}</ul>
      <p><button class="button primary" disabled>${e(t.bundleButton)}</button></p>
      <p class="quiet" data-status aria-live="polite"></p>
    </form>`;
  return frame(c, lang, 0, `${fill(t.bundleTitle, v)} – ${o.app}`, body, "bundle.html", {
    scripts: ["bundle.js"],
  });
}
