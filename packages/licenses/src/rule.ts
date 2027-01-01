/**
 * The licence rule of the family (docs/guides/licenses.md): which licence may go where. A decision of
 * the project, not a legal opinion.
 */

/** `allowed`: also inside our own code. `beside`: only as a separate program or system library. */
export type Group = "allowed" | "beside" | "never" | "unknown" | "none";

const ALLOWED = [
  "0BSD",
  "Apache-2.0",
  "Beerware",
  "Bitstream-Vera",
  "blessing",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "bzip2-1.0.6",
  "CC-BY-3.0",
  "CC-BY-4.0",
  "CC0-1.0",
  "FTL",
  "ICU",
  "IJG",
  "ISC",
  "Libpng",
  "libtiff",
  "MIT",
  "MIT-0",
  "OFL-1.1",
  "OLDAP-2.8",
  "PostgreSQL",
  "PSF-2.0",
  "Public-Domain",
  "Python-2.0",
  "Unicode-3.0",
  "Unlicense",
  "X11",
  "Zlib",
];

/** Beginnings of names, so every version and "-only" or "-or-later" is meant. */
const BESIDE = ["GPL-", "LGPL-", "MPL-", "EPL-", "CDDL-"];

/** Ask for the authors to be named in advertising or beside the notice, so not inside our own code. */
const BESIDE_EXACT = new Set(["BSD-4-Clause", "BSD-3-Clause-Attribution"]);
const NEVER = [
  "AGPL-",
  "SSPL-",
  "BUSL-",
  "Elastic-",
  "Commons-Clause",
  "CC-BY-NC",
  "CC-BY-ND",
  "CPAL-",
  "OSL-",
  "RPL-",
];

const starts = (id: string, list: readonly string[]) =>
  list.some((start) => id.toLowerCase().startsWith(start.toLowerCase()));

function groupOfId(id: string): Group {
  if (ALLOWED.some((one) => one.toLowerCase() === id.toLowerCase())) return "allowed";
  if (starts(id, NEVER)) return "never";
  return starts(id, BESIDE) || BESIDE_EXACT.has(id) ? "beside" : "unknown";
}

/** From harmless to not at all; of parts joined by AND the last one counts, of OR the first. */
const ORDER: readonly Group[] = ["allowed", "beside", "unknown", "never", "none"];
const worst = (list: readonly Group[]) => ORDER.findLast((group) => list.includes(group)) ?? "none";
const best = (list: readonly Group[]) => ORDER.find((group) => list.includes(group)) ?? "none";

/**
 * The group of an SPDX expression, with brackets, AND, OR and WITH. An exception ("GPL-2.0-only WITH
 * Classpath-exception-2.0") keeps the group of its licence, so somebody still looks at it. What does not
 * read as an expression is `unknown`; an empty one is `none`.
 */
export function groupOf(expression: string): Group {
  const words = expression.replace(/[()]/gu, (bracket) => ` ${bracket} `).split(/\s+/u);
  const tokens = words.filter(Boolean);
  if (tokens.length === 0) return "none";
  let at = 0;
  const next = (word: string) => tokens[at]?.toUpperCase() === word && ++at > 0;
  const one = (): Group => {
    if (next("(")) {
      const inner = either();
      return next(")") ? inner : "unknown";
    }
    const id = tokens[at++];
    if (id === undefined || /^(?:AND|OR|WITH|\))$/iu.test(id)) return "unknown";
    if (next("WITH")) at += 1;
    return groupOfId(id.replace(/\+$/u, ""));
  };
  const all = (): Group => {
    const parts = [one()];
    while (next("AND")) parts.push(one());
    return worst(parts);
  };
  const either = (): Group => {
    const parts = [all()];
    while (next("OR")) parts.push(all());
    return best(parts);
  };
  const group = either();
  return at === tokens.length ? group : "unknown";
}
