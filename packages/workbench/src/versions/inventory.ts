/**
 * The component list of a build, made while the image is built (#67): what is really installed,
 * not what a lockfile promises. The Dockerfile runs the command `basis-components` in the final
 * stage and keeps the CSV in the image; the Versions page reads it with `componentsFromFile`.
 *
 * - npm: every package the app reaches from its `dependencies`, resolved like Node does, with its
 *   level (1 = named by the app, 2 and more = brought along).
 * - bundled: code another package carries inside its own files (`.github/license-bundled.json`).
 * - apk: the system packages of an Alpine image, from apk's own database.
 * - runtime: the Node.js that runs the app.
 *
 * Each entry names what needs it (`requiredBy`), so the page can show why it is there.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { APP_REF, componentRef, componentsFromCsv, IMAGE_REF, type Component } from "./versions.js";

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

/**
 * The app itself (level 0) and every npm package it reaches from its dependencies. A version that
 * lies in several folders is listed once, with everything that needs it.
 */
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
  const neededBy = new Map<string, Set<string>>();
  let queue: { from: string; ref: string; deps: string[] }[] = [
    { from: app, ref: APP_REF, deps: depsOf(manifest) },
  ];
  for (let level = 1; queue.length; level += 1) {
    const next: typeof queue = [];
    for (const { from, ref: parent, deps } of queue) {
      for (const name of deps) {
        const dir = locate(name, from, root);
        if (!dir) continue;
        const pkg = readManifest(dir) ?? {};
        const found: Component = {
          kind: "npm",
          name: pkg.name ?? name,
          version: pkg.version ?? "",
          licence: licenceOf(pkg),
          level,
          source: sourceOf(pkg.repository),
        };
        const ref = componentRef(found);
        const parents = neededBy.get(ref);
        if (parents) parents.add(parent);
        else {
          neededBy.set(ref, new Set([parent]));
          list.push(found);
        }
        if (seen.has(dir)) continue;
        seen.add(dir);
        next.push({ from: dir, ref, deps: depsOf(pkg) });
      }
    }
    queue = next;
  }
  return list.map((c) => {
    const parents = neededBy.get(componentRef(c));
    return parents ? { ...c, requiredBy: [...parents] } : c;
  });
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
      requiredBy: [componentRef(carrier)],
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

/** "so:libc.musl-x86_64.so.1=1", "busybox>1.36" or "tool@edge" without version and repository. */
const apkName = (word: string) => word.replace(/(?<=.)[=<>~@].*$/u, "");

/**
 * Reads apk's database of installed packages: a block of `letter:value` lines per package. `world`
 * is `/etc/apk/world`, the packages the image names itself. A package is there because another one
 * depends on it (`D`), because it joins others on its own (`i`, install_if), or because of `world`.
 */
export function apkFromDatabase(text: string, world = ""): Component[] {
  const words = (value: string | undefined) => (value ?? "").split(/\s+/u).filter(Boolean);
  const blocks = text
    .split(/\n\s*\n/u)
    .map((block) => {
      const fields = new Map<string, string>();
      for (const line of block.split("\n"))
        if (/^[A-Za-z]:/u.test(line) && !fields.has(line[0]!)) fields.set(line[0]!, line.slice(2));
      return fields;
    })
    .filter((fields) => fields.get("P") && fields.get("V"));
  const refOf = (fields: Map<string, string>) =>
    componentRef({ kind: "apk", name: fields.get("P")!, version: fields.get("V")! });

  const packages = new Map(blocks.map((fields) => [fields.get("P")!, refOf(fields)]));
  const providers = new Map<string, string[]>();
  for (const fields of blocks)
    for (const word of words(fields.get("p"))) {
      const name = apkName(word);
      providers.set(name, [...(providers.get(name) ?? []), refOf(fields)]);
    }
  /** The installed packages a list of dependencies means; "!name" is a conflict. */
  const meant = (list: readonly string[]) =>
    list
      .filter((word) => !word.startsWith("!"))
      .flatMap((word) => {
        const name = apkName(word);
        const own = packages.get(name);
        return own ? [own] : (providers.get(name) ?? []);
      });

  const neededBy = new Map<string, Set<string>>();
  const need = (ref: string, parent: string) => {
    if (ref !== parent) neededBy.set(ref, (neededBy.get(ref) ?? new Set()).add(parent));
  };
  const named = new Set(meant(words(world)));
  for (const ref of named) need(ref, IMAGE_REF);
  for (const fields of blocks) {
    const ref = refOf(fields);
    for (const child of meant(words(fields.get("D")))) need(child, ref);
    for (const parent of meant(words(fields.get("i")))) need(ref, parent);
  }
  return blocks.map((fields) => {
    const ref = refOf(fields);
    const [source, origin, commit] = ["U", "o", "c"].map((letter) => fields.get(letter)?.trim());
    const parents = neededBy.get(ref);
    return {
      kind: "apk",
      name: fields.get("P")!,
      version: fields.get("V")!,
      licence: (fields.get("L") ?? "").trim(),
      level: named.has(ref) ? 1 : 2,
      ...(source ? { source } : {}),
      ...(origin ? { origin } : {}),
      ...(commit ? { commit } : {}),
      ...(parents ? { requiredBy: [...parents] } : {}),
    };
  });
}

/** Where apk keeps its database; newer Alpine versions keep it under /usr. */
const APK_DATABASES = ["/lib/apk/db/installed", "/usr/lib/apk/db/installed"];

/** The system packages of the running Alpine; empty where there is no apk. */
export function apkComponents(): Component[] {
  const database = APK_DATABASES.find((path) => existsSync(path));
  if (database) {
    const world = "/etc/apk/world";
    const found = apkFromDatabase(
      readFileSync(database, "utf8"),
      existsSync(world) ? readFileSync(world, "utf8") : "",
    );
    if (found.length) return found;
  }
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
  requiredBy: [IMAGE_REF],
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
