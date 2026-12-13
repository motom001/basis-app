#!/usr/bin/env node
// Licence check and licence overview for a Node repository of the family (docs/guides/licenses.md).
//
//   node scripts/licenses.mjs [--lock package-lock.json] [--exceptions .github/license-exceptions.json]
//                             [--allow "MIT, ISC, …"] [--overview LICENSES.md] [--summary <file>]
//                             [--module <workspace name>] [--bundled .github/license-bundled.json]
//
// Reads package-lock.json, so nothing needs to be installed. Every package in it (runtime and build) must
// carry a licence from the allowed list, or an SPDX expression that the list satisfies ("MIT OR GPL-3.0"
// passes, "MIT AND GPL-3.0" does not). A package that does not fit may be excepted in the exceptions file,
// with the licence it declares and a reason; when the declared licence changes, the exception no longer
// matches and the check fails again, so someone looks again.
//
// Code that a package bundles into its own files does not show in the lockfile; list it in
// .github/license-bundled.json (see addBundled), so it is checked and appears in the overview too.
//
// --overview writes the licence overview as Markdown: which licences, in which module, through which
// direct dependency, runtime or build only. --module limits both to what one module (a workspace, by its
// package name) ships at runtime, for the overview attached to its release. --summary appends a short version (for $GITHUB_STEP_SUMMARY).
// Exit code 1 when a package does not fit, 2 when the input is broken.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Licences compatible with Apache-2.0 for code we ship or build with, and why. */
export const LICENSES = {
  "Apache-2.0": "Same licence as our code.",
  MIT: "Permissive; keep the copyright notice.",
  "MIT-0": "Permissive, not even attribution required.",
  ISC: "Permissive, functionally the same as MIT.",
  "0BSD": "Permissive, no conditions.",
  "BSD-2-Clause": "Permissive; keep the copyright notice.",
  "BSD-3-Clause":
    "Permissive; keep the copyright notice, do not use the authors' names for promotion.",
  "BlueOak-1.0.0": "Permissive, with an explicit patent licence.",
  "CC0-1.0": "Public domain dedication.",
  Unlicense: "Public domain dedication.",
  Zlib: "Permissive; do not misrepresent the origin.",
  "Python-2.0": "Permissive (PSF licence), used by a few JavaScript ports of Python code.",
  "PSF-2.0": "Permissive (PSF licence).",
  "CC-BY-3.0": "Data only (for example browser tables); attribution.",
  "CC-BY-4.0": "Data only (for example browser tables); attribution.",
  "MPL-2.0":
    "Weak copyleft per file: fine as an unmodified dependency; changes to its own files would have to be published under MPL-2.0.",
};

export const DEFAULT_ALLOW = Object.keys(LICENSES);

/** Parses an SPDX expression into a tree; null when it cannot be read. */
export function parseSpdx(text) {
  const tokens = String(text ?? "")
    .replace(/[()]/g, (p) => ` ${p} `)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let i = 0;
  const peek = () => tokens[i];
  function primary() {
    const t = tokens[i++];
    if (t === undefined) throw new Error("end");
    if (t === "(") {
      const e = or();
      if (tokens[i++] !== ")") throw new Error(")");
      return e;
    }
    if (/^(AND|OR|WITH|\))$/i.test(t)) throw new Error(t);
    let node = { license: t.replace(/\+$/, "") };
    if (peek()?.toUpperCase() === "WITH") {
      i++;
      node = { license: node.license, exception: tokens[i++] };
    }
    return node;
  }
  function and() {
    let left = primary();
    while (peek()?.toUpperCase() === "AND") {
      i++;
      left = { and: [left, primary()] };
    }
    return left;
  }
  function or() {
    let left = and();
    while (peek()?.toUpperCase() === "OR") {
      i++;
      left = { or: [left, and()] };
    }
    return left;
  }
  try {
    if (tokens.length === 0) return null;
    const tree = or();
    return i === tokens.length ? tree : null;
  } catch {
    return null;
  }
}

/** True when the expression can be used with only allowed licences. */
export function satisfies(expression, allow) {
  const allowed = new Set(allow.map((l) => l.toLowerCase()));
  const tree = parseSpdx(expression);
  if (!tree) return false;
  const ok = (n) =>
    n.or
      ? n.or.some(ok)
      : n.and
        ? n.and.every(ok)
        : !n.exception && allowed.has(n.license.toLowerCase());
  return ok(tree);
}

/** Name of the package at a lockfile location ("node_modules/a/node_modules/@s/b" → "@s/b"). */
function nameAt(location, entry) {
  if (entry.name) return entry.name;
  const at = location.lastIndexOf("node_modules/");
  return location.slice(at + "node_modules/".length);
}

/** Finds where `name` resolves from `from`, the way Node does: own node_modules, then upwards. */
function resolve(packages, from, name) {
  let dir = from;
  for (;;) {
    const candidate = dir ? `${dir}/node_modules/${name}` : `node_modules/${name}`;
    const entry = packages[candidate];
    if (entry) return entry.link ? entry.resolved : candidate;
    if (!dir) return null;
    const up = dir.lastIndexOf("/node_modules/");
    dir = up >= 0 ? dir.slice(0, up) : "";
  }
}

/**
 * Reads a package-lock.json (version 2 or 3) into a list of third-party packages, each with its
 * licence and the modules (workspaces, or the root) that need it, through which direct dependency,
 * and whether at runtime or only to build and test.
 */
export function analyse(lock) {
  const packages = lock.packages;
  if (!packages || typeof packages !== "object")
    throw new Error("package-lock.json has no packages section (lockfileVersion 2 or 3 needed)");
  const modules = Object.entries(packages)
    .filter(([location, entry]) => !location.includes("node_modules/") && !entry.link)
    .map(([location, entry]) => ({ location, name: entry.name ?? (location || "(root)") }));

  const found = new Map();
  for (const [location, entry] of Object.entries(packages)) {
    if (!location.includes("node_modules/") || entry.link) continue;
    found.set(location, {
      location,
      name: nameAt(location, entry),
      version: entry.version ?? "",
      license: typeof entry.license === "string" ? entry.license : "",
      usedBy: new Map(),
      requiredBy: new Set(),
    });
  }
  // Workspace packages appear under node_modules as links; they are our own code, not third party.
  const own = new Set(modules.map((m) => m.location));

  for (const mod of modules) {
    const entry = packages[mod.location];
    const roots = [
      ...Object.keys(entry.dependencies ?? {}).map((n) => [n, "runtime"]),
      ...Object.keys(entry.optionalDependencies ?? {}).map((n) => [n, "runtime"]),
      ...Object.keys(entry.peerDependencies ?? {}).map((n) => [n, "runtime"]),
      ...Object.keys(entry.devDependencies ?? {}).map((n) => [n, "build"]),
    ];
    for (const [direct, scope] of roots) {
      const start = resolve(packages, mod.location, direct);
      if (!start) continue;
      found.get(start)?.requiredBy.add(mod.name);
      // Another module of the repository (a workspace) is our own code: not listed, but what it
      // needs at runtime is needed by this module too.
      const seen = new Set();
      const queue = [start];
      while (queue.length) {
        const at = queue.shift();
        if (seen.has(at) || at === mod.location) continue;
        seen.add(at);
        const pkg = found.get(at);
        if (!pkg && !own.has(at)) continue;
        if (pkg) {
          const use = pkg.usedBy.get(mod.name) ?? { via: new Set(), runtime: false };
          use.via.add(direct);
          if (scope === "runtime") use.runtime = true;
          pkg.usedBy.set(mod.name, use);
        }
        const e = packages[at];
        const parent = pkg ? pkg.name : (e.name ?? at);
        for (const n of [
          ...Object.keys(e.dependencies ?? {}),
          ...Object.keys(e.optionalDependencies ?? {}),
          ...Object.keys(e.peerDependencies ?? {}),
        ]) {
          const next = resolve(packages, at, n);
          if (next && found.has(next)) found.get(next).requiredBy.add(parent);
          if (next && !seen.has(next)) queue.push(next);
        }
      }
    }
  }
  return {
    modules: modules.map((m) => m.name),
    packages: [...found.values()].sort((a, b) =>
      a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name),
    ),
  };
}

/**
 * Adds code that a package bundles into its own files (so the lockfile does not show it) from the
 * list in `.github/license-bundled.json`: each entry names the bundling package as `name@version`, and
 * the bundled package, version and licence. The bundled package counts for the same modules as the
 * package that carries it. Returns problems: an entry whose carrier is not in the lockfile at that
 * version is out of date, so someone looks at the new version's bundle again.
 */
export function addBundled(result, bundled = []) {
  const problems = [];
  for (const b of bundled) {
    if (!b.in || !b.package || !b.version || typeof b.license !== "string") {
      problems.push({
        kind: "bundled",
        message: `Bundled entry needs in, package, version and license: ${JSON.stringify(b)}`,
      });
      continue;
    }
    const at = b.in.lastIndexOf("@");
    const [host, hostVersion] = [b.in.slice(0, at), b.in.slice(at + 1)];
    const carriers = result.packages.filter((p) => p.name === host && !p.bundledIn);
    const carrier = carriers.find((p) => p.version === hostVersion);
    if (!carrier) {
      if (carriers.length)
        problems.push({
          kind: "bundled",
          message: `${b.package} is listed as bundled in ${b.in}, but the lockfile has ${host}@${carriers.map((p) => p.version).join(", ")}. Look at what the new version bundles and update .github/license-bundled.json.`,
        });
      continue;
    }
    result.packages.push({
      location: `${carrier.location}#${b.package}`,
      name: b.package,
      version: b.version,
      license: b.license,
      bundledIn: b.in,
      usedBy: new Map(
        [...carrier.usedBy].map(([m, u]) => [m, { via: new Set(u.via), runtime: u.runtime }]),
      ),
      requiredBy: new Set([`${host} (bundled)`]),
    });
  }
  result.packages.sort((a, b) =>
    a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name),
  );
  return problems;
}

/** Checks every package against the allowed licences and the exceptions. */
export function check(result, allow, exceptions = []) {
  const problems = [];
  const used = new Set();
  for (const e of exceptions) {
    if (!e.package || typeof e.license !== "string" || !e.reason)
      problems.push({
        kind: "exception",
        message: `Exception needs package, license and reason: ${JSON.stringify(e)}`,
      });
  }
  for (const pkg of result.packages) {
    if (satisfies(pkg.license, allow)) continue;
    const exception = exceptions.find(
      (e) =>
        (e.package === pkg.name || e.package === `${pkg.name}@${pkg.version}`) &&
        e.license === pkg.license,
    );
    if (exception) {
      used.add(exception);
      pkg.exception = exception.reason;
      continue;
    }
    problems.push({
      kind: "package",
      package: pkg,
      message: `${pkg.name}@${pkg.version}: licence "${pkg.license || "none declared"}" is not on the allowed list (needed by ${[...pkg.usedBy.keys()].join(", ") || "nothing"}).`,
    });
  }
  const unused = exceptions.filter((e) => e.package && e.reason && !used.has(e));
  return { problems, unused };
}

const scopeOf = (pkg) => ([...pkg.usedBy.values()].some((u) => u.runtime) ? "runtime" : "build");

/** The licence overview as Markdown. */
export function overview(result, { title = "Licences of the dependencies", date } = {}) {
  const byLicense = new Map();
  for (const pkg of result.packages) {
    const key = pkg.license || "(none declared)";
    if (!byLicense.has(key)) byLicense.set(key, []);
    byLicense.get(key).push(pkg);
  }
  const licenses = [...byLicense.keys()].sort(
    (a, b) => byLicense.get(b).length - byLicense.get(a).length || a.localeCompare(b),
  );
  const why = (license) =>
    LICENSES[license] ??
    (byLicense.get(license).every((p) => p.exception)
      ? `Excepted: ${byLicense.get(license)[0].exception}`
      : "Not on the allowed list.");
  const lines = [
    `# ${title}`,
    "",
    `Generated from \`package-lock.json\`${date ? ` on ${date}` : ""}: ${result.packages.length} third-party packages. ` +
      'Our own code is Apache-2.0. "Runtime" means the package is installed with the module and runs with it; ' +
      '"build" means it is only needed to build or test it and is not shipped.',
    "",
    "## Licences",
    "",
    "| Licence | Runtime | Build only | Why it fits Apache-2.0 |",
    "| --- | ---: | ---: | --- |",
  ];
  for (const license of licenses) {
    const list = byLicense.get(license);
    const runtime = list.filter((p) => scopeOf(p) === "runtime").length;
    lines.push(`| ${license} | ${runtime} | ${list.length - runtime} | ${why(license)} |`);
  }
  lines.push("", "## Modules", "");
  lines.push("| Module | Runtime packages | Their licences |", "| --- | ---: | --- |");
  for (const mod of result.modules) {
    const runtime = result.packages.filter((p) => p.usedBy.get(mod)?.runtime);
    const counts = new Map();
    for (const p of runtime)
      counts.set(p.license || "(none)", (counts.get(p.license || "(none)") ?? 0) + 1);
    const text = [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([l, n]) => `${l} (${n})`)
      .join(", ");
    lines.push(`| ${mod} | ${runtime.length} | ${text || "none"} |`);
  }
  lines.push("", "## Packages by licence", "");
  for (const license of licenses) {
    lines.push(
      `### ${license}`,
      "",
      "| Package | Version | Scope | Required by | Module (through its direct dependency) |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const pkg of byLicense.get(license)) {
      const usedBy = [...pkg.usedBy]
        .map(([mod, u]) => `${mod} (${[...u.via].sort().join(", ")}${u.runtime ? "" : ", build"})`)
        .join("; ");
      const parents = [...pkg.requiredBy].sort().join(", ");
      lines.push(
        `| ${pkg.name} | ${pkg.version} | ${scopeOf(pkg)} | ${parents || "–"} | ${usedBy || "not reached"} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error(`Unknown argument: ${a}`);
    out[a.slice(2)] = argv[++i];
  }
  return out;
}

function main() {
  const opts = args(process.argv.slice(2));
  const lockFile = opts.lock ?? "package-lock.json";
  const exceptionsFile = opts.exceptions ?? ".github/license-exceptions.json";
  const allow = opts.allow ? opts.allow.split(/[\s,]+/).filter(Boolean) : DEFAULT_ALLOW;
  const result = analyse(JSON.parse(readFileSync(lockFile, "utf8")));
  const bundledFile = opts.bundled ?? ".github/license-bundled.json";
  const bundled = existsSync(bundledFile) ? JSON.parse(readFileSync(bundledFile, "utf8")) : [];
  const bundledProblems = addBundled(result, bundled);
  if (opts.module) {
    if (!result.modules.includes(opts.module))
      throw new Error(`No module ${opts.module} in ${lockFile}`);
    result.modules = [opts.module];
    result.packages = result.packages.filter((p) => p.usedBy.get(opts.module)?.runtime);
    for (const p of result.packages) p.usedBy = new Map([[opts.module, p.usedBy.get(opts.module)]]);
  }
  const exceptions = existsSync(exceptionsFile)
    ? JSON.parse(readFileSync(exceptionsFile, "utf8"))
    : [];
  const checked = check(result, allow, exceptions);
  const problems = [...bundledProblems, ...checked.problems];
  const unused = checked.unused;
  const date = new Date().toISOString().slice(0, 10);
  if (opts.overview) writeFileSync(opts.overview, overview(result, { date }) + "\n");
  const ci = process.env.GITHUB_ACTIONS === "true";
  for (const p of problems)
    console.log(ci ? `::error title=Licence::${p.message}` : `✗ ${p.message}`);
  for (const e of unused)
    console.log(
      `${ci ? "::notice title=Licence::" : ""}Exception for ${e.package} is no longer needed; remove it.`,
    );
  const counts = new Map();
  for (const p of result.packages)
    counts.set(p.license || "(none)", (counts.get(p.license || "(none)") ?? 0) + 1);
  const line = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([l, n]) => `${l} ${n}`)
    .join(", ");
  console.log(`${result.packages.length} packages checked: ${line}.`);
  if (opts.summary) {
    const full = overview(result, { date }).split("\n## Packages by licence")[0];
    appendFileSync(
      opts.summary,
      `${full}\n\n${problems.length ? `**${problems.length} problem(s):**\n\n${problems.map((p) => `- ${p.message}`).join("\n")}` : "All licences fit Apache-2.0."}\n`,
    );
  }
  if (problems.length === 0) console.log("All licences fit Apache-2.0.");
  process.exit(problems.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
