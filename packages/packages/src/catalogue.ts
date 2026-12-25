/**
 * The catalogue format (`catalogue.json`) and its reader. The reader also takes Ablago's German format
 * (`katalog.json`), so that Ablago's registry keeps working until it switches to the English one.
 * From Ablago (motom001/dms), paths shared/src/pakete/katalog.ts and versionen.ts (`liesKatalog`).
 * Schema: `schema/catalogue.schema.json`.
 */
import { compareVersions } from "./versions.js";
import {
  readAccess,
  readBadges,
  readCountries,
  readHelp,
  readService,
  type CatalogueAccess,
  type CatalogueBadges,
  type CatalogueHelp,
  type CatalogueService,
} from "./catalogue-details.js";
import { PACKAGE_ID, VERSION, isPublisher } from "./ids.js";

/** A thing a package brings, with its key and display name. */
export interface Named {
  key: string;
  name: string;
  /** German name, where the content gives one (`de: { name }`, or `title.de`). */
  de?: string;
  /** How a document of this folder type is recognised, in words and phrases. */
  recognizedBy?: string;
}

/** The package extends another one (`extends` in the manifest), e.g. an extra language of the OCR. */
export interface Extension {
  package: string;
  group?: string;
}

/** A language pack: language, machine-translated or reviewed. */
export interface CatalogueLanguage {
  code: string;
  machine: boolean;
  reviewedBy?: string;
  /** App version the texts belong to. */
  app?: string;
}

/** What a package may do, from its code: nothing but templates, only here, or on the network. */
export type Level = "templates" | "local" | "network";

export interface CatalogueVersion {
  version: string;
  /** Needed app version, e.g. `>=0.63.0`. */
  app: string;
  dependencies: Record<string, string>;
  /** Contents per content kind (kinds come from the app and the built-in kinds). */
  contents: Record<string, Named[]>;
  /** Number of sample items. */
  samples: number;
  code: boolean;
  level?: Level;
  /** Address of the archive: absolute, or relative to the catalogue. */
  archive: string;
  sha256: string;
  size: number;
  published: string;
  source: string;
  readme: string;
  changelog: string;
  /** German README and CHANGELOG (README.de.md, CHANGELOG.de.md); empty when the package has none. */
  de?: { readme: string; changelog: string };
  extends?: Extension;
  language?: CatalogueLanguage;
  /** What its code reaches; only for versions with code, missing in older catalogues. */
  access?: CatalogueAccess;
  /** Where it helps, for an offer at that place. */
  help?: CatalogueHelp;
  /** The service on the internet it talks to. */
  service?: CatalogueService;
}

export interface CataloguePackage {
  id: string;
  name: string;
  description: string;
  /** German name and description. */
  de?: { name: string; description: string };
  author: { name: string; github: string };
  licence: string;
  current: string;
  /** Newest first. */
  versions: CatalogueVersion[];
  /** Lucide icon name. */
  icon?: string;
  /** Up to three capitals on the icon, e.g. a language code. */
  abbreviation?: string;
  categories?: string[];
  /** Publisher as a reversed domain; missing in older catalogues. */
  publisher?: string;
  /** Earlier ids of this package. */
  replaces?: string[];
  /**
   * Packages this one goes well with (#311): the overview suggests them to whoever runs this one, and this one to
   * whoever runs them. Ids only; they may live in another catalogue.
   */
  goesWith?: string[];
  /** Countries it is made for (ISO 3166-1); missing: it fits everywhere. */
  countries?: string[];
  badges?: CatalogueBadges;
}

export interface Catalogue {
  format: 1;
  /** When it was built (ISO). Signed catalogues older than the newest seen are refused. */
  created: string;
  source: string;
  packages: CataloguePackage[];
  /** "For the start": package ids in this order. */
  recommended?: string[];
  /** Versions without an update path from the previous one (`<id>-v<version>`); never offered as an update. */
  noUpdate?: string[];
}

export const REPLACES_MAX = 5;
export const EXTENSION_GROUP_MAX = 40;
export const RECOMMENDED_MAX = 20;
export const GOES_WITH_MAX = 10;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : "");
/** First field that is there: English name, then Ablago's German one. */
const pick = (o: Obj, en: string, de: string): unknown => (o[en] !== undefined ? o[en] : o[de]);

function readNamed(v: unknown): Named[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).map((x) => {
    const de = text(x.de).trim();
    const recognizedBy = text(pick(x, "recognizedBy", "erkennbarAn")).trim();
    return {
      key: text(pick(x, "key", "schluessel")),
      name: text(x.name),
      ...(de ? { de } : {}),
      ...(recognizedBy ? { recognizedBy } : {}),
    };
  });
}

/** `extends` of a version; invalid values do not count (the package stays installable). */
export function readExtension(
  v: unknown,
  dependencies: Record<string, unknown>,
): Extension | undefined {
  const o = typeof v === "string" ? { package: v } : isObj(v) ? v : null;
  if (!o) return undefined;
  const pkg = text(pick(o, "package", "paket"));
  if (!PACKAGE_ID.test(pkg) || !(pkg in dependencies)) return undefined;
  const group = pick(o, "group", "gruppe");
  if (group === undefined) return { package: pkg };
  if (typeof group !== "string" || !group.trim() || group.length > EXTENSION_GROUP_MAX)
    return undefined;
  return { package: pkg, group: group.trim() };
}

function readLanguage(v: unknown): CatalogueLanguage | undefined {
  if (!isObj(v)) return undefined;
  const code = text(pick(v, "code", "kennung"));
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(code)) return undefined;
  const by = text(v.reviewed_by ?? v.reviewedBy ?? v.geprueft_von ?? v.geprueftVon).trim();
  const app = text(pick(v, "app", "ablago"));
  return {
    code,
    machine: pick(v, "machine", "maschinell") === true,
    ...(by && by.length <= 200 && !/[<>]/.test(by) ? { reviewedBy: by } : {}),
    ...(VERSION.test(app) ? { app } : {}),
  };
}

/** Ablago's content summary: folder types, views, samples. */
function readContents(v: unknown): { contents: Record<string, Named[]>; samples: number } {
  if (!isObj(v)) return { contents: {}, samples: 0 };
  const contents: Record<string, Named[]> = {};
  let samples = 0;
  for (const [k, x] of Object.entries(v)) {
    if (k === "samples" || k === "beispiele") samples = Number(x) || 0;
    else if (k === "mappentypen") contents.folderTypes = readNamed(x);
    else if (k === "sichten") contents.views = readNamed(x);
    else if (Array.isArray(x)) contents[k] = readNamed(x);
  }
  return { contents, samples };
}

function readVersion(v: Obj): CatalogueVersion | null {
  const version = text(v.version);
  const sha256 = text(v.sha256);
  const archive = text(pick(v, "archive", "archiv"));
  if (!VERSION.test(version) || !/^[0-9a-f]{64}$/.test(sha256) || !archive) return null;
  const deps = pick(v, "dependencies", "abhaengigkeiten");
  const dependencies: Record<string, string> = {};
  if (isObj(deps))
    for (const [k, r] of Object.entries(deps)) if (typeof r === "string") dependencies[k] = r;
  const { contents, samples } = readContents(pick(v, "contents", "inhalt"));
  const level = pick(v, "level", "stufe");
  const levels: Record<string, Level> = {
    templates: "templates",
    vorlagen: "templates",
    local: "local",
    lokal: "local",
    network: "network",
    netz: "network",
  };
  const ext = readExtension(pick(v, "extends", "ergaenzt"), dependencies);
  const language = readLanguage(pick(v, "language", "sprache"));
  const access = v.code === true ? readAccess(pick(v, "access", "darf")) : undefined;
  const help = readHelp(pick(v, "help", "bedarf"));
  const service = readService(pick(v, "service", "dienst"));
  const lv = typeof level === "string" ? levels[level] : undefined;
  return {
    version,
    app: text(pick(v, "app", "dms")) || ">=0.0.0",
    dependencies,
    contents,
    samples: Number(v.samples) || samples,
    code: v.code === true,
    ...(lv ? { level: lv } : {}),
    archive,
    sha256,
    size: Number(pick(v, "size", "groesse")) || 0,
    published: text(pick(v, "published", "veroeffentlicht")),
    source: text(pick(v, "source", "quelle")),
    readme: text(v.readme),
    changelog: text(v.changelog),
    ...readGermanTexts(v.de),
    ...(ext ? { extends: ext } : {}),
    ...(language ? { language } : {}),
    ...(access ? { access } : {}),
    ...(help ? { help } : {}),
    ...(service ? { service } : {}),
  };
}

/** Earlier ids of a package: valid ids other than its own, at most REPLACES_MAX; anything else counts as none. */
export function readReplaces(v: unknown, id: string): string[] {
  if (v === undefined || v === null) return [];
  const list = typeof v === "string" ? [v] : Array.isArray(v) ? v : null;
  if (
    !list ||
    list.length > REPLACES_MAX ||
    list.some((x) => typeof x !== "string" || !PACKAGE_ID.test(x) || x === id)
  )
    return [];
  return [...new Set(list as string[])];
}

/** Packages a package goes well with: valid ids other than its own, at most GOES_WITH_MAX; anything else counts as none. */
export function readGoesWith(v: unknown, id: string): string[] {
  if (v === undefined || v === null) return [];
  const list = typeof v === "string" ? [v] : Array.isArray(v) ? v : null;
  if (
    !list ||
    list.length > GOES_WITH_MAX ||
    list.some((x) => typeof x !== "string" || !PACKAGE_ID.test(x) || x === id)
  )
    return [];
  return [...new Set(list as string[])];
}

function readGermanTexts(v: unknown): Pick<CatalogueVersion, "de"> {
  if (!isObj(v)) return {};
  const readme = typeof v.readme === "string" ? v.readme : "";
  const changelog = typeof v.changelog === "string" ? v.changelog : "";
  return readme || changelog ? { de: { readme, changelog } } : {};
}

/** README and CHANGELOG in the language of the page: German when there, else the English ones. */
export function versionTexts(
  v: Pick<CatalogueVersion, "readme" | "changelog" | "de">,
  language: string,
): { readme: string; changelog: string } {
  const de = language.startsWith("de") ? v.de : undefined;
  return { readme: de?.readme || v.readme, changelog: de?.changelog || v.changelog };
}

function readGerman(v: unknown): Pick<CataloguePackage, "de"> {
  if (!isObj(v) || typeof v.name !== "string" || typeof v.description !== "string") return {};
  return { de: { name: v.name, description: v.description } };
}

function readDisplay(p: Obj): Pick<CataloguePackage, "icon" | "abbreviation" | "categories"> {
  const r: Pick<CataloguePackage, "icon" | "abbreviation" | "categories"> = {};
  const icon = pick(p, "icon", "symbol");
  const abbr = pick(p, "abbreviation", "kuerzel");
  const cats = pick(p, "categories", "kategorien");
  if (typeof icon === "string" && /^[a-z0-9-]{1,60}$/.test(icon)) r.icon = icon;
  if (typeof abbr === "string" && /^[A-Za-z]{1,3}$/.test(abbr)) r.abbreviation = abbr.toUpperCase();
  const k = Array.isArray(cats)
    ? cats
        .filter((x): x is string => typeof x === "string" && /^[a-z0-9_.-]{1,40}$/.test(x))
        .slice(0, 5)
    : [];
  if (k.length) r.categories = k;
  return r;
}

/** Error of the reader; the catalogue service turns it into a translated message. */
export class CatalogueFormatError extends Error {
  constructor(
    readonly key: "catalogue.notCatalogue" | "catalogue.unknownFormat",
    readonly values: Record<string, string> = {},
  ) {
    super(key);
  }
}

/**
 * Checks and normalises a fetched catalogue (English or Ablago's German format). Entries that are not valid are
 * left out rather than failing the whole catalogue; a wrong format throws.
 */
export function readCatalogue(json: unknown): Catalogue {
  if (!isObj(json)) throw new CatalogueFormatError("catalogue.notCatalogue");
  const list = pick(json, "packages", "pakete");
  if (!Array.isArray(list)) throw new CatalogueFormatError("catalogue.notCatalogue");
  if (json.format !== 1)
    throw new CatalogueFormatError("catalogue.unknownFormat", { format: String(json.format) });
  const packages: CataloguePackage[] = [];
  for (const p of list) {
    if (!isObj(p) || !PACKAGE_ID.test(text(p.id))) continue;
    const vs = pick(p, "versions", "versionen");
    if (!Array.isArray(vs)) continue;
    const versions = vs
      .filter(isObj)
      .map(readVersion)
      .filter((v): v is CatalogueVersion => !!v)
      .sort((a, b) => compareVersions(b.version, a.version));
    const newest = versions[0];
    if (!newest) continue;
    const id = text(p.id);
    const replaces = readReplaces(pick(p, "replaces", "ersetzt"), id);
    const goesWith = readGoesWith(p.goesWith ?? p.goes_with, id);
    const countries = readCountries(pick(p, "countries", "laender"));
    const badges = readBadges(pick(p, "badges", "plaketten"));
    const publisher = pick(p, "publisher", "herausgeber");
    const author = isObj(pick(p, "author", "autor")) ? (pick(p, "author", "autor") as Obj) : {};
    const current = text(pick(p, "current", "aktuell"));
    packages.push({
      id,
      name: text(p.name) || id,
      description: text(pick(p, "description", "beschreibung")),
      ...readGerman(p.de),
      author: { name: text(author.name), github: text(author.github) },
      licence: text(pick(p, "licence", "lizenz")),
      current: versions.some((v) => v.version === current) ? current : newest.version,
      versions,
      ...readDisplay(p),
      ...(isPublisher(publisher) ? { publisher } : {}),
      ...(replaces.length ? { replaces } : {}),
      ...(goesWith.length ? { goesWith } : {}),
      ...(countries ? { countries } : {}),
      ...(badges ? { badges } : {}),
    });
  }
  const rec = pick(json, "recommended", "empfohlen");
  const recommended = Array.isArray(rec)
    ? [
        ...new Set(rec.filter((x): x is string => typeof x === "string" && PACKAGE_ID.test(x))),
      ].slice(0, RECOMMENDED_MAX)
    : [];
  const nu = pick(json, "no_update", "ohne_update") ?? json.noUpdate;
  const noUpdate = Array.isArray(nu)
    ? nu.filter((x): x is string => typeof x === "string" && /^[a-z0-9_.]+-v\d+\.\d+\.\d+$/.test(x))
    : [];
  return {
    format: 1,
    created: text(pick(json, "created", "erstellt")),
    source: text(pick(json, "source", "quelle")),
    packages: packages.sort((a, b) => a.name.localeCompare(b.name, "en")),
    ...(recommended.length ? { recommended } : {}),
    ...(noUpdate.length ? { noUpdate } : {}),
  };
}

/** Is this version pinned in `no_update` of the catalogue? Then it is never offered as an update. */
export const pinnedWithoutUpdate = (k: Catalogue, id: string, version: string): boolean =>
  !!k.noUpdate?.includes(`${id}-v${version}`);

/** Categories of all packages with their counts, for the filter. */
export function categories(k: Catalogue): Array<{ category: string; count: number }> {
  const n = new Map<string, number>();
  for (const p of k.packages) for (const c of p.categories ?? []) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);
}

/** Search and category filter of the lists "Installed" and "Available". */
export function filterPackages(
  list: readonly CataloguePackage[],
  q: { search?: string; category?: string },
): CataloguePackage[] {
  const s = q.search?.trim().toLowerCase();
  return list.filter(
    (p) =>
      (!q.category || p.categories?.includes(q.category)) &&
      (!s ||
        p.id.includes(s) ||
        p.name.toLowerCase().includes(s) ||
        p.description.toLowerCase().includes(s)),
  );
}
