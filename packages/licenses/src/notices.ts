/**
 * The notices an app has to pass on: name, version, licence and the licence text of each part, read
 * from the folder of the package itself.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface Notice {
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  /** Where the source is, as the package names it; "" when it does not. */
  readonly source: string;
  /** The texts the package brings: licence, notices, and what it contains of others. */
  readonly texts: readonly string[];
}

interface Manifest {
  readonly name?: string;
  readonly version?: string;
  readonly license?: unknown;
  readonly licenses?: unknown;
  readonly author?: unknown;
  readonly homepage?: unknown;
  readonly repository?: unknown;
}

const TEXT_FILE = /^(?:licen[cs]e|copying|notice|third[-_]party[-_]notices)(?:[-._].*)?$/iu;
const CODE = /\.(?:[cm]?[jt]sx?|json|map|html)$/iu;

/** A value that is a text, or an object with one under `key` (old forms of package.json). */
const textOf = (value: unknown, key: string): string => {
  if (typeof value === "string") return value;
  const inner = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : "";
  return typeof inner === "string" ? inner : "";
};

const licenceOf = (manifest: Manifest) =>
  textOf(manifest.license, "type") ||
  [manifest.licenses]
    .flat()
    .map((one) => textOf(one, "type"))
    .filter(Boolean)
    .join(" OR ");

const sourceOf = (manifest: Manifest) =>
  (textOf(manifest.repository, "url") || textOf(manifest.homepage, "url"))
    .replace(/^git\+/u, "")
    .replace(/^git:\/\//u, "https://")
    .replace(/^(?:github:)?([\w.-]+\/[\w.-]+)$/u, "https://github.com/$1")
    .replace(/\.git$/u, "");

/** The terms of MIT, for packages that name it and forgot the text. */
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Reads the notice of the package in `folder`; null when there is no package with a name. */
export function noticeOf(folder: string): Notice | null {
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Manifest;
  } catch {
    return null;
  }
  if (!manifest.name) return null;
  const licence = licenceOf(manifest);
  const texts = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && TEXT_FILE.test(entry.name) && !CODE.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .map((file) => readFileSync(join(folder, file), "utf8").trim());
  if (texts.length === 0 && licence === "MIT") {
    const author = textOf(manifest.author, "name").split(/[<(]/u, 1)[0]!.trim();
    texts.push(
      `The package brings no licence text; these are the terms of the licence it names.\n\n` +
        `Copyright (c) ${author || `the authors of ${manifest.name}`}\n\n${MIT}`,
    );
  }
  return {
    name: manifest.name,
    version: manifest.version ?? "",
    licence,
    source: sourceOf(manifest),
    texts,
  };
}

/** The folder of the package a file belongs to: the nearest package.json that names one. */
export function packageOf(file: string): string | null {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    if (existsSync(join(folder, "package.json"))) {
      // Some packages put a package.json without a name into dist/, only to say "type".
      const { name } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Manifest;
      if (name) return folder;
    }
    if (folder === dirname(folder)) return null;
  }
}

/** The packages installed under `folder`/node_modules, also those inside others. */
export function installedNotices(folder: string): Notice[] {
  const modules = join(folder, "node_modules");
  if (!existsSync(modules)) return [];
  const folders = readdirSync(modules, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith(".") && entry.isDirectory())
    .flatMap((entry) =>
      entry.name.startsWith("@")
        ? readdirSync(join(modules, entry.name)).map((name) => join(modules, entry.name, name))
        : [join(modules, entry.name)],
    );
  return folders.flatMap((one) => {
    const notice = noticeOf(one);
    return [...(notice ? [notice] : []), ...installedNotices(one)];
  });
}

const LINE = "=".repeat(80);

/** The file with all notices, by name, each version once. */
export function writeNotices(notices: readonly Notice[], app: string): string {
  const once = new Map(notices.map((notice) => [`${notice.name}@${notice.version}`, notice]));
  const sorted = [...once.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
  const blocks = sorted.map((notice) =>
    [
      LINE,
      `${notice.name} ${notice.version}`.trim(),
      `Licence: ${notice.licence || "not named"}`,
      ...(notice.source ? [`Source: ${notice.source}`] : []),
      LINE,
      "",
      notice.texts.join(`\n\n${"-".repeat(80)}\n\n`) || "The package brings no licence text.",
      "",
    ].join("\n"),
  );
  return [`${app} contains the work of others. Their licences and notices:\n`, ...blocks].join(
    "\n",
  );
}

/** Notices that need a look: no licence named, or no text. */
export const incomplete = (notices: readonly Notice[]) =>
  notices.filter((notice) => !notice.licence || notice.texts.length === 0);
