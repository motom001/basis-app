/**
 * Checks a package folder of a registry before it goes into the catalogue: required files, no ready-made program
 * files, sizes, manifest (schema, id = folder, German texts), licence text, code section, made-up data only.
 * App-specific checks of content kinds come from the app (`kindChecks`).
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/pruefen.py (generic part).
 */
import { basename } from "node:path";
import { readManifest, parseManifestText, LICENCES, type Manifest } from "../manifest.js";
import type { RunnerApp } from "../ports.js";
import { readCode } from "../runner/code.js";
import { toolRightsProblems } from "../runner/tools.js";
import { packageTexts } from "../texts.js";
import { folderFiles, type FolderFile } from "./files.js";
import { builtInKindChecks, type Anchor } from "./kinds.js";

export const REQUIRED = ["manifest.yaml", "README.md", "LICENSE", "CHANGELOG.md"];
/** Ready-made program files are not allowed: code is built from source in CI. */
export const FORBIDDEN = /\.(wasm|so|dll|dylib|exe|jar|class|bin|o|a|pyc|node)$/i;
export const FILE_MAX = 2 * 1048576;
export const PACKAGE_MAX = 128 * 1048576;
/** Domains for made-up addresses (RFC 2606) and `.test`. */
export const EXAMPLE_DOMAINS = ["example.org", "example.com", "example.net"];

const EMAIL =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,10})/g;
const URL_RE =
  /(?:(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]{0,30}:\/\/(?:[^@\s/?#]{0,64}@)?|(?<![A-Za-z0-9.-])www\.)([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,10})/gi;

export const exampleDomain = (domain: string): boolean => {
  const d = domain.toLowerCase().replace(/\.$/, "");
  return d.endsWith(".test") || EXAMPLE_DOMAINS.some((b) => d === b || d.endsWith(`.${b}`));
};

/** Addresses in a text that are not under an example domain (e-mail, web address with scheme or www.). */
export function foreignAddresses(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(EMAIL)) if (!exampleDomain(m[1]!)) found.push(m[0]);
  for (const m of text.matchAll(URL_RE)) {
    const host = m[0].toLowerCase().startsWith("www.") ? `www.${m[1]}` : m[1]!;
    if (host.includes(".") && !exampleDomain(host)) found.push(m[0]);
  }
  return [...new Set(found)];
}

export interface CheckOptions {
  /** Content kinds of the app. */
  kinds?: readonly string[];
  /** Events and rights of the app, for the code section. */
  runner?: RunnerApp;
  /** Further checks of the app per content kind: kind → (file content, manifest) → problems. */
  kindChecks?: Readonly<Record<string, (content: unknown, m: Manifest) => string[]>>;
  /** Addresses allowed in contents besides example domains (e.g. the app's own website). */
  allowedHosts?: readonly string[];
  /** Anchor points of the app's UI, for tours and tips (exported by the app). */
  anchors?: readonly Anchor[];
  /** Categories of the registry; a package may only use these. */
  categories?: readonly string[];
  /** The template folder may keep its placeholders. */
  template?: boolean;
}

export interface CheckResult {
  manifest: Manifest | null;
  problems: string[];
}

const english = packageTexts("en");
/** The key, to look it up, and what is wrong in English. */
const fmt = (key: string, values: Record<string, string>) => {
  const text = english(key, values);
  return text === key && Object.keys(values).length
    ? `${key} ${JSON.stringify(values)}`
    : text === key
      ? key
      : `${key}: ${text}`;
};

/** Checks one package folder. Problems are short English lines, one per finding. */
export function checkPackage(dir: string, o: CheckOptions = {}): CheckResult {
  const problems: string[] = [];
  const files = folderFiles(dir);
  const has = (p: string) => files.some((f) => f.path === p);
  for (const r of REQUIRED) if (!has(r)) problems.push(`${r} is missing`);
  if (!files.some((f) => f.path.startsWith("tests/"))) problems.push("tests/ is missing");
  let total = 0;
  for (const f of files) {
    total += f.size;
    if (FORBIDDEN.test(f.path))
      problems.push(
        `${f.path}: ready-made program files are not allowed; code is built from source`,
      );
    if (f.size > FILE_MAX) problems.push(`${f.path}: larger than 2 MB`);
  }
  if (total > PACKAGE_MAX)
    problems.push(`package is ${(total / 1048576).toFixed(1)} MB together; at most 128 MB`);
  const mf = files.find((f) => f.path === "manifest.yaml");
  if (!mf) return { manifest: null, problems };
  const parsed = parseManifestText(Buffer.from(mf.read()).toString("utf8"));
  if (parsed.problem)
    return {
      manifest: null,
      problems: [...problems, fmt(parsed.problem.key, parsed.problem.values)],
    };
  const r = readManifest(parsed.value, o.kinds ?? []);
  problems.push(...r.problems.map((p) => `manifest.yaml: ${fmt(p.key, p.values)}`));
  const m = r.manifest;
  if (!m) return { manifest: null, problems };
  if (!o.template && m.id !== basename(dir))
    problems.push(`manifest.yaml: id "${m.id}" must be the folder name "${basename(dir)}"`);
  const licence = files.find((f) => f.path === "LICENSE");
  const lt = licence ? Buffer.from(licence.read()).toString("utf8") : "";
  if (licence && !lt.toLowerCase().includes(LICENCES[m.licence]!.toLowerCase()))
    problems.push(`LICENSE: does not match the licence "${m.licence}" of manifest.yaml`);
  if (!o.template && /<year>|<name>|<Jahr>|<Name>/.test(lt))
    problems.push("LICENSE: fill in <year> and <name>");
  if (m.code !== undefined && !m.german) {
    const c = readCode(
      m.code,
      o.runner ?? { events: {}, rights: {} },
      files.map((f) => ({ name: f.path, size: f.size })),
    );
    // The module is built in CI; its absence in the folder is fine.
    problems.push(
      ...c.problems
        .filter((p) => p.key !== "code.moduleMissing")
        .concat(toolRightsProblems((m.code as { tools?: unknown } | null)?.tools))
        .map((p) => `manifest.yaml: ${fmt(p.key, p.values)}`),
    );
    if (!has("code/build.sh"))
      problems.push("code/build.sh is missing: code is built from source in CI");
  }
  if (o.categories)
    for (const c of m.categories ?? [])
      if (!o.categories.includes(c))
        problems.push(`manifest.yaml: unknown category "${c}"; one of ${o.categories.join(", ")}`);
  const read = (path: string) => {
    const f = files.find((x) => x.path === path);
    return f ? parseManifestText(Buffer.from(f.read()).toString("utf8")) : null;
  };
  const toursFile = m.contents.tours ? read(m.contents.tours)?.value : undefined;
  const tourKeys = Array.isArray(toursFile)
    ? toursFile.map((t) => (t && typeof t === "object" ? String((t as { key?: unknown }).key) : ""))
    : [];
  // Ablago's German contents have their own format; Ablago checks them itself.
  const builtIn = m.german ? {} : builtInKindChecks(o.anchors ?? [], () => tourKeys);
  for (const [kind, path] of Object.entries(m.contents)) {
    const f = files.find((x) => x.path === path);
    if (!f) {
      problems.push(`${path} is missing (contents.${kind})`);
      continue;
    }
    const raw = Buffer.from(f.read()).toString("utf8");
    const p = parseManifestText(raw);
    if (p.problem) {
      problems.push(`${path}: ${p.problem.values.reason}`);
      continue;
    }
    const check = o.kindChecks?.[kind] ?? builtIn[kind];
    problems.push(...(check?.(p.value, m) ?? []).map((x) => `${path}: ${x}`));
  }
  problems.push(...madeUpOnly(files, m, o.allowedHosts ?? []));
  return { manifest: problems.length ? null : m, problems };
}

/** Contents and samples hold made-up data only: no addresses outside example domains. */
function madeUpOnly(files: FolderFile[], m: Manifest, allowed: readonly string[]): string[] {
  const out: string[] = [];
  const inContents = new Set(Object.values(m.contents));
  for (const f of files) {
    if (!(
      inContents.has(f.path) ||
      f.path.startsWith("contents/") ||
      f.path.startsWith("samples/")
    ))
      continue;
    if (!/\.(ya?ml|json|txt|md|csv)$/i.test(f.path)) continue;
    const found = foreignAddresses(Buffer.from(f.read()).toString("utf8")).filter(
      (a) => !allowed.some((h) => a.toLowerCase().includes(h.toLowerCase())),
    );
    if (found.length)
      out.push(
        `${f.path}: only made-up addresses (example.org, .test): ${found.slice(0, 3).join(", ")}`,
      );
  }
  return out;
}
