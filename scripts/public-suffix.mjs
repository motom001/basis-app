/**
 * Renews the built-in copy of the Public Suffix List (#396): reads the list in the format of publicsuffix.org and
 * writes `packages/packages/src/runner/public-suffix-list.ts` (rules in ASCII, one block each for ICANN and PRIVATE).
 * From Ablago (motom001/dms), path .github/werkzeuge/public-suffix-holen.mjs.
 *
 *   curl -sSO https://publicsuffix.org/list/public_suffix_list.dat
 *   node scripts/public-suffix.mjs public_suffix_list.dat [date]
 *
 * The date (YYYY-MM-DD) is the date of the list; without it, today. The list is under the Mozilla Public License 2.0.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { domainToASCII } from "node:url";
import { join } from "node:path";

const [file, date = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node scripts/public-suffix.mjs public_suffix_list.dat [YYYY-MM-DD]");
  process.exit(1);
}

const blocks = { icann: [], private: [] };
let block = null;
for (const raw of readFileSync(file, "utf8").split("\n")) {
  const line = raw.trim();
  if (line.includes("===BEGIN ICANN DOMAINS===")) block = "icann";
  else if (line.includes("===BEGIN PRIVATE DOMAINS===")) block = "private";
  else if (line.includes("===END")) block = null;
  if (!block || !line || line.startsWith("//")) continue;
  const rule = line.split(/\s/)[0];
  const bang = rule.startsWith("!") ? "!" : "";
  const ascii = rule
    .slice(bang.length)
    .split(".")
    .map((l) => (l === "*" ? l : domainToASCII(l)))
    .join(".");
  if (!ascii || ascii.split(".").some((l) => !l)) throw new Error(`rule not readable: ${rule}`);
  blocks[block].push(bang + ascii.toLowerCase());
}
if (blocks.icann.length < 1000 || blocks.private.length < 500)
  throw new Error(
    `list too short (ICANN ${blocks.icann.length}, PRIVATE ${blocks.private.length}) – the right file?`,
  );

const target = join(import.meta.dirname, "../packages/packages/src/runner/public-suffix-list.ts");
writeFileSync(
  target,
  `/**
 * Public Suffix List (https://publicsuffix.org), the built-in copy for the package runner (#396). Written by
 * scripts/public-suffix.mjs – do not change by hand. Date of the list: ${date}.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not
 * distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */
export const PSL_ICANN = \`
${blocks.icann.join("\n")}
\`;
export const PSL_PRIVATE = \`
${blocks.private.join("\n")}
\`;
`,
);
console.log(
  `${target}: ICANN ${blocks.icann.length}, PRIVATE ${blocks.private.length}, date ${date}`,
);
