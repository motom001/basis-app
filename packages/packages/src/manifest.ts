/**
 * The package manifest (`manifest.yaml`) and its reader. English field names; Ablago's German manifest is read
 * too (its `code` section stays raw for the app, since Ablago's rights are its own).
 * From Ablago (motom001/dms), paths server/src/pakete/verwaltung/format.ts and lesen*.ts, and the registry's
 * schema/manifest.schema.json. Schema: `schema/manifest.schema.json`.
 */
import { parse as parseYaml } from "yaml";
import { readExtension, readGoesWith, readReplaces, type Extension } from "./catalogue.js";
import { PACKAGE_ID, RANGE, VERSION, isPublisher, mainPackage } from "./ids.js";
import { readInstances, readSettings, type SettingField } from "./runner/settings.js";

/** Content kinds every app knows; apps add their own through the `Contents` port. */
export const BUILT_IN_KINDS = ["tours", "tips", "language", "region"] as const;

/** Licences a package may have (SPDX), with a phrase its LICENSE text must contain. */
export const LICENCES: Readonly<Record<string, string>> = {
  MIT: "MIT License",
  "Apache-2.0": "Apache License",
  "BSD-2-Clause": "Redistribution and use",
  "BSD-3-Clause": "Redistribution and use",
  "MPL-2.0": "Mozilla Public License",
  "LGPL-3.0-or-later": "GNU LESSER GENERAL PUBLIC LICENSE",
  "GPL-3.0-or-later": "GNU GENERAL PUBLIC LICENSE",
  "AGPL-3.0-or-later": "GNU AFFERO GENERAL PUBLIC LICENSE",
  "CC0-1.0": "CC0",
};

export interface Manifest {
  schema: 1;
  id: string;
  name: string;
  description: string;
  /** German name and description (every text a person sees exists in German too). */
  de?: { name: string; description: string };
  publisher?: string;
  version: string;
  author: { name: string; github: string };
  licence: string;
  categories?: string[];
  icon?: string;
  abbreviation?: string;
  /** Needed app version. */
  app: string;
  dependencies: Record<string, string>;
  extends?: Extension;
  replaces?: string[];
  /** Packages this one goes well with (`goes_with`, #311); the overview suggests them to each other. */
  goesWith?: string[];
  /** Content kind → path of its file in the package. */
  contents: Record<string, string>;
  /** The code section, read by `readCode` of the runner (raw here). */
  code?: unknown;
  /**
   * Settings of a package without code (#223): its contents are read by the app, which gets the values through
   * `PackageManager.settingValues`. A package with code keeps them under `code.settings`.
   */
  settings?: SettingField[];
  /** `many`: several instances, each with its own settings (ADR 0004). Packages with code say it in `code`. */
  instances?: "many";
  /** Read from Ablago's German manifest. */
  german?: true;
}

export interface ManifestProblem {
  key: string;
  values: Record<string, string>;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : "");

const ABLAGO_KINDS: Record<string, string> = {
  mappentypen: "folderTypes",
  sichten: "views",
  beispiele: "samples",
  wortlisten: "wordLists",
  automatisierungen: "automations",
  rundgaenge: "tours",
  tipps: "tips",
  sprache: "language",
  region: "region",
};

/** Parses YAML text of a manifest; a YAML error is a problem, not a throw. */
export function parseManifestText(yamlText: string): {
  value: unknown;
  problem: ManifestProblem | null;
} {
  try {
    return { value: parseYaml(yamlText, { maxAliasCount: 50 }), problem: null };
  } catch (e) {
    return {
      value: null,
      problem: {
        key: "manifest.yaml",
        values: { reason: (e as Error).message.split("\n")[0] ?? "" },
      },
    };
  }
}

/**
 * Reads a manifest object. `kinds`: content kinds the app knows (built-in ones are always known). Returns the
 * manifest only when there is no problem.
 */
export function readManifest(
  m: unknown,
  kinds: readonly string[] = [],
): { manifest: Manifest | null; problems: ManifestProblem[] } {
  const problems: ManifestProblem[] = [];
  const p = (key: string, values: Record<string, string> = {}) => problems.push({ key, values });
  if (!isObj(m)) return { manifest: null, problems: [{ key: "manifest.notObject", values: {} }] };
  const german = "beschreibung" in m || "lizenz" in m || "dms" in m;
  const g = (en: string, de: string) => (german ? m[de] : m[en]);
  if (m.schema !== 1) p("manifest.schema");
  const id = text(m.id);
  if (!PACKAGE_ID.test(id)) p("manifest.id");
  const name = text(m.name).trim();
  if (!name || name.length > 60) p("manifest.name");
  const description = text(g("description", "beschreibung")).trim();
  if (!description || description.length > 300) p("manifest.description");
  const version = text(m.version);
  if (!VERSION.test(version)) p("manifest.version");
  const publisher = g("publisher", "herausgeber");
  if (publisher !== undefined && !isPublisher(publisher)) p("manifest.publisher");
  const author = isObj(g("author", "autor")) ? (g("author", "autor") as Obj) : null;
  if (!author || !text(author.name) || !text(author.github)) p("manifest.author");
  const licence = text(g("licence", "lizenz"));
  if (!(licence in LICENCES)) p("manifest.licence", { licences: Object.keys(LICENCES).join(", ") });
  const app = text(g("app", "dms")) || ">=0.0.0";
  if (!RANGE.test(app)) p("manifest.app");
  const depsRaw = g("dependencies", "abhaengigkeiten") ?? {};
  const dependencies: Record<string, string> = {};
  if (!isObj(depsRaw)) p("manifest.dependencies");
  else
    for (const [k, r] of Object.entries(depsRaw)) {
      if (!PACKAGE_ID.test(k) || typeof r !== "string" || !RANGE.test(r) || k === id)
        p("manifest.dependency", { id: k });
      else dependencies[k] = r;
    }
  const extRaw = g("extends", "ergaenzt");
  const ext = extRaw === undefined ? undefined : readExtension(extRaw, dependencies);
  if (extRaw !== undefined && !ext) p("manifest.extends");
  const main = mainPackage(id);
  if (main && ext?.package !== main) p("manifest.addonExtends", { main });
  const replRaw = g("replaces", "ersetzt");
  const replaces = readReplaces(replRaw, id);
  if (replRaw !== undefined && !replaces.length) p("manifest.replaces");
  const goesRaw = german ? undefined : m.goes_with;
  const goesWith = readGoesWith(goesRaw, id);
  if (goesRaw !== undefined && !goesWith.length) p("manifest.goesWith");
  const cats = g("categories", "kategorien");
  if (
    cats !== undefined &&
    (!Array.isArray(cats) ||
      cats.length > 2 ||
      cats.some((c) => typeof c !== "string" || !/^[a-z0-9_.-]{1,40}$/.test(c)))
  )
    p("manifest.categories");
  const icon = g("icon", "symbol");
  if (icon !== undefined && (typeof icon !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(icon)))
    p("manifest.icon");
  const abbr = g("abbreviation", "kuerzel");
  if (
    abbr !== undefined &&
    (icon === undefined || typeof abbr !== "string" || !/^[A-Z]{2,3}$/.test(abbr))
  )
    p("manifest.abbreviation");
  const de = m.de;
  if (!german && (!isObj(de) || !text(de.name).trim() || !text(de.description).trim()))
    p("manifest.german");
  const contentsRaw = g("contents", "inhalt") ?? {};
  const contents: Record<string, string> = {};
  const known = new Set<string>([...BUILT_IN_KINDS, ...kinds]);
  if (!isObj(contentsRaw)) p("manifest.contents");
  else
    for (const [k, v] of Object.entries(contentsRaw)) {
      const kind = german ? (ABLAGO_KINDS[k] ?? k) : k;
      if (!german && !known.has(kind)) p("manifest.unknownKind", { kind: k });
      if (
        typeof v !== "string" ||
        v.startsWith("/") ||
        v.split("/").includes("..") ||
        !/\.(ya?ml|json)$/.test(v)
      )
        p("manifest.contentPath", { kind: k });
      else contents[kind] = v;
    }
  let settings: SettingField[] | null = null;
  if (m.settings !== undefined) {
    if (m.code !== undefined) p("manifest.settingsWithCode");
    else {
      settings = readSettings(m.settings, problems);
      // Only code can say what there is to choose (#805).
      for (const f of settings)
        if (f.lookup) problems.push({ key: "settings.lookup", values: { setting: f.key } });
    }
  }
  let many = false;
  if (m.instances !== undefined) {
    if (m.code !== undefined) p("manifest.instancesWithCode");
    else {
      // Instances of users (#396) are for packages with code: the runner calls each one with its user's address.
      const kind = readInstances(m.instances, !!settings?.length, "instances", problems);
      if (kind === "user") p("instances.kind", { where: "instances" });
      many = kind === "many";
    }
  }
  if (problems.length) return { manifest: null, problems };
  return {
    manifest: {
      schema: 1,
      id,
      name,
      description,
      ...(isObj(de)
        ? { de: { name: text(de.name).trim(), description: text(de.description).trim() } }
        : {}),
      ...(typeof publisher === "string" ? { publisher } : {}),
      version,
      author: { name: text(author!.name), github: text(author!.github) },
      licence,
      ...(Array.isArray(cats) ? { categories: cats as string[] } : {}),
      ...(typeof icon === "string" ? { icon } : {}),
      ...(typeof abbr === "string" ? { abbreviation: abbr } : {}),
      app,
      dependencies,
      ...(ext ? { extends: ext } : {}),
      ...(replaces.length ? { replaces } : {}),
      ...(goesWith.length ? { goesWith } : {}),
      contents,
      ...(m.code !== undefined ? { code: m.code } : {}),
      ...(settings?.length ? { settings } : {}),
      ...(many ? { instances: "many" as const } : {}),
      ...(german ? { german: true as const } : {}),
    },
    problems,
  };
}
