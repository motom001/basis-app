/**
 * The offline bundle: one file with several packages for an app without internet access, put together on the
 * catalogue website. Checked as strictly as the online catalogue, all or nothing: the index, only expected files,
 * size and SHA-256 of every archive against the index, against the signed catalogue inside the bundle and against
 * the official catalogue if it was fetched. A valid signature means nobody has to confirm the origin again.
 * From Ablago (motom001/dms), paths server/src/pakete/verwaltung/sammeldatei.ts, hochladen.ts (sammeldatei) and
 * uploads.ts (eingebettet). Schema: `schema/bundle.schema.json`; Ablago's `sammeldatei.json` is read too.
 */
import { createHash } from "node:crypto";
import { readCatalogue, type Catalogue, type CatalogueVersion } from "./catalogue.js";
import { PACKAGE_ID, VERSION } from "./ids.js";
import type { ProjectKey } from "./ports.js";
import type { OriginCheck } from "./publisher.js";
import { onlyTestKeys, projectKeys, timeOf, verifySignature } from "./signature.js";
import { byDependencies } from "./versions.js";
import { ARCHIVE_MAX } from "./fetch.js";
import { MB, readZip, zipNames } from "./zip.js";

/** Largest bundle file, and what all its packages may unpack to together. */
export const BUNDLE_MAX = 2 * ARCHIVE_MAX;
export const BUNDLE_UNPACKED_MAX = 4 * ARCHIVE_MAX;
export const BUNDLE_PACKAGES_MAX = 50;
export const BUNDLE_INDEX_MAX = MB;
/** A signed catalogue in a bundle older than this is shown as old (offline it is not refused). */
export const CATALOGUE_OLD_DAYS = 90;

/** File names in a bundle: English, and Ablago's German ones. */
export const BUNDLE_FILES = {
  en: {
    index: "bundle.json",
    readme: "README.txt",
    catalogue: "catalogue.json",
    signature: "catalogue.sig",
    folder: "packages/",
    kind: "basis-bundle",
  },
  de: {
    index: "sammeldatei.json",
    readme: "LIESMICH.txt",
    catalogue: "katalog.json",
    signature: "katalog.sig",
    folder: "pakete/",
    kind: "dms-sammeldatei",
  },
} as const;

export interface BundleEntry {
  id: string;
  version: string;
  name: string;
  archive: string;
  sha256: string;
  size: number;
  /** Chosen by the person (false: came along as a dependency). */
  chosen: boolean;
}

export interface BundleIndex {
  format: 1;
  created: string;
  source: string;
  catalogue: string;
  /** App version it was put together for; null: newest versions. */
  app: string | null;
  packages: BundleEntry[];
}

/** A bundle refused, with every reason at once. */
export class BundleError extends Error {
  constructor(
    readonly key: string,
    readonly reasons: Array<{ key: string; values: Record<string, string> }> = [],
  ) {
    super(`${key}: ${reasons.map((r) => `${r.key} ${JSON.stringify(r.values)}`).join("; ")}`);
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Is this file a bundle? It has an index at its root. */
export function isBundle(data: Uint8Array): boolean {
  const names = zipNames(data, BUNDLE_PACKAGES_MAX + 4);
  return names.includes(BUNDLE_FILES.en.index) || names.includes(BUNDLE_FILES.de.index);
}

/** Reads and checks the index; throws with all reasons at once. */
export function readBundleIndex(
  raw: Uint8Array | undefined,
  lang: "en" | "de" = "en",
): BundleIndex {
  const f = BUNDLE_FILES[lang];
  const bad = (reasons: BundleError["reasons"]) => new BundleError("bundle.invalid", reasons);
  if (!raw) throw bad([{ key: "bundle.indexMissing", values: { file: f.index } }]);
  if (raw.length > BUNDLE_INDEX_MAX)
    throw bad([{ key: "bundle.indexTooLarge", values: { file: f.index } }]);
  let j: unknown;
  try {
    j = JSON.parse(Buffer.from(raw).toString("utf8"));
  } catch {
    throw bad([{ key: "bundle.indexNotJson", values: { file: f.index } }]);
  }
  if (!isObj(j)) throw bad([{ key: "bundle.indexNotJson", values: { file: f.index } }]);
  const reasons: BundleError["reasons"] = [];
  if ((j.kind ?? j.art) !== f.kind) reasons.push({ key: "bundle.kind", values: { kind: f.kind } });
  if (j.format !== 1)
    reasons.push({ key: "bundle.format", values: { format: str(j.format) || String(j.format) } });
  const list = Array.isArray(j.packages ?? j.pakete) ? ((j.packages ?? j.pakete) as unknown[]) : [];
  if (!list.length) reasons.push({ key: "bundle.empty", values: {} });
  if (list.length > BUNDLE_PACKAGES_MAX)
    reasons.push({ key: "bundle.tooMany", values: { max: String(BUNDLE_PACKAGES_MAX) } });
  const packages: BundleEntry[] = [];
  for (const [i, x] of list.slice(0, BUNDLE_PACKAGES_MAX).entries()) {
    const where = `${i + 1}`;
    if (!isObj(x)) {
      reasons.push({ key: "bundle.entry", values: { where } });
      continue;
    }
    const id = str(x.id);
    const version = str(x.version);
    if (!PACKAGE_ID.test(id) || !VERSION.test(version)) {
      reasons.push({ key: "bundle.entryId", values: { where } });
      continue;
    }
    const archive = `${f.folder}${id}-${version}.zip`;
    const size = Number(x.size ?? x.groesse);
    const sha256 = str(x.sha256);
    if ((x.archive ?? x.archiv) !== archive)
      reasons.push({ key: "bundle.archiveName", values: { where, archive } });
    if (!/^[0-9a-f]{64}$/.test(sha256)) reasons.push({ key: "bundle.sha256", values: { where } });
    if (!Number.isInteger(size) || size <= 0 || size > ARCHIVE_MAX)
      reasons.push({ key: "bundle.size", values: { where } });
    if (packages.some((p) => p.id === id)) reasons.push({ key: "bundle.twice", values: { id } });
    packages.push({
      id,
      version,
      name: str(x.name).trim().slice(0, 100) || id,
      archive,
      sha256,
      size,
      chosen: (x.chosen ?? x.gewaehlt) !== false,
    });
  }
  if (reasons.length) throw bad(reasons);
  const app = j.app ?? j.dms;
  return {
    format: 1,
    created: str(j.created ?? j.erstellt),
    source: str(j.source ?? j.quelle),
    catalogue: str(j.catalogue ?? j.katalog),
    app: typeof app === "string" && VERSION.test(app) ? app : null,
    packages,
  };
}

/** The official catalogue inside a bundle, checked against the project keys. */
export function embeddedCatalogue(
  files: ReadonlyMap<string, Uint8Array>,
  keys: readonly ProjectKey[],
  lang: "en" | "de",
  now = Date.now(),
): { catalogue: Catalogue | null; check: OriginCheck } {
  const f = BUNDLE_FILES[lang];
  const data = files.get(f.catalogue);
  const sig = files.get(f.signature);
  if (!data || !sig)
    return { catalogue: null, check: { kind: "unsigned", official: false, confirm: true } };
  const r = verifySignature(data, sig, projectKeys(keys));
  let catalogue: Catalogue | null = null;
  if (r.ok)
    try {
      catalogue = readCatalogue(JSON.parse(Buffer.from(data).toString("utf8")));
    } catch {
      catalogue = null;
    }
  const time = catalogue ? timeOf(catalogue.created) : Number.NaN;
  if (!r.ok || !catalogue || Number.isNaN(time))
    return { catalogue: null, check: { kind: "invalid", official: false, confirm: true } };
  return {
    catalogue,
    check: {
      kind: "project",
      official: true,
      created: catalogue.created,
      ...(now - time > CATALOGUE_OLD_DAYS * 86_400_000 ? { old: true } : {}),
      ...(onlyTestKeys(keys) ? { test: true } : {}),
      confirm: false,
    },
  };
}

/** One checked package of a bundle, ready for the install step (#55). */
export interface BundlePackage {
  entry: BundleEntry;
  /** The archive, unchanged, checked against the index and catalogues. */
  archive: Uint8Array;
  /** Origin of this package: from the signed catalogue only if it stands there with exactly this checksum. */
  check: OriginCheck;
  /** Checksum matches the official catalogue (fetched, or signed in the bundle); else unknown. */
  catalogue: "same" | "unknown";
  dependencies: Record<string, string>;
}

export interface Bundle {
  file: {
    sha256: string;
    size: number;
    created: string;
    source: string;
    catalogue: string;
    app: string | null;
  };
  index: BundleIndex;
  /** The signed catalogue inside, or null. */
  signed: Catalogue | null;
  check: OriginCheck;
  /** Packages that are not in the signed catalogue of the bundle (they still need their origin confirmed). */
  notInCatalogue: string[];
  /** In install order: dependencies first, as far as the catalogue tells them. */
  packages: BundlePackage[];
}

export interface BundleOptions {
  keys: readonly ProjectKey[];
  /** The official catalogue if it was fetched before; no new connection is made. */
  official?: Catalogue;
  now?: number;
}

/**
 * Reads and checks a bundle, all or nothing. Installs nothing: the install step takes each package with the same
 * checks as a single upload (manifest, contents, app version), package by package.
 */
export function readBundle(data: Uint8Array, o: BundleOptions): Bundle {
  if (data.length > BUNDLE_MAX)
    throw new BundleError("bundle.tooLarge", [
      { key: "bundle.tooLarge", values: { max: String(BUNDLE_MAX / MB) } },
    ]);
  const files = readZip(data, { files: BUNDLE_PACKAGES_MAX + 4, unpacked: BUNDLE_MAX });
  const lang = files.has(BUNDLE_FILES.en.index) ? "en" : "de";
  const f = BUNDLE_FILES[lang];
  const index = readBundleIndex(files.get(f.index), lang);
  const reasons: BundleError["reasons"] = [];
  const expected = new Set<string>([
    f.index,
    f.readme,
    f.catalogue,
    f.signature,
    ...index.packages.map((p) => p.archive),
  ]);
  for (const n of files.keys())
    if (!expected.has(n)) reasons.push({ key: "bundle.foreignFile", values: { file: n } });
  const signed = embeddedCatalogue(files, o.keys, lang, o.now);
  const versionIn = (
    k: Catalogue | null | undefined,
    e: BundleEntry,
  ): CatalogueVersion | undefined =>
    k?.packages.find((p) => p.id === e.id)?.versions.find((v) => v.version === e.version);
  for (const e of index.packages) {
    const a = files.get(e.archive);
    const what = { name: e.name, version: e.version };
    if (!a) {
      reasons.push({ key: "bundle.archiveMissing", values: { archive: e.archive } });
      continue;
    }
    if (a.length !== e.size) reasons.push({ key: "bundle.sizeDiffers", values: what });
    else if (createHash("sha256").update(a).digest("hex") !== e.sha256)
      reasons.push({ key: "bundle.checksumDiffers", values: what });
    const ov = versionIn(o.official, e);
    if (ov && ov.sha256 !== e.sha256) reasons.push({ key: "bundle.officialDiffers", values: what });
    const sv = versionIn(signed.catalogue, e);
    if (sv && sv.sha256 !== e.sha256) reasons.push({ key: "bundle.signedDiffers", values: what });
  }
  if (reasons.length) throw new BundleError("bundle.damaged", reasons);
  const known = signed.catalogue ?? o.official;
  const items = index.packages.map((e) => ({
    id: e.id,
    e,
    dependencies: versionIn(known, e)?.dependencies ?? {},
  }));
  const ordered = byDependencies(items);
  if (!ordered) throw new BundleError("bundle.cycle", [{ key: "bundle.cycle", values: {} }]);
  const notInCatalogue: string[] = [];
  const packages = ordered.map(({ e, dependencies }): BundlePackage => {
    const inside = !!versionIn(signed.catalogue, e);
    if (signed.catalogue && !inside) notInCatalogue.push(`${e.name} ${e.version}`);
    const check: OriginCheck = inside
      ? signed.check
      : signed.catalogue
        ? { kind: "file", official: false, confirm: true }
        : signed.check;
    return {
      entry: e,
      archive: files.get(e.archive)!,
      check,
      catalogue: inside || versionIn(o.official, e) ? "same" : "unknown",
      dependencies,
    };
  });
  return {
    file: {
      sha256: createHash("sha256").update(data).digest("hex"),
      size: data.length,
      created: index.created,
      source: index.source,
      catalogue: index.catalogue,
      app: index.app,
    },
    index,
    signed: signed.catalogue,
    check: { ...signed.check, confirm: packages.some((p) => p.check.confirm) },
    notInCatalogue,
    packages,
  };
}

/** Shares the unpack budget of a bundle between its packages (pass to readZip of each archive). */
export const bundleBudget = () => ({ rest: BUNDLE_UNPACKED_MAX });
