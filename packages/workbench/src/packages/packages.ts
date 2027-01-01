/**
 * What the package pages of the Workbench show (#54 to #58), in the browser and on the server
 * alike: no React here. The shapes come from `@basis-app/packages` as they are.
 */
import type {
  CallResult,
  CataloguePackage,
  CatalogueVersion,
  FetchedCatalogue,
  HistoryEntry,
  InstallPlan,
  InstalledPackage,
  NewVersion,
  PackageState,
  PackageUsage,
  PackageTest,
  TestResult,
  PackageSettings,
  PairingDevice,
  PairingResult,
  KnownNetwork,
  LookupResult,
  PackageInstance,
  ConnectionCheck,
  AddressCertificate,
  TrustedCertificateEntry,
  TrustedCertificate,
  CertificateUse,
  SettingValue,
  HistoryLine,
  RemovePlan,
  RunResult,
  Source,
  UpdateSearch,
  UpdateSettings,
} from "@basis-app/packages";

export type {
  AddressCertificate,
  TrustedCertificateEntry,
  TrustedCertificate,
  CertificateUse,
  CallResult,
  CataloguePackage,
  CatalogueVersion,
  FetchedCatalogue,
  HistoryEntry,
  InstallPlan,
  InstalledPackage,
  NewVersion,
  PackageState,
  PackageUsage,
  PackageTest,
  TestResult,
  PackageSettings,
  PairingDevice,
  PairingResult,
  KnownNetwork,
  LookupResult,
  ConnectionCheck,
  SettingValue,
  HistoryLine,
  RemovePlan,
  RunResult,
  Source,
  UpdateSearch,
  UpdateSettings,
};

/** A code state without its history lines, as the overview sends it. */
export type PackageStateLine = Omit<PackageState, "history">;

/** `GET <api>/packages`. */
export interface PackagesAnswer {
  readonly installed: readonly InstalledPackage[];
  /** What the daily search found, while it is on; else null. */
  readonly updates: UpdateSearch | null;
  /** The daily search; null when the app offers no updates. */
  readonly settings: UpdateSettings | null;
  readonly states: readonly PackageStateLine[];
  /** The app offers "Search for new versions" and "Update all" (#56). */
  readonly canUpdate: boolean;
  /** The app runs package code (#58). */
  readonly canRun: boolean;
}

/** One key of a package's stored data: text is shown, anything else only by its size. */
export interface StoredDataEntry {
  readonly key: string;
  readonly size: number;
  readonly preview: string | null;
}

/** `GET <api>/packages/item/<id>`. */
export interface PackageItemAnswer {
  readonly installed: InstalledPackage | null;
  readonly history: readonly HistoryEntry[];
  readonly state: PackageState | null;
  readonly data: readonly StoredDataEntry[];
  /** Its README as installed (#331), for the guide "Help?" on its connections; absent from older servers. */
  readonly readme?: { readonly readme: string; readonly de?: string } | null;
}

/**
 * `GET <api>/packages/instances` (ADR 0004): the installed packages that connect to something (they have settings or
 * allow several instances), with their instances. A package that allows one has at most its default instance, the
 * same settings as on its page. A package that needs settings has none until a person adds one (#657).
 */
export interface InstancesAnswer {
  readonly packages: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly de?: { name: string; description: string };
    /** false: only one connection, its settings are the package's. Absent (older servers): several. */
    readonly many?: boolean;
    /**
     * It needs settings before it can do anything (#657): it starts without a connection, and the last one can be
     * removed. Absent (also from older servers): it always has at least one.
     */
    readonly needsSettings?: boolean;
    readonly instances: ReadonlyArray<PackageInstance & { readonly state?: ConnectionState }>;
  }>;
}

/** `GET /packages/item/<id>/users` (#396): who connected their own, and the hosts allowed in the home network. */
export interface PackageUsersAnswer {
  readonly connected: ReadonlyArray<{
    readonly user: string;
    readonly name: string | null;
    readonly since: string;
    readonly saved: string | null;
  }>;
  readonly homeHosts: readonly string[];
}

/**
 * How a connection stands, for the mark behind it in the lists: `ok` its last call worked, `todo` something is
 * still to do (required settings missing, never tried, or changed since the last call), `failed` its last call
 * failed, `off` it switched itself off after its device refused it again and again (#325), `disabled` a person
 * disabled it for a while (#653, `by` says who): on purpose, no fault. `missing` lists the required settings without a
 * value, `error` why the last call failed, `refused` who refused how often.
 */
export interface ConnectionState {
  readonly kind: "ok" | "todo" | "failed" | "off" | "disabled";
  readonly reason: "ok" | "missing" | "untested" | "changed" | "failed" | "off" | "disabled";
  readonly refused?: { readonly host: string; readonly status: number; readonly count: number };
  /** Who disabled it (#653). */
  readonly by?: string;
  /** The last call, if there is one; for `off` and `disabled` since when. */
  readonly at?: string;
  readonly missing?: ReadonlyArray<{
    readonly key: string;
    readonly name: string;
    readonly nameDe?: string;
  }>;
  readonly error?: string;
}

/**
 * The state of one connection from its settings and the call lines of its package (newest last). `instance`:
 * the instance whose lines count; none for a package with one connection, whose lines carry no instance.
 */
export function connectionState(
  settings: Pick<PackageSettings, "fields" | "values" | "secretsSet" | "saved"> | null,
  lines: readonly Pick<HistoryLine, "at" | "kind" | "ok" | "error" | "instance">[],
  instance?: string,
): ConnectionState {
  const missing = (settings?.fields ?? [])
    .filter((f) => f.required)
    .filter((f) => {
      if (f.type === "secret") return !settings?.secretsSet.includes(f.key);
      const v = settings?.values[f.key] ?? f.default;
      return v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
    })
    .map((f) => ({ key: f.key, name: f.name, ...(f.nameDe ? { nameDe: f.nameDe } : {}) }));
  if (missing.length) return { kind: "todo", reason: "missing", missing };
  const last = [...lines]
    .reverse()
    .find((l) => l.kind === "call" && (instance === undefined || l.instance === instance));
  if (!last) return { kind: "todo", reason: "untested" };
  if (settings?.saved && settings.saved > last.at)
    return { kind: "todo", reason: "changed", at: last.at };
  if (last.ok === false)
    return {
      kind: "failed",
      reason: "failed",
      at: last.at,
      ...(last.error ? { error: last.error } : {}),
    };
  return { kind: "ok", reason: "ok", at: last.at };
}

/**
 * Pages of the area beside the packages. Package ids start with a letter, so these never meet
 * one.
 */
export const PACKAGE_PAGES = {
  sources: "-sources",
  history: "-history",
  upload: "-upload",
  certificates: "-certificates",
} as const;
export type PackagePage = (typeof PACKAGE_PAGES)[keyof typeof PACKAGE_PAGES];
export const isPackagePage = (id: string | undefined): id is PackagePage =>
  id !== undefined && (Object.values(PACKAGE_PAGES) as string[]).includes(id);

/** A package of a fetched catalogue, with where it comes from. */
export interface Offered {
  readonly entry: CataloguePackage;
  readonly source: string;
  readonly official: boolean;
  /** Its place in "for the start" of the catalogue; null when not recommended. */
  readonly recommended: number | null;
}

/** One line of the list: installed, offered, or both. */
export interface PackageRow {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly installed: InstalledPackage | null;
  readonly offered: Offered | null;
  /** A newer version from the search for new versions. */
  readonly newer: NewVersion | null;
  readonly categories: readonly string[];
}

/** Name and description in the person's language (German when the package brings it). */
export function localName(
  p: { readonly name: string; readonly de?: { name: string; description: string } },
  language: string,
  description = "",
): { name: string; description: string } {
  return language.startsWith("de") && p.de
    ? { name: p.de.name, description: p.de.description }
    : { name: p.name, description };
}

/** README and CHANGELOG in the person's language: German when the package brings them. */
export function versionTexts(
  v: {
    readonly readme: string;
    readonly changelog: string;
    readonly de?: { readme: string; changelog: string };
  },
  language: string,
): { readme: string; changelog: string } {
  const de = language.startsWith("de") ? v.de : undefined;
  return { readme: de?.readme || v.readme, changelog: de?.changelog || v.changelog };
}

/** Packages of the fetched catalogues; the official one first, a package only once. */
export function offeredPackages(catalogues: readonly FetchedCatalogue[]): Offered[] {
  const seen = new Set<string>();
  const out: Offered[] = [];
  const ordered = [...catalogues].sort((a, b) => Number(b.official) - Number(a.official));
  for (const c of ordered) {
    if (!c.catalogue) continue;
    const start = c.catalogue.recommended ?? [];
    for (const entry of c.catalogue.packages) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      const place = start.indexOf(entry.id);
      out.push({
        entry,
        source: c.url,
        official: c.official,
        recommended: place < 0 ? null : place,
      });
    }
  }
  return out;
}

/** The rows of the list: what is installed and what the fetched catalogues offer. */
export function packageRows(
  installed: readonly InstalledPackage[],
  offered: readonly Offered[],
  newer: readonly NewVersion[],
  language: string,
): PackageRow[] {
  const rows = new Map<string, PackageRow>();
  for (const p of installed) {
    const o = offered.find((x) => x.entry.id === p.id) ?? null;
    const text = localName(p, language, o?.entry.description ?? "");
    rows.set(p.id, {
      id: p.id,
      ...text,
      installed: p,
      offered: o,
      newer: newer.find((n) => n.id === p.id || p.replaces.includes(n.id)) ?? null,
      categories: o?.entry.categories ?? [],
    });
  }
  for (const o of offered) {
    if (rows.has(o.entry.id)) continue;
    rows.set(o.entry.id, {
      id: o.entry.id,
      ...localName(o.entry, language, o.entry.description),
      installed: null,
      offered: o,
      newer: null,
      categories: o.entry.categories ?? [],
    });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, language));
}

/** Search in name, id and description, ignoring case and accents. */
export function matches(row: PackageRow, search: string): boolean {
  const plain = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const q = plain(search.trim());
  if (!q) return true;
  return plain(`${row.name} ${row.id} ${row.description}`).includes(q);
}

/** "1.2 MB", "840 kB". */
export function size(bytes: number, language: string): string {
  const number = (value: number, digits: number) =>
    value.toLocaleString(language, { maximumFractionDigits: digits });
  if (bytes < 1000) return `${number(bytes, 0)} B`;
  if (bytes < 1_000_000) return `${number(bytes / 1000, 0)} kB`;
  return `${number(bytes / 1_000_000, 1)} MB`;
}

/** The plan needs these confirmations before it may run. */
export function confirmationsOf(plan: InstallPlan | RemovePlan): ("origin" | "publisher")[] {
  if (plan.kind !== "install") return [];
  // What the code may do is confirmed by pressing the button of the preview, which lists it (#261).
  return (["origin", "publisher"] as const).filter((k) => plan.confirm[k].length > 0);
}

/** The run result in counts: done, failed, skipped. */
export function resultCounts(result: RunResult): { ok: number; failed: number; skipped: number } {
  let ok = 0;
  let failed = 0;
  let skipped = 0;
  for (const p of result.packages)
    if (p.ok) ok += 1;
    else if (p.skipped) skipped += 1;
    else failed += 1;
  return { ok, failed, skipped };
}

/** Does a file type fit the types of `code.test` (`image/*` is every image)? As in `@basis-app/packages`. */
export const fileTypeFits = (types: readonly string[], type: string) =>
  types.some((x) => x === type || (x.endsWith("/*") && type.startsWith(x.slice(0, -1))));
