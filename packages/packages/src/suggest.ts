/**
 * Packages that may fit (#311): from a catalogue, the packages not installed yet that go well with what runs here.
 * Three reasons, strongest first: the app gives a hint (e.g. it found a system the package talks to), a package
 * goes well with an installed one (`goesWith`, read in both directions), or the catalogue recommends it for the start.
 * Pure: the caller passes the catalogue it already has; nothing is fetched.
 */
import type { Catalogue, CataloguePackage } from "./catalogue.js";

/** What the app knows of where it runs: a package that may fit, and why in its own words (any value it shows). */
export interface SuggestionHint<R = unknown> {
  readonly package: string;
  readonly reason?: R;
}

export type SuggestionReason<R = unknown> =
  | { readonly kind: "hint"; readonly reason?: R }
  /** Ids of the installed packages it goes well with. */
  | { readonly kind: "goes-with"; readonly with: readonly string[] }
  | { readonly kind: "recommended" };

export interface PackageSuggestion<R = unknown> {
  readonly package: CataloguePackage;
  readonly because: SuggestionReason<R>;
}

export interface SuggestOptions<R = unknown> {
  /** Ids of the installed packages, earlier ids they replace included. */
  readonly installed: readonly string[];
  readonly hints?: readonly SuggestionHint<R>[];
  /** Packages someone said "Not now" to. */
  readonly dismissed?: readonly string[];
  /** At most this many; default 3. */
  readonly max?: number;
  /** "For the start" of the catalogue only while fewer than this many packages are installed; default 3. */
  readonly recommendedBelow?: number;
}

export const SUGGESTIONS_MAX = 3;

/** The packages that may fit, strongest reason first, then in the order of the hints, relations or catalogue. */
export function suggestPackages<R = unknown>(
  catalogue: Catalogue,
  options: SuggestOptions<R>,
): PackageSuggestion<R>[] {
  const max = options.max ?? SUGGESTIONS_MAX;
  const installed = new Set(options.installed);
  const dismissed = new Set(options.dismissed ?? []);
  const byId = new Map(catalogue.packages.map((p) => [p.id, p]));
  const runs = (p: CataloguePackage) =>
    installed.has(p.id) || (p.replaces ?? []).some((id) => installed.has(id));
  // Only what one can install on its own: no add-on or extra language whose base is missing.
  const fits = (p: CataloguePackage | undefined): p is CataloguePackage => {
    if (!p || runs(p) || dismissed.has(p.id)) return false;
    const v = p.versions.find((x) => x.version === p.current) ?? p.versions[0];
    if (v?.language) return false;
    return !v?.extends || installed.has(v.extends.package);
  };
  const result = new Map<string, PackageSuggestion<R>>();
  const add = (p: CataloguePackage | undefined, because: SuggestionReason<R>) => {
    if (fits(p) && !result.has(p.id)) result.set(p.id, { package: p, because });
  };
  for (const hint of options.hints ?? [])
    add(
      byId.get(hint.package),
      hint.reason === undefined ? { kind: "hint" } : { kind: "hint", reason: hint.reason },
    );
  // Goes well with: named by the installed package, or naming an installed package.
  const partners = new Map<string, string[]>();
  const relate = (candidate: string, partner: string) => {
    const list = partners.get(candidate) ?? [];
    if (!list.includes(partner)) list.push(partner);
    partners.set(candidate, list);
  };
  for (const p of catalogue.packages) {
    if (installed.has(p.id)) for (const other of p.goesWith ?? []) relate(other, p.id);
    for (const other of p.goesWith ?? []) if (installed.has(other)) relate(p.id, other);
  }
  for (const [id, partner] of partners) add(byId.get(id), { kind: "goes-with", with: partner });
  if (installed.size < (options.recommendedBelow ?? 3))
    for (const id of catalogue.recommended ?? []) add(byId.get(id), { kind: "recommended" });
  return [...result.values()].slice(0, Math.max(0, max));
}
