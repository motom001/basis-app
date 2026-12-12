/**
 * Versions and dependencies.
 * From Ablago (motom001/dms), path shared/src/pakete/versionen.ts.
 */
import { RANGE } from "./ids.js";
import type { Catalogue, CataloguePackage, CatalogueVersion } from "./catalogue.js";

const parts = (v: string) => v.split(".").map((x) => Number.parseInt(x, 10) || 0);

/** < 0: a is older, 0: equal, > 0: a is newer. A leading "v" and suffixes like "-rc1" do not count. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a.replace(/^v/, "").split("-")[0] ?? "");
  const y = parts(b.replace(/^v/, "").split("-")[0] ?? "");
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/**
 * Does a version fit a range? `>=1.2.0`, `>1.2.0`, `=1.2.0` or `1.2.0` (exact), `^1.2.0` (same major; for 0.x the
 * same minor), `~1.2.0` (same minor), each optionally with an upper bound ` <2.0.0`.
 */
export function satisfies(version: string, range: string): boolean {
  const m = RANGE.exec(range.trim());
  if (!m) return false;
  const op = m[1] ?? "=";
  const base = m[2] ?? "0.0.0";
  const upper = m[4];
  const c = compareVersions(version, base);
  const [major = 0, minor = 0] = parts(base);
  let ok: boolean;
  switch (op) {
    case ">=":
      ok = c >= 0;
      break;
    case ">":
      ok = c > 0;
      break;
    case "^":
      ok =
        c >= 0 &&
        (major > 0
          ? compareVersions(version, `${major + 1}.0.0`) < 0
          : compareVersions(version, `0.${minor + 1}.0`) < 0);
      break;
    case "~":
      ok = c >= 0 && compareVersions(version, `${major}.${minor + 1}.0`) < 0;
      break;
    default:
      ok = c === 0;
  }
  return ok && (!upper || compareVersions(version, upper) < 0);
}

/** An app version without a number (a development build) fits every range. */
export const appFits = (app: string, range: string): boolean => {
  const v = app.replace(/^v/, "");
  return !/^\d+\.\d+\.\d+/.test(v) || satisfies(v, range);
};

/** Newest version of a catalogue package that fits a range. */
export function newestFitting(p: CataloguePackage, range?: string): CatalogueVersion | undefined {
  return [...p.versions]
    .sort((a, b) => compareVersions(b.version, a.version))
    .find((v) => !range || satisfies(v.version, range));
}

/** The version marked `current`, else the newest. */
export const currentVersion = (p: CataloguePackage): CatalogueVersion | undefined =>
  p.versions.find((x) => x.version === p.current) ?? p.versions[0];

/**
 * Catalogue entry for a package id: the id itself, else the one package that lists it under `replaces` (an update
 * under a new id, e.g. `ocr_fra` moved to `ocr.fra`).
 */
export function cataloguePackageFor(k: Catalogue, id: string): CataloguePackage | undefined {
  const moved = k.packages.filter((p) => p.replaces?.includes(id));
  return k.packages.find((p) => p.id === id) ?? (moved.length === 1 ? moved[0] : undefined);
}

/**
 * Install order: dependencies first. Dependencies not in the list do not count (already installed or missing).
 * null = a cycle.
 */
export function byDependencies<T extends { id: string; dependencies: Record<string, string> }>(
  list: readonly T[],
): T[] | null {
  const byId = new Map(list.map((x) => [x.id, x]));
  const done = new Set<string>();
  const visiting = new Set<string>();
  const out: T[] = [];
  const visit = (x: T): boolean => {
    if (done.has(x.id)) return true;
    if (visiting.has(x.id)) return false;
    visiting.add(x.id);
    for (const d of Object.keys(x.dependencies)) {
      const z = byId.get(d);
      if (z && !visit(z)) return false;
    }
    visiting.delete(x.id);
    done.add(x.id);
    out.push(x);
    return true;
  };
  for (const x of list) if (!visit(x)) return null;
  return out;
}

/** A newer version of an installed package in the catalogue it came from. */
export interface NewVersion {
  id: string;
  name: string;
  installed: string;
  available: string;
  source: string;
}

/** Where an installed package came from. */
export type Origin =
  | { kind: "catalogue"; url: string }
  | { kind: "upload"; by: string | null; at: string }
  | { kind: "bundle"; by: string | null; at: string };

/**
 * Newer versions of installed packages: per package, the current version in the catalogue it came from, only if
 * newer. Derived from fetched catalogues, never remembered; packages from catalogues not fetched do not count.
 */
export function newVersions(
  installed: ReadonlyArray<{ id: string; name: string; version: string; origin: Origin }>,
  catalogues: ReadonlyArray<{ url: string; catalogue: Catalogue | null }>,
): NewVersion[] {
  const out: NewVersion[] = [];
  for (const p of installed) {
    if (p.origin.kind !== "catalogue") continue;
    const url = p.origin.url;
    const k = catalogues.find((x) => x.url === url)?.catalogue;
    const kp = k ? cataloguePackageFor(k, p.id) : undefined;
    const v = kp ? currentVersion(kp) : undefined;
    if (v && compareVersions(v.version, p.version) > 0)
      out.push({ id: p.id, name: p.name, installed: p.version, available: v.version, source: url });
  }
  return out;
}
