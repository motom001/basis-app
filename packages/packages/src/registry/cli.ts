#!/usr/bin/env node
/**
 * `basis-registry`: the registry tools on the command line, used by the reusable workflow
 * (`.github/workflows/registry.yml`) and by package authors locally.
 *
 *   basis-registry check [folder…]          check package folders (default: every folder in packages/)
 *   basis-registry build --out built [--unpublished] [folder…]   build package code from source (WASI SDK)
 *   basis-registry catalogue --out site [--built built]   build catalogue.json and the new archives
 *   basis-registry website --out site       catalogue website from site/catalogue.json
 *   basis-registry sign site/catalogue.json sign with the key in BASIS_REGISTRY_KEY
 *   basis-registry key-info key.pem         key id and fingerprint
 *   basis-registry key-change new.pub.pem   sign a new public key with the previous key (BASIS_REGISTRY_KEY)
 *   basis-registry bundle --site site --out file.zip id…   offline bundle with dependencies
 *
 * Settings come from `registry.yaml` in the working folder (see registry/template in basis-app).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { readCatalogue, type Catalogue } from "../catalogue.js";
import { buildBundle } from "./bundle-build.js";
import { buildWebsite, type ManifestView, type WebsiteFrame } from "./website.js";
import { buildCode, builtFiles, codePackages, unpublished, wasiSdk } from "./build-code.js";
import { buildCatalogue, catalogueBytes } from "./build.js";
import { checkPackage } from "./check.js";
import { keyChangeFor, keyInfo, signatureFor } from "./sign.js";
import { readAnchors, type Anchor } from "./kinds.js";
import type { RunnerApp } from "../ports.js";

/** Environment variable with the private signing key (PEM); never pass a key as an argument. */
export const KEY_VARIABLE = "BASIS_REGISTRY_KEY";

export interface RegistryConfig {
  /** Address of the registry (repository). */
  source: string;
  /** Where archives are served, absolute or relative to the catalogue. Default `archives/`. */
  archives: string;
  publisher?: string;
  /** Content kinds of the app besides the built-in ones. */
  kinds: string[];
  recommended: string[];
  noUpdate: string[];
  /** Folder with the package folders. Default `packages`. */
  packages: string;
  /** Addresses allowed in contents besides example domains. */
  allowedHosts: string[];
  /** Fixed list of categories with English and German names; empty: any category. */
  categories: Category[];
  /** Anchor points of the app's UI (file exported by the app, `anchors` in registry.yaml). */
  anchors: Anchor[];
  /**
   * Catalogue website: its title, the app's name, the rules, the path in the app that installs, the app's website
   * and manual, its logo (SVG file, relative to registry.yaml), its own head and foot (folder, relative to
   * registry.yaml), the names of the app's own content kinds and icons per package that win over the manifest's.
   */
  website: {
    title: string;
    app: string;
    rules?: string;
    installPath?: string;
    home?: string;
    manual?: string;
    logo?: string;
    frame?: string;
    kinds?: Record<string, { en: string; de: string }>;
    /** Icon (Lucide name) per package id; wins over the manifest's icon. */
    icons?: Record<string, string>;
  };
  /** Events and rights of the app for package code (`code` in registry.yaml: events and rights, key → name). */
  runner: RunnerApp;
}

export interface Category {
  key: string;
  en: string;
  de: string;
}

const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

const names = (v: unknown): Record<string, string> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x)]))
    : {};

export function readConfig(dir: string): RegistryConfig {
  const file = join(dir, "registry.yaml");
  const j = existsSync(file)
    ? ((parseYaml(readFileSync(file, "utf8")) as Record<string, unknown> | null) ?? {})
    : {};
  const str = (v: unknown, d: string) => (typeof v === "string" && v ? v : d);
  return {
    source: str(j.source, ""),
    archives: str(j.archives, "archives/"),
    ...(typeof j.publisher === "string" ? { publisher: j.publisher } : {}),
    kinds: list(j.kinds),
    recommended: list(j.recommended),
    noUpdate: list(j.no_update),
    packages: str(j.packages, "packages"),
    allowedHosts: list(j.allowed_hosts),
    categories: Array.isArray(j.categories)
      ? j.categories
          .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
          .map((c) => ({
            key: String(c.key ?? ""),
            en: String(c.en ?? c.key ?? ""),
            de: String(c.de ?? c.en ?? c.key ?? ""),
          }))
          .filter((c) => /^[a-z0-9_.-]{1,40}$/.test(c.key))
      : [],
    website: (() => {
      const w = (j.website ?? {}) as Record<string, unknown>;
      return {
        title: str(w.title, "Packages"),
        app: str(w.app, "the app"),
        ...(typeof w.rules === "string" ? { rules: w.rules } : {}),
        ...(typeof w.install_path === "string" ? { installPath: w.install_path } : {}),
        ...(typeof w.home === "string" ? { home: w.home } : {}),
        ...(typeof w.manual === "string" ? { manual: w.manual } : {}),
        ...(typeof w.logo === "string" ? { logo: w.logo } : {}),
        ...(typeof w.frame === "string" ? { frame: w.frame } : {}),
        ...(w.kinds && typeof w.kinds === "object"
          ? {
              kinds: Object.fromEntries(
                Object.entries(w.kinds as Record<string, unknown>)
                  .filter(([, v]) => !!v && typeof v === "object")
                  .map(([k, v]) => {
                    const n = v as Record<string, unknown>;
                    return [k, { en: String(n.en ?? k), de: String(n.de ?? n.en ?? k) }];
                  }),
              ),
            }
          : {}),
        ...(w.icons && typeof w.icons === "object"
          ? {
              icons: Object.fromEntries(
                Object.entries(w.icons as Record<string, unknown>)
                  .filter(([, v]) => typeof v === "string")
                  .map(([k, v]) => [k, v as string]),
              ),
            }
          : {}),
      };
    })(),
    runner: {
      events: names((j.code as Record<string, unknown> | undefined)?.events),
      rights: names((j.code as Record<string, unknown> | undefined)?.rights),
    },
    anchors: anchorsOf(dir, j.anchors),
  };
}

/**
 * The anchors of `registry.yaml`: a list, a file, or several files whose lists add up (the app's own and those of
 * shared packages, such as `@basis-app/ui/anchors.yaml`). A file name starting with `@` is looked up as a file of
 * an installed npm package.
 */
/** A file of an installed npm package (`@scope/name/file`), looked up in node_modules from `dir` upwards. */
function inNodeModules(dir: string, name: string): string {
  for (let at = resolve(dir); ; at = dirname(at)) {
    const file = join(at, "node_modules", name);
    if (existsSync(file)) return file;
    if (dirname(at) === at) throw new Error(`${name}: not found in node_modules`);
  }
}

function anchorsOf(dir: string, v: unknown): Anchor[] {
  const file = (name: string) =>
    readAnchors(
      parseYaml(
        readFileSync(name.startsWith("@") ? inNodeModules(dir, name) : resolve(dir, name), "utf8"),
      ),
    );
  if (typeof v === "string") return file(v);
  if (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string"))
    return v.flatMap((name: string) => file(name));
  return readAnchors(v);
}

/**
 * The app's own head and foot (`website.frame` in registry.yaml): `header.de.html`, `header.en.html`,
 * `footer.de.html`, `footer.en.html`, and next to them the styles and pictures they use.
 */
function readFrame(dir: string): WebsiteFrame {
  const text = (name: string) => {
    const file = join(dir, name);
    if (!existsSync(file)) throw new Error(`website.frame: ${file} is missing`);
    return readFileSync(file, "utf8");
  };
  const part = (name: string) => ({ de: text(`${name}.de.html`), en: text(`${name}.en.html`) });
  return {
    header: part("header"),
    footer: part("footer"),
    files: new Map(
      readdirSync(dir, { withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.endsWith(".html"))
        .map((f): [string, Uint8Array] => [f.name, new Uint8Array(readFileSync(join(dir, f.name)))])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
  };
}

/** Tools, settings and addresses from each package's manifest, for the catalogue website. */
export function manifestViews(dir: string): Record<string, ManifestView> {
  const views: Record<string, ManifestView> = {};
  if (!existsSync(dir)) return views;
  for (const id of readdirSync(dir).sort()) {
    const file = join(dir, id, "manifest.yaml");
    if (!existsSync(file)) continue;
    try {
      const m = (parseYaml(readFileSync(file, "utf8")) ?? {}) as Record<string, unknown>;
      const code = (m.code && typeof m.code === "object" ? m.code : {}) as Record<string, unknown>;
      const arr = (v: unknown) =>
        Array.isArray(v)
          ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
          : [];
      const settings = arr(code.settings).length ? arr(code.settings) : arr(m.settings);
      views[typeof m.id === "string" ? m.id : id] = {
        tools: arr(code.tools) as unknown as NonNullable<ManifestView["tools"]>,
        settings: settings as unknown as NonNullable<ManifestView["settings"]>,
        addresses: list(code.addresses),
        ...(typeof code.instances === "string" ? { instances: code.instances } : {}),
      };
    } catch {
      // A manifest that does not read is reported by `check`; the website goes on without it.
    }
  }
  return views;
}

export interface Io {
  cwd: string;
  env: Record<string, string | undefined>;
  out: (line: string) => void;
  err: (line: string) => void;
}

const folders = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((n) => !n.startsWith(".") && statSync(join(dir, n)).isDirectory())
        .sort()
        .map((n) => join(dir, n))
    : [];

/** Runs one command; returns the exit code. */
export function main(argv: readonly string[], io: Io): number {
  const [command, ...rest] = argv;
  const { values, positionals } = parseArgs({
    args: [...rest],
    allowPositionals: true,
    options: {
      out: { type: "string" },
      previous: { type: "string" },
      site: { type: "string" },
      app: { type: "string" },
      created: { type: "string" },
      template: { type: "boolean" },
      built: { type: "string" },
      unpublished: { type: "boolean" },
    },
  });
  const config = readConfig(io.cwd);
  const at = (p: string) => resolve(io.cwd, p);
  const key = () => {
    const pem = io.env[KEY_VARIABLE];
    if (!pem) throw new Error(`${KEY_VARIABLE} is not set`);
    return pem;
  };
  try {
    switch (command) {
      case "check": {
        const dirs = positionals.length ? positionals.map(at) : folders(at(config.packages));
        if (!dirs.length) throw new Error("no package folders found");
        let bad = 0;
        for (const d of dirs) {
          const r = checkPackage(d, {
            kinds: config.kinds,
            allowedHosts: config.allowedHosts,
            anchors: config.anchors,
            runner: config.runner,
            ...(config.categories.length
              ? { categories: config.categories.map((c) => c.key) }
              : {}),
            template: values.template === true,
          });
          if (r.problems.length) {
            bad++;
            for (const p of r.problems) io.err(`${basename(d)}: ${p}`);
          } else io.out(`${basename(d)}: ok`);
        }
        return bad ? 1 : 0;
      }
      case "build": {
        const all = codePackages(at(config.packages));
        const site = at(values.site ?? "site");
        const chosen = positionals.length
          ? positionals.map(at)
          : values.unpublished
            ? unpublished(
                all,
                existsSync(join(site, "catalogue.json"))
                  ? JSON.parse(readFileSync(join(site, "catalogue.json"), "utf8"))
                  : null,
              )
            : all;
        if (!chosen.length) {
          io.out("nothing to build");
          return 0;
        }
        const sdk = wasiSdk(io.env);
        let bad = 0;
        for (const d of chosen) {
          io.out(`building ${basename(d)}`);
          const r = buildCode(d, {
            wasiSdk: sdk,
            work: at(io.env.BUILD_ROOT ?? join(values.out ?? "built", ".work")),
            out: at(values.out ?? "built"),
          });
          for (const p of r.problems) io.err(`${basename(d)}: ${p}`);
          if (r.problems.length) bad++;
          else io.out(`${basename(d)}: ${((r.size ?? 0) / 1048576).toFixed(1)} MB`);
        }
        return bad ? 1 : 0;
      }
      case "catalogue": {
        const out = at(values.out ?? "site");
        const prevFile = values.previous ? at(values.previous) : join(out, "catalogue.json");
        let previous: Catalogue | undefined;
        if (existsSync(prevFile))
          previous = readCatalogue(JSON.parse(readFileSync(prevFile, "utf8")));
        if (!config.source) throw new Error("registry.yaml: source is missing");
        const r = buildCatalogue({
          packagesDir: at(config.packages),
          ...(previous ? { previous } : {}),
          archiveBase: config.archives,
          source: config.source,
          ...(config.publisher ? { publisher: config.publisher } : {}),
          recommended: config.recommended,
          noUpdate: config.noUpdate,
          kinds: config.kinds,
          allowedHosts: config.allowedHosts,
          anchors: config.anchors,
          runner: config.runner,
          ...(config.categories.length ? { categories: config.categories.map((c) => c.key) } : {}),
          ...(values.created ? { created: values.created } : {}),
          built: builtFiles(at(values.built ?? "built")),
          published: (name) => {
            const p = join(out, config.archives, name);
            return !/^[a-z]+:/i.test(config.archives) && existsSync(p)
              ? new Uint8Array(readFileSync(p))
              : null;
          },
        });
        for (const p of r.problems) io.err(p);
        if (r.problems.length) return 1;
        mkdirSync(out, { recursive: true });
        writeFileSync(join(out, "catalogue.json"), catalogueBytes(r.catalogue));
        if (!/^[a-z]+:/i.test(config.archives) && !config.archives.startsWith("/")) {
          const dir = join(out, config.archives);
          mkdirSync(dir, { recursive: true });
          for (const [name, data] of r.all) writeFileSync(join(dir, name), data);
        } else {
          // Archives are served elsewhere (e.g. releases): only the new ones are written, for upload.
          const dir = join(out, "new-archives");
          mkdirSync(dir, { recursive: true });
          for (const [name, data] of r.archives) writeFileSync(join(dir, name), data);
        }
        // The public key and an ordered key change are kept in the registry and published with it.
        for (const f of ["catalogue.key", "catalogue.key.sig"])
          if (existsSync(at(f))) writeFileSync(join(out, f), readFileSync(at(f)));
        io.out(
          `catalogue: ${r.catalogue.packages.length} packages, ${r.archives.size} new archives`,
        );
        return 0;
      }
      case "website": {
        const out = at(values.out ?? "site");
        const files = buildWebsite({
          catalogue: new Uint8Array(readFileSync(join(out, "catalogue.json"))),
          title: config.website.title,
          app: config.website.app,
          ...(config.source ? { registryUrl: config.source } : {}),
          ...(config.website.rules ? { rulesUrl: config.website.rules } : {}),
          ...(config.website.installPath ? { installPath: config.website.installPath } : {}),
          ...(config.website.home ? { homeUrl: config.website.home } : {}),
          ...(config.website.manual ? { manualUrl: config.website.manual } : {}),
          ...(config.website.logo && existsSync(at(config.website.logo))
            ? { logo: readFileSync(at(config.website.logo), "utf8") }
            : {}),
          ...(config.website.frame ? { frame: readFrame(at(config.website.frame)) } : {}),
          ...(config.website.kinds ? { kinds: config.website.kinds } : {}),
          ...(config.website.icons ? { icons: config.website.icons } : {}),
          manifests: manifestViews(at(config.packages)),
          categories: config.categories,
        });
        for (const [p, c] of files) {
          mkdirSync(dirname(join(out, p)), { recursive: true });
          writeFileSync(join(out, p), c);
        }
        io.out(`website: ${files.size} files`);
        return 0;
      }
      case "sign": {
        const file = at(positionals[0] ?? "site/catalogue.json");
        const target = join(dirname(file), basename(file).replace(/\.json$/, "") + ".sig");
        writeFileSync(target, signatureFor(new Uint8Array(readFileSync(file)), key()));
        io.out(`signed: ${basename(target)} (key ${keyInfo(key()).id})`);
        return 0;
      }
      case "key-info": {
        const file = positionals[0];
        const k = keyInfo(file ? readFileSync(at(file), "utf8") : key());
        io.out(`key id: ${k.id}`);
        io.out(`fingerprint: ${k.fingerprint}`);
        return 0;
      }
      case "key-change": {
        const file = positionals[0];
        if (!file) throw new Error("name the new public key (PEM)");
        const out = at(values.out ?? "site/catalogue.key.sig");
        writeFileSync(out, keyChangeFor(readFileSync(at(file), "utf8"), key()));
        io.out(`key change signed: ${basename(out)}`);
        return 0;
      }
      case "bundle": {
        const site = at(values.site ?? "site");
        if (!positionals.length) throw new Error("name at least one package");
        const data = buildBundle({
          catalogue: new Uint8Array(readFileSync(join(site, "catalogue.json"))),
          signature: new Uint8Array(readFileSync(join(site, "catalogue.sig"))),
          archive: (name) => {
            for (const d of [join(site, config.archives), join(site, "new-archives")]) {
              const p = join(d, name);
              if (existsSync(p)) return new Uint8Array(readFileSync(p));
            }
            return null;
          },
          ids: positionals,
          app: values.app ?? null,
          ...(values.created ? { created: values.created } : {}),
        });
        const out = at(values.out ?? "bundle.zip");
        writeFileSync(out, data);
        io.out(`bundle: ${basename(out)} (${(data.length / 1048576).toFixed(1)} MB)`);
        return 0;
      }
      default:
        io.err("usage: basis-registry check|catalogue|sign|key-info|key-change|bundle");
        return 2;
    }
  } catch (e) {
    io.err((e as Error).message);
    return 1;
  }
}

const started = (() => {
  try {
    return (
      !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
    );
  } catch {
    return false;
  }
})();
if (started)
  process.exitCode = main(process.argv.slice(2), {
    cwd: process.cwd(),
    env: process.env,
    out: (l) => console.log(l),
    err: (l) => console.error(l),
  });
