/**
 * Builds the catalogue of a registry from its package folders: one deterministic archive per package version,
 * `catalogue.json` with checksums, and a check that a published version never changes.
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/katalog_bauen.py (generic part).
 */
import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
  Catalogue,
  CatalogueLanguage,
  CataloguePackage,
  CatalogueVersion,
  Named,
} from "../catalogue.js";
import { readCatalogue } from "../catalogue.js";
import { parseManifestText, type Manifest } from "../manifest.js";
import { compareVersions } from "../versions.js";
import { readCode, hasNetwork } from "../runner/code.js";
import { readZip, writeZip } from "../zip.js";
import { checkPackage, PACKAGE_MAX, type CheckOptions } from "./check.js";
import { DATA_FOLDER } from "./build-code.js";
import { folderFiles } from "./files.js";

/** README and CHANGELOG are carried into the catalogue up to this many characters. */
export const CATALOGUE_TEXT_MAX = 20_000;

export interface BuildOptions extends CheckOptions {
  /** Folder with one folder per package. */
  packagesDir: string;
  /** The catalogue published so far: its versions stay, and a published version must not change. */
  previous?: Catalogue;
  /** Where archives are served: absolute, or relative to the catalogue (e.g. `archives/`). */
  archiveBase: string;
  /** Address of the registry (repository), shown as the catalogue's source. */
  source: string;
  /** Source of one package version, e.g. a link to its folder at a tag. Default: the registry address. */
  sourceOf?: (id: string, version: string) => string;
  /** Publisher of packages whose manifest names none (reversed domain). */
  publisher?: string;
  recommended?: string[];
  noUpdate?: string[];
  /** Published archives by file name, to compare the sources of published versions with code. */
  published?: (name: string) => Uint8Array | null;
  /** Built files per package (e.g. the code module built in CI): path in the archive → bytes. */
  built?: Readonly<Record<string, ReadonlyArray<[string, Uint8Array]>>>;
  /** Names of the things a content file brings; default reads `key`/`id` and `name` of list items. */
  contentNames?: (kind: string, content: unknown) => Named[];
  created?: string;
}

/** The catalogue as written: like `Catalogue`, with `no_update` spelled as in the file. */
export type CatalogueFile = Omit<Catalogue, "noUpdate"> & { no_update?: string[] };

export interface BuildResult {
  catalogue: CatalogueFile;
  /** New archives to publish: file name → bytes (versions already published are not built again). */
  archives: Map<string, Uint8Array>;
  /** Archives of every current version, also unchanged ones, for checks and bundles. */
  all: Map<string, Uint8Array>;
  problems: string[];
}

/** The catalogue as published: stable JSON with a newline. */
export const catalogueBytes = (k: CatalogueFile): Uint8Array =>
  new Uint8Array(Buffer.from(`${JSON.stringify(k, null, 2)}\n`));

export const archiveName = (id: string, version: string) => `${id}-${version}.zip`;

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Default names of a content file: list items (or map entries) with `key`/`id` and `name`. */
export function defaultContentNames(_kind: string, content: unknown): Named[] {
  const items: Array<[string, unknown]> = Array.isArray(content)
    ? content.map((x) => ["", x])
    : isObj(content)
      ? Object.entries(
          isObj(content.items) || Array.isArray(content.items) ? (content.items as Obj) : content,
        )
      : [];
  const out: Named[] = [];
  for (const [k, x] of items) {
    const key = isObj(x) ? String(x.key ?? x.id ?? k) : k;
    const title = isObj(x) && isObj(x.title) ? x.title.en : undefined;
    const name =
      isObj(x) && typeof x.name === "string" ? x.name : typeof title === "string" ? title : key;
    const de = isObj(x)
      ? isObj(x.de)
        ? x.de.name
        : isObj(x.title)
          ? x.title.de
          : undefined
      : undefined;
    if (key)
      out.push({ key, name, ...(typeof de === "string" && de.trim() ? { de: de.trim() } : {}) });
  }
  return out.slice(0, 200);
}

function languageOf(content: unknown): CatalogueLanguage | undefined {
  if (
    !isObj(content) ||
    typeof content.code !== "string" ||
    !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(content.code)
  )
    return undefined;
  return {
    code: content.code,
    machine: content.machine === true,
    ...(typeof content.reviewedBy === "string" ? { reviewedBy: content.reviewedBy } : {}),
    ...(typeof content.app === "string" ? { app: content.app } : {}),
  };
}

/** Archive of a package folder: every file but `tests/`, plus built files; deterministic for the same input. */
export function packageArchive(
  dir: string,
  built: ReadonlyArray<[string, Uint8Array]> = [],
): Uint8Array {
  const files = folderFiles(dir)
    .filter((f) => !f.path.startsWith("tests/"))
    .map((f): [string, Uint8Array] => [f.path, f.read()]);
  const names = new Set(files.map(([n]) => n));
  for (const [n, b] of built) if (!names.has(n)) files.push([n, b]);
  return writeZip(files.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

const moduleOf = (m: Manifest): string | null => {
  const c = m.code as { module?: unknown } | undefined;
  return !m.german && c && typeof c.module === "string" ? c.module : null;
};

/** Do the files of a published archive, apart from what the build added, equal the package folder? */
function sameSources(published: Uint8Array, dir: string, module: string): boolean {
  let files: Map<string, Uint8Array>;
  try {
    files = readZip(published, { files: 10_000, unpacked: 4 * PACKAGE_MAX });
  } catch {
    return false;
  }
  const own = (n: string) => n !== module && !n.startsWith(DATA_FOLDER);
  const theirs = [...files].filter(([n]) => own(n));
  const ours = folderFiles(dir).filter((f) => !f.path.startsWith("tests/") && own(f.path));
  return (
    theirs.length === ours.length &&
    ours.every((f) => {
      const t = files.get(f.path);
      return !!t && Buffer.from(t).equals(Buffer.from(f.read()));
    })
  );
}

/** Builds the catalogue. Problems of any package stop nothing else, but the caller must not publish then. */
export function buildCatalogue(o: BuildOptions): BuildResult {
  const problems: string[] = [];
  const archives = new Map<string, Uint8Array>();
  const all = new Map<string, Uint8Array>();
  const names = o.contentNames ?? defaultContentNames;
  const packages = new Map<string, CataloguePackage>();
  for (const p of o.previous?.packages ?? [])
    packages.set(p.id, { ...p, versions: [...p.versions] });
  const folders = readdirSync(o.packagesDir)
    .filter((n) => !n.startsWith(".") && statSync(join(o.packagesDir, n)).isDirectory())
    .sort();
  const created = o.created ?? new Date().toISOString();
  for (const folder of folders) {
    const dir = join(o.packagesDir, folder);
    const r = checkPackage(dir, o);
    if (!r.manifest) {
      problems.push(...r.problems.map((x) => `${folder}: ${x}`));
      continue;
    }
    const m = r.manifest;
    const built = o.built?.[m.id] ?? [];
    const archive = packageArchive(dir, built);
    const name = archiveName(m.id, m.version);
    const hash = sha256(archive);
    const known = packages.get(m.id);
    const before = known?.versions.find((v) => v.version === m.version);
    const module = moduleOf(m);
    if (before) {
      // Code is built in CI and need not build to the same bytes again: compare the sources then.
      const published = o.published?.(name) ?? null;
      if (published && sha256(published) !== before.sha256)
        problems.push(`${folder}: the published archive ${name} differs from the catalogue`);
      const same = module
        ? !published || sameSources(published, dir, module)
        : before.sha256 === hash;
      if (!same)
        problems.push(
          `${folder}: version ${m.version} is already published with other content; raise the version`,
        );
      if (published) all.set(name, published);
      else if (!module) all.set(name, archive);
      packages.set(m.id, {
        ...packageFields(m, o.publisher),
        current: known!.current,
        versions: known!.versions,
      });
      continue;
    }
    if (module && !built.some(([p]) => p === module)) {
      problems.push(`${folder}: ${module} is not built; run basis-registry build first`);
      continue;
    }
    all.set(name, archive);
    if (known && compareVersions(m.version, known.current) < 0)
      problems.push(`${folder}: version ${m.version} is lower than the published ${known.current}`);
    const version = versionOf(dir, m, o, archive, hash, created, names);
    archives.set(name, archive);
    const versions = [version, ...(known?.versions ?? [])].sort((a, b) =>
      compareVersions(b.version, a.version),
    );
    packages.set(m.id, {
      ...packageFields(m, o.publisher),
      current: versions[0]!.version,
      versions,
    });
  }
  const json = {
    format: 1 as const,
    created,
    source: o.source,
    packages: [...packages.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map(canonical),
    ...(o.recommended?.length ? { recommended: o.recommended } : {}),
    ...(o.noUpdate?.length ? { no_update: o.noUpdate } : {}),
  };
  for (const id of o.recommended ?? [])
    if (!packages.has(id)) problems.push(`recommended: unknown package "${id}"`);
  // The app reads it with the same reader; anything it would drop is a problem here.
  const read = readCatalogue(JSON.parse(JSON.stringify(json)));
  for (const p of json.packages)
    if (!read.packages.some((x) => x.id === p.id && x.versions.length === p.versions.length))
      problems.push(`${p.id}: the catalogue entry would not be read by the app`);
  return { catalogue: json, archives, all, problems };
}

/** Fields in one fixed order, so that an unchanged registry gives the same bytes again. */
function canonical(p: CataloguePackage): CataloguePackage {
  const { current, versions, ...rest } = p;
  // The package fields have the same names as in the manifest.
  const fields = packageFields(rest as unknown as Manifest);
  return {
    ...fields,
    current,
    versions: versions.map((v) => {
      const { version, app, dependencies, contents, samples, code, level, archive, sha256, size } =
        v;
      const { published, source, readme, changelog, de, extends: ext, language } = v;
      return {
        version,
        app,
        dependencies,
        contents,
        samples,
        code,
        ...(level ? { level } : {}),
        archive,
        sha256,
        size,
        published,
        source,
        readme,
        changelog,
        ...(de ? { de: { readme: de.readme, changelog: de.changelog } } : {}),
        ...(ext ? { extends: ext } : {}),
        ...(language ? { language } : {}),
      };
    }),
  };
}

function packageFields(
  m: Manifest,
  publisher?: string,
): Omit<CataloguePackage, "current" | "versions"> {
  const pub = m.publisher ?? publisher;
  return {
    id: m.id,
    name: m.name,
    description: m.description,
    ...(m.de ? { de: m.de } : {}),
    author: m.author,
    licence: m.licence,
    ...(m.icon ? { icon: m.icon } : {}),
    ...(m.abbreviation ? { abbreviation: m.abbreviation } : {}),
    ...(m.categories?.length ? { categories: m.categories } : {}),
    ...(pub ? { publisher: pub } : {}),
    ...(m.replaces?.length ? { replaces: m.replaces } : {}),
    ...(m.goesWith?.length ? { goesWith: m.goesWith } : {}),
  };
}

function germanTexts(readme: string, changelog: string): Pick<CatalogueVersion, "de"> {
  return readme || changelog ? { de: { readme, changelog } } : {};
}

function versionOf(
  dir: string,
  m: Manifest,
  o: BuildOptions,
  archive: Uint8Array,
  hash: string,
  published: string,
  names: (kind: string, content: unknown) => Named[],
): CatalogueVersion {
  const files = folderFiles(dir);
  const text = (p: string) => {
    const f = files.find((x) => x.path === p);
    return f ? Buffer.from(f.read()).toString("utf8").slice(0, CATALOGUE_TEXT_MAX) : "";
  };
  const contents: Record<string, Named[]> = {};
  let language: CatalogueLanguage | undefined;
  for (const [kind, path] of Object.entries(m.contents)) {
    const value = parseManifestText(text(path)).value;
    contents[kind] = names(kind, value);
    if (kind === "language") language = languageOf(value);
  }
  const code =
    m.code !== undefined && !m.german
      ? readCode(m.code, o.runner ?? { events: {}, rights: {} }).code
      : null;
  return {
    version: m.version,
    app: m.app,
    dependencies: m.dependencies,
    contents,
    samples: files.filter((f) => f.path.startsWith("samples/")).length,
    code: m.code !== undefined,
    level: m.code === undefined ? "templates" : hasNetwork(code) ? "network" : "local",
    archive: `${o.archiveBase}${archiveName(m.id, m.version)}`,
    sha256: hash,
    size: archive.length,
    published,
    source: o.sourceOf?.(m.id, m.version) ?? o.source,
    readme: text("README.md"),
    changelog: text("CHANGELOG.md"),
    ...germanTexts(text("README.de.md"), text("CHANGELOG.de.md")),
    ...(m.extends ? { extends: m.extends } : {}),
    ...(language ? { language } : {}),
  };
}
