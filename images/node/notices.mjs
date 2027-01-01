/**
 * Runs inside the build of the image: writes README.txt beside the licence texts, with every package of
 * Alpine, its licence and, where the licence asks for it, the address of its source. Fails when a
 * licence has no text here, so the image never goes out without one.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2];
const file = ["/usr/lib/apk/db/installed", "/lib/apk/db/installed"].find((path) =>
  existsSync(path),
);
const packages = readFileSync(file, "utf8")
  .split("\n\n")
  .map((block) => (key) => new RegExp(`^${key}:(.*)$`, "mu").exec(block)?.[1] ?? "")
  .filter((field) => field("P"));

const missing = new Set();
const lines = packages.map((field) => {
  const [name, version, licence] = [field("P"), field("V"), field("L")];
  const ids = licence.split(/\s+|[()]/u).filter((word) => word && !/^(?:AND|OR|WITH)$/u.test(word));
  for (const id of ids) {
    const text = `${id.replace(/-(?:only|or-later)$/u, "")}.txt`;
    if (!existsSync(join(folder, text))) missing.add(`${name}: ${id}`);
  }
  if (ids.length === 0) missing.add(`${name}: no licence`);
  const source = /\b(?:[AL]?GPL|MPL|EPL|CDDL)-/u.test(licence)
    ? `https://github.com/motom001/basis-app-licenses/releases/tag/${field("o") || name}-${version}`
    : field("U");
  return `${name} ${version}\n  Licence: ${licence}\n  Source:  ${source}\n`;
});
if (missing.size > 0) {
  console.error(`No licence text in images/node/licenses for:\n  ${[...missing].join("\n  ")}`);
  process.exit(1);
}

writeFileSync(
  join(folder, "README.txt"),
  `This image holds Node.js and packages of Alpine Linux, each under its own licence. The texts are in this
folder; the one of Node.js and of what it contains is /usr/local/LICENSE.

An app that runs on this image stays under its own licence: the packages are programs and libraries of their
own beside it. The GCC libraries (libgcc, libstdc++, libatomic) may be used by programs under any licence, see
GCC-exception-3.1.txt. Whoever passes the image on also passes these packages on, with their licences.

${lines.join("\n")}`,
);
console.log(`${packages.length} packages with licence and source`);
