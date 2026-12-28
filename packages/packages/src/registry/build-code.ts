/**
 * Builds the code of packages from source to WebAssembly, in the registry's CI: never from checked-in `.wasm`
 * files. Each package with code has `code/build.sh`; it runs in the package folder with
 *
 *   WASI_SDK  path of the WASI SDK (`scripts/wasi-sdk.sh` of this package fetches it in a fixed version)
 *   BUILD     a work folder outside the package (library sources, intermediate files)
 *   BASIS_KIT folder of the code kit (`kit/` of this package): C sources a package may compile into its module
 *
 * and must write the module named in `code.module` of the manifest; data for the module goes to `code/data/`.
 * Both are moved out of the package folder into the output folder (`<out>/<id>/…`), so the folder stays as in
 * the repository; the catalogue build puts them into the archive (`built`). The module is then checked against
 * the package ABI.
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/bauen.py.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readCatalogue } from "../catalogue.js";
import { parseManifestText } from "../manifest.js";
import { loadModule, ModuleError } from "../runner/module.js";
import { folderFiles } from "./files.js";

export const BUILD_SCRIPT = "code/build.sh";
export const DATA_FOLDER = "code/data/";

/** Package folders that bring code (`code/build.sh`). */
export const codePackages = (packagesDir: string): string[] =>
  existsSync(packagesDir)
    ? readdirSync(packagesDir)
        .filter((n) => !n.startsWith(".") && statSync(join(packagesDir, n)).isDirectory())
        .sort()
        .map((n) => join(packagesDir, n))
        .filter((d) => existsSync(join(d, BUILD_SCRIPT)))
    : [];

const manifestOf = (dir: string): Record<string, unknown> | null => {
  const f = join(dir, "manifest.yaml");
  if (!existsSync(f)) return null;
  const v = parseManifestText(readFileSync(f, "utf8")).value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
};

/** Packages with code whose version is not yet in the published catalogue. */
export function unpublished(dirs: readonly string[], catalogueJson: unknown): string[] {
  const known = new Set<string>();
  if (catalogueJson)
    for (const p of readCatalogue(catalogueJson).packages)
      for (const v of p.versions) known.add(`${p.id}@${v.version}`);
  return dirs.filter((d) => {
    const m = manifestOf(d);
    return !m || !known.has(`${String(m.id)}@${String(m.version)}`);
  });
}

/** Path of the shipped script that fetches the WASI SDK. */
export const wasiSdkScript = (): string =>
  join(dirname(fileURLToPath(import.meta.url)), "../../scripts/wasi-sdk.sh");

/** Folder of the shipped code kit (C sources, docs/guides/code-kit.md). */
export const codeKit = (): string => join(dirname(fileURLToPath(import.meta.url)), "../../kit");

/** The WASI SDK: from `WASI_SDK`, else fetched by the shipped script (fixed version, checked checksum). */
export function wasiSdk(env: Record<string, string | undefined> = process.env): string {
  if (env.WASI_SDK) return env.WASI_SDK;
  const r = spawnSync("bash", [wasiSdkScript()], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (r.status !== 0) throw new Error("the WASI SDK could not be fetched");
  return r.stdout.trim();
}

export interface CodeBuildOptions {
  wasiSdk: string;
  /** Root of the work folders (one per package). */
  work: string;
  /** Output folder: `<out>/<id>/<module>` and `<out>/<id>/code/data/…`. */
  out: string;
  /** Time limit of one build. Default 30 minutes. */
  timeoutMs?: number;
  /** Where the output of build.sh goes. Default: inherited. */
  stdio?: "inherit" | "ignore";
}

export interface CodeBuildResult {
  id: string;
  /** Size of the module in bytes, when it was built and passed the check. */
  size: number | null;
  problems: string[];
}

/** Builds one package. Problems are short English lines. */
export function buildCode(dir: string, o: CodeBuildOptions): CodeBuildResult {
  const m = manifestOf(dir);
  const id = typeof m?.id === "string" ? m.id : "";
  const code = m?.code && typeof m.code === "object" ? (m.code as Record<string, unknown>) : null;
  const module = typeof code?.module === "string" ? code.module : "";
  if (!id || !/^code\/[A-Za-z0-9_./-]+\.wasm$/.test(module) || module.includes(".."))
    return {
      id,
      size: null,
      problems: ["manifest.yaml: code.module must name a .wasm file under code/"],
    };
  const target = join(dir, module);
  const data = join(dir, DATA_FOLDER);
  rmSync(target, { force: true });
  rmSync(data, { recursive: true, force: true });
  const work = join(o.work, id);
  mkdirSync(work, { recursive: true });
  const r = spawnSync("bash", [BUILD_SCRIPT], {
    cwd: dir,
    env: { ...process.env, WASI_SDK: o.wasiSdk, BUILD: work, BASIS_KIT: codeKit() },
    stdio: o.stdio ?? "inherit",
    timeout: o.timeoutMs ?? 30 * 60_000,
  });
  if (r.error || r.status !== 0)
    return {
      id,
      size: null,
      problems: [`${BUILD_SCRIPT} ended with ${r.error ? r.error.message : r.status}`],
    };
  if (!existsSync(target))
    return { id, size: null, problems: [`${BUILD_SCRIPT} did not write ${module}`] };
  const bytes = new Uint8Array(readFileSync(target));
  const out = join(o.out, id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(dirname(join(out, module)), { recursive: true });
  renameSync(target, join(out, module));
  if (existsSync(data)) {
    mkdirSync(join(out, "code"), { recursive: true });
    renameSync(data, join(out, DATA_FOLDER));
  }
  try {
    loadModule(bytes);
  } catch (e) {
    const what =
      e instanceof ModuleError ? `${e.key} ${JSON.stringify(e.values)}` : (e as Error).message;
    return { id, size: null, problems: [`${module}: ${what}`] };
  }
  return { id, size: bytes.length, problems: [] };
}

/** Built files per package, read from an output folder of `buildCode`, for `BuildOptions.built`. */
export function builtFiles(out: string): Record<string, Array<[string, Uint8Array]>> {
  const r: Record<string, Array<[string, Uint8Array]>> = {};
  if (!existsSync(out)) return r;
  for (const id of readdirSync(out).sort()) {
    const d = join(out, id);
    if (statSync(d).isDirectory()) r[id] = folderFiles(d).map((f) => [f.path, f.read()]);
  }
  return r;
}
