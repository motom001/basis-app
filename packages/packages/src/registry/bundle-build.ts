/**
 * Puts an offline bundle together from a built catalogue: chosen packages with their dependencies, the signed
 * catalogue inside, and a short README. The app reads it with `readBundle` (`bundle.ts`).
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/sammeldatei.py.
 */
import { createHash } from "node:crypto";
import {
  BUNDLE_FILES,
  BUNDLE_PACKAGES_MAX,
  type BundleEntry,
  type BundleIndex,
} from "../bundle.js";
import { readCatalogue, type CatalogueVersion } from "../catalogue.js";
import { appFits, compareVersions, satisfies } from "../versions.js";
import { writeZip } from "../zip.js";
import { archiveName } from "./build.js";

export interface BundleBuildOptions {
  /** `catalogue.json` and `catalogue.sig` exactly as published. */
  catalogue: Uint8Array;
  signature: Uint8Array;
  /** Archive by file name (`<id>-<version>.zip`); null if it is not there. */
  archive: (name: string) => Uint8Array | null;
  /** Packages the person chose. */
  ids: readonly string[];
  /** App version to put it together for: newest versions that fit it; null: newest versions. */
  app?: string | null;
  created?: string;
}

export class BundleBuildError extends Error {}

const README = (index: BundleIndex) =>
  [
    "basis-app offline bundle / Sammeldatei für die Offline-Installation",
    "",
    "Upload this file as it is under Packages > Install from file. Do not unpack it.",
    "Lade diese Datei unverändert unter Pakete > Aus Datei installieren hoch. Nicht entpacken.",
    "",
    `Created / Erstellt: ${index.created}`,
    `Source / Quelle: ${index.source}`,
    "",
    ...index.packages.map(
      (p) => `- ${p.name} ${p.version}${p.chosen ? "" : " (dependency / Abhängigkeit)"}`,
    ),
    "",
  ].join("\n");

/** Builds the bundle. Throws if a package, a dependency or an archive is missing or differs. */
export function buildBundle(o: BundleBuildOptions): Uint8Array {
  const k = readCatalogue(JSON.parse(Buffer.from(o.catalogue).toString("utf8")));
  const app = o.app ?? null;
  const fits = (v: CatalogueVersion) => app === null || appFits(app, v.app);
  const picked = new Map<string, { v: CatalogueVersion; name: string; chosen: boolean }>();
  const add = (id: string, chosen: boolean, range?: string) => {
    const p = k.packages.find((x) => x.id === id);
    if (!p) throw new BundleBuildError(`package "${id}" is not in the catalogue`);
    const have = picked.get(id);
    if (have) {
      if (range && !satisfies(have.v.version, range))
        throw new BundleBuildError(`${id} ${have.v.version} does not fit the needed ${range}`);
      if (chosen) have.chosen = true;
      return;
    }
    const v = p.versions
      .filter((x) => fits(x) && (!range || satisfies(x.version, range)))
      .sort((a, b) => compareVersions(b.version, a.version))[0];
    if (!v)
      throw new BundleBuildError(
        `no version of "${id}" fits${range ? ` ${range}` : ""}${app ? ` and app ${app}` : ""}`,
      );
    picked.set(id, { v, name: p.name, chosen });
    for (const [dep, r] of Object.entries(v.dependencies)) add(dep, false, r);
  };
  for (const id of o.ids) add(id, true);
  if (picked.size > BUNDLE_PACKAGES_MAX)
    throw new BundleBuildError(`more than ${BUNDLE_PACKAGES_MAX} packages in one bundle`);
  const f = BUNDLE_FILES.en;
  const files: Array<[string, Uint8Array]> = [];
  const packages: BundleEntry[] = [];
  for (const [id, { v, name, chosen }] of [...picked].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const file = archiveName(id, v.version);
    const data = o.archive(file);
    if (!data) throw new BundleBuildError(`archive ${file} is missing`);
    if (createHash("sha256").update(data).digest("hex") !== v.sha256)
      throw new BundleBuildError(`archive ${file} differs from the catalogue`);
    const archive = `${f.folder}${file}`;
    packages.push({
      id,
      version: v.version,
      name,
      archive,
      sha256: v.sha256,
      size: data.length,
      chosen,
    });
    files.push([archive, data]);
  }
  const index: BundleIndex & { kind: string } = {
    kind: f.kind,
    format: 1,
    created: o.created ?? new Date().toISOString(),
    source: k.source,
    catalogue: k.created,
    app,
    packages,
  };
  return writeZip([
    [f.index, new Uint8Array(Buffer.from(`${JSON.stringify(index, null, 2)}\n`))],
    [f.readme, new Uint8Array(Buffer.from(README(index)))],
    [f.catalogue, o.catalogue],
    [f.signature, o.signature],
    ...files,
  ]);
}
