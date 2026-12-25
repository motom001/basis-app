/**
 * Checks a package archive before it may be installed: size, ZIP limits and paths, checksum against the
 * catalogue, manifest, needed app version, every content file (parsed and checked by its kind), and the code
 * section with its module. Every problem is named at once; nothing is installed here.
 * From Ablago (motom001/dms), paths server/src/pakete/paketpruefung.ts, verwaltung/zip-lesen.ts and
 * verwaltung/inhalt-pruefen.ts (generic part).
 */
import { createHash } from "node:crypto";
import { ARCHIVE_MAX, MB } from "../fetch.js";
import { parseManifestText, readManifest, type Manifest } from "../manifest.js";
import type { ContentKind, RunnerApp, Texts } from "../ports.js";
import { readCode, type PackageCode } from "../runner/code.js";
import { loadModule, ModuleError } from "../runner/module.js";
import { builtInKindChecks, type Anchor } from "../registry/kinds.js";
import { appFits } from "../versions.js";
import { PACKAGE_ZIP_LIMITS, readZip, ZipError } from "../zip.js";

/** A checked package, ready for the preview and the install step. */
export interface CheckedPackage {
  manifest: Manifest;
  sha256: string;
  size: number;
  /** Parsed content per kind. */
  contents: Record<string, unknown>;
  code: PackageCode | null;
  /** Bytes of the code module, when the package has code. */
  module: Uint8Array | null;
  readme: string;
  changelog: string;
  /** README.de.md and CHANGELOG.de.md, when the package brings them. */
  de?: { readme: string; changelog: string };
}

export interface ArchiveCheckOptions {
  t: Texts;
  appVersion: string;
  /** Content kinds of the app (the built-in ones are always known). */
  kinds: readonly ContentKind[];
  runner?: RunnerApp;
  /** Anchor points of the app's UI, for tours and tips. */
  anchors?: readonly Anchor[];
  /** What the catalogue says about this archive. */
  expected?: { id: string; version: string; sha256: string; size: number };
  /** What the packages of a bundle may still unpack to together (`bundleBudget()`). */
  budget?: { rest: number };
}

/** All problems of an archive, translated; empty: it can be installed. */
export class ArchiveError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join(" "));
  }
}

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export function checkArchive(data: Uint8Array, o: ArchiveCheckOptions): CheckedPackage {
  const { t } = o;
  const problems: string[] = [];
  if (data.length > ARCHIVE_MAX)
    throw new ArchiveError([t("archive.tooLarge", { max: ARCHIVE_MAX / MB })]);
  const hash = sha(data);
  if (o.expected) {
    if (data.length !== o.expected.size || hash !== o.expected.sha256)
      throw new ArchiveError([
        t("archive.checksum", { id: o.expected.id, version: o.expected.version }),
      ]);
  }
  let files: Map<string, Uint8Array>;
  try {
    files = readZip(data, { ...PACKAGE_ZIP_LIMITS, ...(o.budget ? { budget: o.budget } : {}) });
  } catch (e) {
    throw new ArchiveError([e instanceof ZipError ? t(e.key, e.values) : t("archive.notZip")]);
  }
  const text = (p: string) => {
    const f = files.get(p);
    return f ? Buffer.from(f).toString("utf8") : null;
  };
  const raw = text("manifest.yaml");
  if (raw === null) throw new ArchiveError([t("archive.noManifest")]);
  const parsed = parseManifestText(raw);
  if (parsed.problem) throw new ArchiveError([t(parsed.problem.key, parsed.problem.values)]);
  const r = readManifest(
    parsed.value,
    o.kinds.map((k) => k.kind),
  );
  if (!r.manifest) throw new ArchiveError(r.problems.map((p) => t(p.key, p.values)));
  const m = r.manifest;
  if (o.expected && (m.id !== o.expected.id || m.version !== o.expected.version))
    problems.push(
      t("archive.otherPackage", {
        id: o.expected.id,
        version: o.expected.version,
        found: `${m.id} ${m.version}`,
      }),
    );
  if (!appFits(o.appVersion, m.app))
    problems.push(t("archive.appVersion", { needs: m.app, version: o.appVersion }));

  const pkg = { id: m.id, name: m.name, version: m.version };
  const contents: Record<string, unknown> = {};
  const builtIn = m.german
    ? {}
    : builtInKindChecks(o.anchors ?? [], () => tourKeys(contents.tours));
  for (const [kind, path] of Object.entries(m.contents)) {
    const c = text(path);
    if (c === null) {
      problems.push(t("archive.contentMissing", { kind, path }));
      continue;
    }
    const p = parseManifestText(c);
    if (p.problem) {
      problems.push(
        t("archive.contentUnreadable", { path, reason: p.problem.values.reason ?? "" }),
      );
      continue;
    }
    contents[kind] = p.value;
  }
  for (const [kind, value] of Object.entries(contents)) {
    const k = o.kinds.find((x) => x.kind === kind);
    const found = k?.check ? k.check(value, pkg) : (builtIn[kind]?.(value, m) ?? []);
    for (const x of found.slice(0, 20)) problems.push(`${m.contents[kind]}: ${x}`);
  }

  let code: PackageCode | null = null;
  let module: Uint8Array | null = null;
  // Also without a `code` section: the size limit of `code/` holds for every package.
  const c = readCode(
    m.german ? undefined : m.code,
    o.runner ?? { events: {}, rights: {} },
    [...files].map(([name, b]) => ({ name, size: b.length })),
  );
  for (const p of c.problems) problems.push(t(p.key, p.values));
  if (c.code) {
    code = c.code;
    module = files.get(c.code.module) ?? null;
    if (module)
      try {
        loadModule(module);
      } catch (e) {
        problems.push(e instanceof ModuleError ? t(e.key, e.values) : (e as Error).message);
      }
  }
  if (problems.length) throw new ArchiveError(problems);
  return {
    manifest: m,
    sha256: hash,
    size: data.length,
    contents,
    code,
    module,
    readme: (text("README.md") ?? "").slice(0, 20_000),
    changelog: (text("CHANGELOG.md") ?? "").slice(0, 20_000),
    ...germanTexts(
      (text("README.de.md") ?? "").slice(0, 20_000),
      (text("CHANGELOG.de.md") ?? "").slice(0, 20_000),
    ),
  };
}

const germanTexts = (readme: string, changelog: string): Pick<CheckedPackage, "de"> =>
  readme || changelog ? { de: { readme, changelog } } : {};

const tourKeys = (tours: unknown): string[] =>
  Array.isArray(tours)
    ? tours.map((x) => (x && typeof x === "object" ? String((x as { key?: unknown }).key) : ""))
    : [];
