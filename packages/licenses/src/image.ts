#!/usr/bin/env node
/**
 * basis-image-licences: holds everything in a finished image against the licence rule.
 *
 *   basis-image-licences <folder> [reasons.json]
 *
 * `folder` holds the files of the image (`docker export`); needed are the database of apk and the
 * package.json files under node_modules. `reasons.json` is the app's own list, each entry with package,
 * license and reason. It says what it finds and never fails the build; `image.yml` runs it from the sources.
 */
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Reason } from "./base.ts";
import { checkParts, type Finding, type Part } from "./check.ts";
import { noticeOf } from "./notices.ts";

/** Older Alpine versions keep the database under /lib. */
const APK = ["usr/lib/apk/db/installed", "lib/apk/db/installed"];

function apkParts(folder: string): Part[] {
  const file = APK.map((path) => join(folder, path)).find((path) => existsSync(path));
  if (!file) return [];
  return readFileSync(file, "utf8")
    .split("\n\n")
    .flatMap((block) => {
      const field = (key: string) => new RegExp(`^${key}:(.*)$`, "mu").exec(block)?.[1] ?? "";
      const name = field("P");
      return name ? [{ kind: "apk", name, version: field("V"), licence: field("L") }] : [];
    });
}

/** Every package under any node_modules, wherever the image keeps it. */
function npmParts(folder: string, inModules = false): Part[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    const path = join(folder, entry.name);
    if (entry.name === "node_modules") return npmParts(path, true);
    if (inModules && entry.name.startsWith("@")) return npmParts(path, true);
    const notice = inModules ? noticeOf(path) : null;
    const { name = "", version = "", licence = "" } = notice ?? {};
    return [...(notice ? [{ kind: "npm", name, version, licence }] : []), ...npmParts(path)];
  });
}

/** Everything found in the files of an image, each version once. */
export function imageParts(folder: string): Part[] {
  const parts = [...apkParts(folder), ...npmParts(folder)];
  return [...new Map(parts.map((p) => [`${p.kind}:${p.name}@${p.version}`, p])).values()];
}

/** The app's list, in the form of `.github/license-exceptions.json`. */
export function ownReasons(file: string): Record<string, Reason> {
  if (!existsSync(file)) return {};
  const list = JSON.parse(readFileSync(file, "utf8")) as {
    package: string;
    license: string;
    reason: string;
  }[];
  return Object.fromEntries(
    list.map((one) => [one.package, { licence: one.license, reason: one.reason }]),
  );
}

const PROBLEMS: Record<Finding["problem"], string> = {
  never: "may not be passed on with an app",
  inside: "is part of the app, but only fine as a program of its own",
  reason: "stands beside the app without a reason; add one",
  changed: "names another licence than its reason; look again",
  unknown: "names a licence the rule does not know",
  none: "names no licence",
};

/** The summary in Markdown. */
export function report(parts: readonly Part[], findings: readonly Finding[]): string {
  const count = (kind: string) => parts.filter((part) => part.kind === kind).length;
  const rows = findings.map(
    ({ name, version, licence, problem }) =>
      `| ${name} ${version} | ${licence || "none"} | ${PROBLEMS[problem]} |`,
  );
  return [
    "### Licences in the image",
    "",
    `${count("apk")} packages of Alpine, ${count("npm")} npm packages, ${findings.length} to look at. A hint, it does not fail the build.`,
    ...(rows.length > 0 ? ["", "| Package | Licence | What to look at |", "| - | - | - |"] : []),
    ...rows,
    "",
  ].join("\n");
}

function main(folder: string | undefined, reasons = ".github/image-licenses.json") {
  if (!folder) throw new Error("Usage: basis-image-licences <folder> [reasons.json]");
  const parts = imageParts(folder);
  const findings = checkParts(parts, ownReasons(reasons));
  const text = report(parts, findings);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (process.env.GITHUB_ACTIONS && findings.length > 0)
    console.log(
      `::warning title=Licences in the image::${findings.length} packages to look at: ${findings.map((one) => one.name).join(", ")}`,
    );
}

// npm starts a command through a link, so the real paths are compared.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv[2], process.argv[3]);
