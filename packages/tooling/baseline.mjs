#!/usr/bin/env node
/**
 * Baseline of existing findings (#362), so a stricter shared configuration can start in a repository that
 * already exists: old findings are listed in `.github/findings-baseline.json`, new code is fully strict, and
 * the count may never rise. From Ablago (motom001/dms): lint-bestand.json, ausnahmen-zaehlen.mjs.
 *
 *   basis-baseline check [oxlint] [knip] [--base <git ref>] [--report <file>]
 *   basis-baseline write [oxlint] [knip]
 *
 * Without a tool: `write` takes oxlint, `check` every tool the baseline lists. `--report` reads the tool's JSON
 * output from a file instead of running it (one tool only). `--base` also compares the counts with an earlier
 * commit; the shared CI does that with the target branch.
 *
 * `check` fails on
 *   - a finding the baseline does not list,
 *   - a listed finding that is gone (`write` takes it out, in the same pull request),
 *   - a rule whose count rose since the base. Entries may move to another file. A rule that starts or gets
 *     stricter needs its reason under "raised", new in the same pull request.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BASELINE_FILE = ".github/findings-baseline.json";
const GUIDE = 'docs/guides/ci.md of basis-app, "Baseline of existing findings"';

/** What knip finds and the baseline may list, by name. Everything else (files, packages) is fixed at once. */
const KNIP_LISTED = ["exports", "types", "enumMembers", "namespaceMembers", "duplicates"];
const KNIP_TEXT = {
  files: "File is used nowhere",
  dependencies: "Package is not used",
  devDependencies: "Development package is not used",
  optionalPeerDependencies: "Optional peer package is used, but only listed as optional",
  unlisted: "Package is used, but missing in package.json",
  binaries: "Program is called, but no package brings it",
  unresolved: "Import leads nowhere",
  exports: "Export is used nowhere",
  types: "Exported type is used nowhere",
  enumMembers: "Enum member is used nowhere",
  namespaceMembers: "Namespace member is used nowhere",
  duplicates: "Same value exported under several names",
};

/**
 * A finding: `rule` is what the baseline counts by (null: may never be listed), `file` with forward slashes.
 * @typedef {{ file: string, rule: string | null, line?: number, message: string }} Finding
 */

/** Findings of `oxlint --format json`. One without a rule (a syntax error) can never be listed. */
export function oxlintFindings(report) {
  return report.diagnostics.map((d) => ({
    file: d.filename.replaceAll("\\", "/"),
    // "eslint(no-var)" becomes "eslint/no-var", the name the configuration uses.
    rule: d.code ? d.code.replace(/^([^()]+)\(([^()]+)\)$/u, "$1/$2") : null,
    line: d.labels?.[0]?.span?.line,
    message: d.message,
  }));
}

/** Findings of `knip --reporter json`. The name is part of the rule, so one export cannot replace another. */
export function knipFindings(report) {
  const found = [];
  for (const issue of report.issues)
    for (const [kind, values] of Object.entries(issue)) {
      if (!Array.isArray(values)) continue;
      for (const value of values) {
        const names = Array.isArray(value) ? value : [value];
        const name = names.map((n) => n.name).join(" = ");
        found.push({
          file: issue.file,
          rule: KNIP_LISTED.includes(kind) ? `${kind}:${name}` : null,
          line: names[0]?.line,
          message: `${KNIP_TEXT[kind] ?? kind}: ${name}`,
        });
      }
    }
  return found;
}

const TOOLS = {
  oxlint: { args: ["--format", "json", "."], findings: oxlintFindings },
  knip: { args: ["--reporter", "json", "--no-progress"], findings: knipFindings },
};

/** Findings as the baseline lists them: file → rule → count, sorted. */
export function baselineOf(findings) {
  const files = new Map();
  for (const { file, rule } of findings) {
    if (rule === null) continue;
    if (!files.has(file)) files.set(file, new Map());
    const rules = files.get(file);
    rules.set(rule, (rules.get(rule) ?? 0) + 1);
  }
  const sorted = (map) => [...map].sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(
    sorted(files).map(([file, rules]) => [file, Object.fromEntries(sorted(rules))]),
  );
}

/** What the baseline does not list (`added`), and what it lists but nobody finds any more (`gone`). */
export function compare(findings, listed) {
  const now = baselineOf(findings);
  // Which of three equal findings is the new one cannot be told, so all of them are shown.
  const added = findings.filter(
    (f) => f.rule === null || now[f.file][f.rule] > (listed[f.file]?.[f.rule] ?? 0),
  );
  const gone = [];
  for (const [file, rules] of Object.entries(listed))
    for (const [rule, count] of Object.entries(rules)) {
      const left = now[file]?.[rule] ?? 0;
      if (left < count) gone.push({ file, rule, count: count - left });
    }
  return { added, gone };
}

/** Count per rule over all files; knip's names count under their kind. */
export function countRules(listed) {
  const counts = new Map();
  for (const rules of Object.values(listed))
    for (const [rule, count] of Object.entries(rules)) {
      const key = rule.split(":")[0];
      counts.set(key, (counts.get(key) ?? 0) + count);
    }
  return Object.fromEntries(counts);
}

/** Rules whose count rose from `before` to `now` without a new reason under "raised". */
export function risen(tool, before, now) {
  // The first baseline of a tool is the starting point.
  if (!before?.[tool]) return [];
  const old = countRules(before[tool]);
  return Object.entries(countRules(now[tool] ?? {}))
    .filter(([rule, count]) => count > (old[rule] ?? 0))
    .filter(([rule]) => {
      const reason = now.raised?.[`${tool} ${rule}`];
      return !reason?.trim() || reason === before.raised?.[`${tool} ${rule}`];
    })
    .map(([rule, count]) => ({ rule, before: old[rule] ?? 0, now: count }));
}

function readBaseline() {
  try {
    return JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  } catch (error) {
    // No file: nothing is listed. A broken one has to fail.
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function run(tool) {
  const result = spawnSync("npx", ["--no-install", tool, ...TOOLS[tool].args], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    shell: process.platform === "win32",
  });
  // Both tools end with 1 when they find something; the report is on stdout all the same.
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`${tool} gave no report.\n${result.stderr || result.error || result.stdout}`);
  }
}

function atBase(ref) {
  // An unknown commit has to fail: without the comparison the count could rise unseen.
  execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  const file = spawnSync("git", ["show", `${ref}:${BASELINE_FILE}`], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return file.status === 0 ? JSON.parse(file.stdout) : null;
}

/** An error at its line: as an annotation in GitHub Actions, else as text. */
function complain({ file, line, message }, title) {
  if (process.env.GITHUB_ACTIONS) {
    const data = (s) =>
      String(s).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    const property = (s) => data(s).replaceAll(":", "%3A").replaceAll(",", "%2C");
    const at = line ? `,line=${line}` : "";
    console.log(`::error file=${property(file)}${at},title=${property(title)}::${data(message)}`);
  } else console.log(`${file}${line ? `:${line}` : ""}  ${title}: ${message}`);
}

function main(args) {
  const [command, ...rest] = args;
  const tools = [];
  let base;
  let report;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--base") base = rest[++i];
    else if (rest[i] === "--report") report = rest[++i];
    else if (Object.hasOwn(TOOLS, rest[i])) tools.push(rest[i]);
    else throw new Error(`Unknown argument: ${rest[i]}`);
  }
  if (command !== "check" && command !== "write")
    throw new Error(
      "Usage: basis-baseline check|write [oxlint] [knip] [--base ref] [--report file]",
    );
  const listed = readBaseline();
  if (tools.length === 0)
    tools.push(...(command === "write" ? ["oxlint"] : Object.keys(TOOLS).filter((t) => listed[t])));
  if (report && tools.length !== 1) throw new Error("--report needs exactly one tool.");

  const before = base ? atBase(base) : null;
  let failed = false;
  for (const tool of tools) {
    const findings = TOOLS[tool].findings(
      report ? JSON.parse(readFileSync(report, "utf8")) : run(tool),
    );
    if (command === "write") {
      listed[tool] = baselineOf(findings);
      for (const f of findings.filter((x) => x.rule === null)) {
        complain(f, `${tool}, cannot be listed`);
        failed = true;
      }
      continue;
    }
    const { added, gone } = compare(findings, listed[tool] ?? {});
    for (const f of added) complain(f, f.rule ? `${tool} ${f.rule}` : tool);
    for (const g of gone)
      complain(
        {
          file: BASELINE_FILE,
          message: `${g.file}: ${g.count} × ${g.rule} is fixed, thank you. Take it out with "npx basis-baseline write ${tool}".`,
        },
        `${tool}, baseline is out of date`,
      );
    const up = risen(tool, before, listed);
    for (const r of up)
      complain(
        {
          file: BASELINE_FILE,
          message: `${r.rule}: ${r.before} → ${r.now}. Fix the new findings instead of listing them. Only a rule that starts or gets stricter may rise, with a reason under "raised" (${GUIDE}).`,
        },
        `${tool}, baseline grew`,
      );
    if (added.length || gone.length || up.length) failed = true;
    const total = Object.values(countRules(listed[tool] ?? {})).reduce((a, b) => a + b, 0);
    console.log(
      `${tool}: ${added.length} not in the baseline, ${gone.length} to take out, ${total} listed.`,
    );
  }
  if (command === "write") {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(listed, null, 2)}\n`);
    console.log(`${BASELINE_FILE} written.`);
  }
  return failed ? 1 : 0;
}

// npm links the command under node_modules/.bin, so the real path decides.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
