/**
 * Versions, updates and components (#67): types and pure helpers that the server and the page
 * share. From Ablago (motom001/dms), paths server/src/system/system.ts (version comparison),
 * web/src/werkbank/Technik.tsx (summary for support) and .github/werkzeuge/bestandteile.mjs and
 * lizenzen.mjs (components and licence policy). Browser-safe, no Node here.
 */

/** What the build says about itself; the app sets it from its image (labels or environment). */
export interface BuildInfo {
  readonly name: string;
  readonly version: string;
  /** ISO date of the build. */
  readonly built?: string | null;
  readonly commit?: string | null;
  /** Image digest per architecture, e.g. { amd64: "sha256:…", arm64: "sha256:…", index: "sha256:…" }. */
  readonly digests?: Readonly<Record<string, string>>;
  /** "owner/name" on GitHub, for the update check and the release notes. */
  readonly repository?: string;
  /** The image without tag, e.g. "ghcr.io/owner/name", shown as the source of the update check. */
  readonly image?: string;
}

export interface RuntimeInfo {
  readonly node: string;
  readonly platform: string;
  readonly arch: string;
  readonly container: boolean;
  /** e.g. "Alpine 3.22" or "Debian 13"; `null` when unknown. */
  readonly baseImage: string | null;
  readonly timeZone: string;
  readonly startedAt: string;
}

/** A package installed in the app (#55), with its version. */
export interface InstalledPackage {
  readonly id: string;
  readonly name: string;
  readonly version: string;
}

/** A component of the build (SBOM), one row of the components CSV. */
export interface Component {
  readonly kind: string;
  readonly name: string;
  readonly version: string;
  /** SPDX expression as the package states it; "" = no licence found. */
  readonly licence: string;
  /** 0 = the app, 1 = included directly, 2 and more = brought along. */
  readonly level?: number;
  readonly source?: string;
  /** Alpine: the package it is built from, e.g. "busybox" for "ssl_client". */
  readonly origin?: string;
  /** Alpine: the commit in aports it is built from. */
  readonly commit?: string;
  /**
   * What needs it directly: `componentRef` of each, `APP_REF` for the app, `IMAGE_REF` for what the
   * image names itself. Missing: the list does not say.
   */
  readonly requiredBy?: readonly string[];
}

/** The app in `requiredBy`. */
export const APP_REF = "app";
/** The container image in `requiredBy`: installed because the image asks for it. */
export const IMAGE_REF = "image";

/** How other components name this one in `requiredBy`. */
export const componentRef = (c: Pick<Component, "kind" | "name" | "version">): string =>
  c.kind === "app" ? APP_REF : `${c.kind}:${c.name}@${c.version}`;

/** "app": the app and what it depends on; "system": operating system and runtime of the container. */
export type ComponentPart = "app" | "system";

const SYSTEM_KINDS: readonly string[] = ["apk", "runtime"];

export const partOf = (c: Pick<Component, "kind">): ComponentPart =>
  SYSTEM_KINDS.includes(c.kind) ? "system" : "app";

export interface LicenceCount {
  readonly licence: string;
  readonly count: number;
}

export interface ComponentChanges {
  /** First, because they need a look. */
  readonly licence: readonly { name: string; kind: string; before: string; after: string }[];
  readonly added: readonly Component[];
  readonly removed: readonly Component[];
  readonly updated: readonly { name: string; kind: string; before: string; after: string }[];
}

export interface ComponentsSummary {
  readonly count: number;
  /** Count per licence, most used first. */
  readonly licences: readonly LicenceCount[];
  /** The same for each part that has components. */
  readonly parts: readonly {
    readonly part: ComponentPart;
    readonly count: number;
    readonly licences: readonly LicenceCount[];
  }[];
  readonly changes: ComponentChanges | null;
  /** Version of the build compared with. */
  readonly previous: string | null;
}

/** What `GET <api>/versions` answers. */
export interface VersionsAnswer {
  readonly build: BuildInfo;
  readonly runtime: RuntimeInfo;
  /** Libraries that matter for support, with their installed version. */
  readonly libraries: Readonly<Record<string, string | null>>;
  readonly packages: readonly InstalledPackage[];
  /** `null`: the build brings no component list. */
  readonly components: ComponentsSummary | null;
}

export type CheckStatus = "current" | "newer" | "outdated" | "unknown";

/** One line of "Check for newer versions". */
export interface Comparison {
  /** Fixed key ("app", "nodejs", "base", a library name). */
  readonly component: string;
  readonly label: string;
  readonly installed: string | null;
  readonly latest: string | null;
  readonly status: CheckStatus;
  /** A text key with values, so the page says it in the person's language. */
  readonly note?: {
    readonly key: string;
    readonly values?: Readonly<Record<string, string | number>>;
  };
  readonly source: string;
  /** "self": the admin updates (the app's image); "app": comes with an update of the app. */
  readonly group: "self" | "app";
}

const parts = (v: string) =>
  v
    .replace(/^v/u, "")
    .split("+")[0]!
    .split(/[.-]/u)
    .map((x) => Number.parseInt(x, 10) || 0);

/**
 * A version as people read it (#576): a long commit behind it is cut to seven characters, so
 * "0.3.0+4f2c…" stays one short line. Everything else stays as it is.
 */
export const shortVersion = (version: string): string =>
  version.replace(/\b(?=[0-9a-f]*[a-f])([0-9a-f]{7})[0-9a-f]{5,57}\b/giu, "$1");

/** Compares two versions: below 0 when `a` is older, 0 when equal, above 0 when newer. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

const key = (c: Pick<Component, "kind" | "name">) => `${c.kind}\u0000${c.name}`;

/** What changed against the components of the previous version; licence changes first. */
export function compareComponents(
  before: readonly Component[],
  after: readonly Component[],
): ComponentChanges {
  const old = new Map(before.map((c) => [key(c), c]));
  const now = new Map(after.map((c) => [key(c), c]));
  const licence: ComponentChanges["licence"][number][] = [];
  const updated: ComponentChanges["updated"][number][] = [];
  for (const [k, c] of now) {
    const o = old.get(k);
    if (!o) continue;
    if (o.licence !== c.licence)
      licence.push({ name: c.name, kind: c.kind, before: o.licence, after: c.licence });
    if (o.version !== c.version)
      updated.push({ name: c.name, kind: c.kind, before: o.version, after: c.version });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    licence: licence.sort(byName),
    added: [...now]
      .filter(([k]) => !old.has(k))
      .map(([, c]) => c)
      .sort(byName),
    removed: [...old]
      .filter(([k]) => !now.has(k))
      .map(([, c]) => c)
      .sort(byName),
    updated: updated.sort(byName),
  };
}

function countLicences(list: readonly Component[]): LicenceCount[] {
  const counts = new Map<string, number>();
  for (const c of list) counts.set(c.licence, (counts.get(c.licence) ?? 0) + 1);
  return [...counts]
    .map(([licence, count]) => ({ licence, count }))
    .sort((a, b) => b.count - a.count || a.licence.localeCompare(b.licence));
}

export function summarise(
  list: readonly Component[],
  previous?: { readonly version: string; readonly components: readonly Component[] },
): ComponentsSummary {
  return {
    count: list.length,
    licences: countLicences(list),
    parts: (["app", "system"] as const).flatMap((part) => {
      const own = list.filter((c) => partOf(c) === part);
      return own.length ? [{ part, count: own.length, licences: countLicences(own) }] : [];
    }),
    changes: previous ? compareComponents(previous.components, list) : null,
    previous: previous?.version ?? null,
  };
}

/* ---------- Why a component is there ---------- */

export interface ComponentGraph {
  /**
   * The ways from the app or the image to a component, as refs with the component at the end: the
   * shortest one through each component that needs it, short ones first. A way that reaches neither
   * starts with the component that needs it. Empty: not known.
   */
  waysTo(ref: string): readonly (readonly string[])[];
  /** Refs of what a component needs directly. */
  broughtBy(ref: string): readonly string[];
}

export function componentGraph(list: readonly Component[]): ComponentGraph {
  const parents = new Map<string, readonly string[]>();
  const children = new Map<string, string[]>();
  for (const c of list) {
    const ref = componentRef(c);
    const by = c.requiredBy ?? [];
    parents.set(ref, by);
    for (const parent of by) {
      const known = children.get(parent);
      if (!known) children.set(parent, [ref]);
      else if (!known.includes(ref)) known.push(ref);
    }
  }
  // Breadth first from both starts: the first way that reaches a component is its shortest.
  const via = new Map<string, string | null>([
    [APP_REF, null],
    [IMAGE_REF, null],
  ]);
  const queue = [APP_REF, IMAGE_REF];
  for (const ref of queue)
    for (const child of children.get(ref) ?? [])
      if (!via.has(child)) {
        via.set(child, ref);
        queue.push(child);
      }
  const shortest = (ref: string): string[] => {
    const way: string[] = [];
    for (let at: string | null | undefined = ref; at; at = via.get(at)) way.unshift(at);
    return way;
  };
  return {
    waysTo: (ref) =>
      (parents.get(ref) ?? [])
        // Without a way from the start at least the component that needs it is known.
        .map((parent) => [...(via.has(parent) ? shortest(parent) : [parent]), ref])
        // A component that is itself on the way to its parent (a circle) explains nothing.
        .filter((way) => way.indexOf(ref) === way.length - 1)
        .sort((a, b) => a.length - b.length || a.join().localeCompare(b.join())),
    broughtBy: (ref) => children.get(ref) ?? [],
  };
}

/* ---------- CSV ---------- */

/** New columns go to the end; a list without them stays readable. */
export const CSV_COLUMNS = [
  "kind",
  "name",
  "version",
  "licence",
  "level",
  "source",
  "origin",
  "commit",
  "required-by",
] as const;

const REF_SEPARATOR = " | ";

const cell = (value: string | number | undefined) => {
  const text = value === undefined ? "" : String(value);
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@]/u.test(text) ? `'${text}` : text;
  return /[",\n\r]/u.test(safe) ? `"${safe.replace(/"/gu, '""')}"` : safe;
};

export function componentsToCsv(list: readonly Component[]): string {
  return [
    CSV_COLUMNS.join(","),
    ...list.map((c) =>
      [
        c.kind,
        c.name,
        c.version,
        c.licence,
        c.level,
        c.source,
        c.origin,
        c.commit,
        c.requiredBy?.join(REF_SEPARATOR),
      ]
        .map(cell)
        .join(","),
    ),
  ].join("\n");
}

/** Reads the CSV of `componentsToCsv` (or Ablago's with the same first columns). */
export function componentsFromCsv(text: string): Component[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows;
  if (!head) return [];
  const at = (name: string) => head.indexOf(name);
  const unquote = (v: string) => (/^'[=+\-@]/u.test(v) ? v.slice(1) : v);
  return body
    .filter((r) => r.some((v) => v !== ""))
    .map((r) => {
      const get = (name: string) => unquote(r[at(name)] ?? "");
      const level = get("level");
      const source = get("source");
      const origin = get("origin");
      const commit = get("commit");
      const requiredBy = get("required-by");
      return {
        kind: get("kind"),
        name: get("name"),
        version: get("version"),
        licence: get("licence"),
        ...(level === "" ? {} : { level: Number(level) }),
        ...(source === "" ? {} : { source }),
        ...(origin === "" ? {} : { origin }),
        ...(commit === "" ? {} : { commit }),
        ...(requiredBy === "" ? {} : { requiredBy: requiredBy.split(REF_SEPARATOR) }),
      };
    });
}

/* ---------- Licence policy ---------- */

/** Policy of the project (not a legal opinion), checked in CI. */
export interface LicencePolicy {
  /** May be bundled into the app's code, e.g. MIT, BSD-3-Clause, Apache-2.0, ISC. */
  readonly allowed: readonly string[];
  /** Only for separate programs in the image, never bundled, e.g. GPL-2.0-only for busybox. */
  readonly standalone: readonly string[];
  /** Never in the build, e.g. AGPL-3.0-or-later. */
  readonly blocked: readonly string[];
  /** Per component, with the reason: the licence chosen when a package offers several. */
  readonly exceptions?: Readonly<
    Record<string, { readonly licence: string; readonly reason: string }>
  >;
  /** Kinds that are separate programs (e.g. "apk"); everything else counts as bundled. */
  readonly standaloneKinds?: readonly string[];
}

export interface LicenceProblem {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  readonly problem: "blocked" | "not-standalone" | "unknown" | "none";
}

/** Licences of an SPDX expression ("MIT OR Apache-2.0", "(BSD-3-Clause AND MIT)"). */
const spdx = (expression: string) => {
  // Word by word: splitting at /\s+OR\s+/ took quadratic time on long runs of spaces (CodeQL js/polynomial-redos).
  const or: string[][] = [[]];
  for (const word of expression.replace(/[()]/gu, " ").split(/\s+/u)) {
    if (word === "OR") or.push([]);
    else if (word && word !== "AND") or[or.length - 1]!.push(word);
  }
  return or;
};

export function checkLicences(list: readonly Component[], policy: LicencePolicy): LicenceProblem[] {
  const problems: LicenceProblem[] = [];
  for (const c of list) {
    const licence = policy.exceptions?.[c.name]?.licence ?? c.licence;
    const base = { name: c.name, version: c.version, licence: c.licence };
    if (!licence.trim()) {
      problems.push({ ...base, problem: "none" });
      continue;
    }
    const standalone = policy.standaloneKinds?.includes(c.kind) ?? false;
    // One alternative of OR is enough; within it every AND part must fit.
    const grade = (id: string) =>
      policy.blocked.includes(id)
        ? "blocked"
        : policy.allowed.includes(id)
          ? "ok"
          : policy.standalone.includes(id)
            ? standalone
              ? "ok"
              : "not-standalone"
            : "unknown";
    const options = spdx(licence).map((all) => {
      const grades = all.map(grade);
      return grades.find((g) => g !== "ok") ?? "ok";
    });
    if (options.includes("ok")) continue;
    const order = ["unknown", "not-standalone", "blocked"] as const;
    const best = order.find((g) => options.includes(g)) ?? "unknown";
    problems.push({ ...base, problem: best });
  }
  return problems;
}

/* ---------- Summary for support ---------- */

/**
 * The copyable block for support and issues: versions only, never passwords, keys, addresses or
 * contents. Markdown, so it reads well in a GitHub issue.
 */
export function supportSummary(answer: VersionsAnswer): string {
  const b = answer.build;
  const r = answer.runtime;
  const lines = [
    `**${b.name}** ${b.version}${b.commit && !b.version.includes("+") ? ` (${b.commit.slice(0, 7)})` : ""}`,
    ...(b.built ? [`- built: ${b.built.slice(0, 10)}`] : []),
    ...Object.entries(b.digests ?? {}).map(([arch, digest]) => `- image ${arch}: \`${digest}\``),
    `- Node.js ${r.node} on ${r.platform} ${r.arch}${r.baseImage ? ` (${r.baseImage})` : ""}${r.container ? ", container" : ""}`,
    `- time zone: ${r.timeZone}`,
  ];
  const libraries = Object.entries(answer.libraries);
  if (libraries.length)
    lines.push(`- libraries: ${libraries.map(([n, v]) => `${n} ${v ?? "?"}`).join(", ")}`);
  if (answer.packages.length)
    lines.push(`- packages: ${answer.packages.map((p) => `${p.id} ${p.version}`).join(", ")}`);
  return lines.join("\n");
}
