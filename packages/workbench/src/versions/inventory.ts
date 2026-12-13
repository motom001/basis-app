/**
 * The component list of a build, made while the image is built (#67): what is really installed,
 * not what a lockfile promises. The Dockerfile runs the command `basis-components` in the final
 * stage and keeps the CSV in the image; the Versions page reads it with `componentsFromFile`.
 *
 * - npm: every package the app reaches from its `dependencies`, resolved like Node does, with its
 *   level (1 = named by the app, 2 and more = brought along).
 * - bundled: code another package carries inside its own files (`.github/license-bundled.json`).
 * - apk: the system packages of an Alpine image (`apk list --installed`).
 * - runtime: the Node.js that runs the app.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { componentsFromCsv, type Component } from "./versions.js";

interface Manifest {
  name?: string;
  version?: string;
  license?: unknown;
  licenses?: unknown;
  repository?: unknown;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

const readManifest = (dir: string): Manifest | null => {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest;
  } catch {
    return null;
  }
};

/** The licence as an SPDX expression; old forms (`licenses: [...]`, `{ type }`) are turned into one. */
export function licenceOf(manifest: Pick<Manifest, "license" | "licenses">): string {
  const one = (v: unknown): string =>
    typeof v === "string" ? v : v && typeof v === "object" && "type" in v ? String(v.type) : "";
  const direct = one(manifest.license);
  if (direct) return direct;
  if (Array.isArray(manifest.licenses)) {
    const all = manifest.licenses.map(one).filter(Boolean);
    return all.length > 1 ? `(${all.join(" OR ")})` : (all[0] ?? "");
  }
  return one(manifest.licenses);
}

/** Where the source lives, as a plain https address where it can be read from `repository`. */
export function sourceOf(repository: unknown): string {
  const raw =
    typeof repository === "string"
      ? repository
      : repository && typeof repository === "object" && "url" in repository
        ? String(repository.url)
        : "";
  if (!raw) return "";
  const short = raw.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/u);
  if (short) return `https://github.com/${short[1]}`;
  return raw
    .replace(/^git\+/u, "")
    .replace(/^git:\/\//u, "https://")
    .replace(/^ssh:\/\/git@/u, "https://")
    .replace(/^git@([^:]+):/u, "https://$1/")
    .replace(/\.git$/u, "");
}

/** Finds `name` from `dir` upwards, the way Node resolves a package, but not above `root`. */
function locate(name: string, from: string, root: string): string | null {
  let dir = from;
  for (;;) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dir === root) return null;
    const up = dirname(dir);
    if (up === dir || !up.startsWith(root)) return null;
    dir = up;
  }
}

export interface InstalledOptions {
  /** Folder of the app's package.json (a workspace, e.g. `/app/gateway`). */
  readonly app: string;
  /** Highest folder with a node_modules to look in (the repository root); default `app`. */
  readonly root?: string;
}

/** The app itself (level 0) and every npm package it reaches from its dependencies. */
export function installedComponents(options: InstalledOptions): Component[] {
  const app = resolve(options.app);
  const root = resolve(options.root ?? options.app);
  const manifest = readManifest(app);
  if (!manifest) throw new Error(`No package.json in ${app}`);
  const list: Component[] = [
    {
      kind: "app",
      name: manifest.name ?? "",
      version: manifest.version ?? "",
      licence: licenceOf(manifest),
      level: 0,
      source: sourceOf(manifest.repository),
    },
  ];
  const seen = new Set<string>();
  let queue: { from: string; deps: string[] }[] = [{ from: app, deps: depsOf(manifest) }];
  for (let level = 1; queue.length; level += 1) {
    const next: typeof queue = [];
    for (const { from, deps } of queue) {
      for (const name of deps) {
        const dir = locate(name, from, root);
        if (!dir || seen.has(dir)) continue;
        seen.add(dir);
        const pkg = readManifest(dir) ?? {};
        list.push({
          kind: "npm",
          name: pkg.name ?? name,
          version: pkg.version ?? "",
          licence: licenceOf(pkg),
          level,
          source: sourceOf(pkg.repository),
        });
        next.push({ from: dir, deps: depsOf(pkg) });
      }
    }
    queue = next;
  }
  return list;
}

const depsOf = (m: Manifest) => [
  ...new Set([...Object.keys(m.dependencies ?? {}), ...Object.keys(m.optionalDependencies ?? {})]),
];

/** One entry of `.github/license-bundled.json`. */
export interface BundledEntry {
  /** The package that carries the code, as `name@version`. */
  readonly in: string;
  readonly package: string;
  readonly version: string;
  readonly license: string;
}

/** Bundled code of the installed packages: one level below its carrier, only when that version is installed. */
export function bundledComponents(
  installed: readonly Component[],
  bundled: readonly BundledEntry[],
): Component[] {
  const out: Component[] = [];
  for (const b of bundled) {
    const at = b.in.lastIndexOf("@");
    const host = b.in.slice(0, at);
    const version = b.in.slice(at + 1);
    const carrier = installed.find(
      (c) => c.kind === "npm" && c.name === host && c.version === version,
    );
    if (!carrier) continue;
    out.push({
      kind: "bundled",
      name: b.package,
      version: b.version,
      licence: b.license,
      level: (carrier.level ?? 1) + 1,
      source: `in ${b.in}`,
    });
  }
  return out;
}

/** Reads `apk list --installed`: "musl-1.2.5-r9 x86_64 {musl} (MIT) [installed]". */
export function apkFromList(text: string): Component[] {
  const out: Component[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^(\S+)-([^-\s]+-r\d+) \S+ \{[^}]*\} \(([^)]*)\)/u);
    if (!m) continue;
    out.push({ kind: "apk", name: m[1]!, version: m[2]!, licence: m[3]!.trim(), level: 2 });
  }
  return out;
}

/** The system packages of the running Alpine; empty where there is no apk. */
export function apkComponents(): Component[] {
  try {
    return apkFromList(
      execFileSync("apk", ["list", "--installed"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    return [];
  }
}

/** The Node.js that runs this. */
export const runtimeComponent = (version = process.version): Component => ({
  kind: "runtime",
  name: "node",
  version: version.replace(/^v/u, ""),
  licence: "MIT",
  level: 1,
  source: "https://github.com/nodejs/node",
});

/**
 * For `createVersionsServer({ components })`: reads the CSV the build left in the image, and the
 * one of the version before when given; null when the build brings none (an own build).
 */
export function componentsFromFile(
  path: string | URL,
  previous?: { readonly version: string; readonly path: string | URL },
): () => Promise<{
  current: Component[];
  previous?: { version: string; components: Component[] };
} | null> {
  return async () => {
    if (!existsSync(path)) return null;
    const current = componentsFromCsv(readFileSync(path, "utf8"));
    if (previous && existsSync(previous.path))
      return {
        current,
        previous: {
          version: previous.version,
          components: componentsFromCsv(readFileSync(previous.path, "utf8")),
        },
      };
    return { current };
  };
}
