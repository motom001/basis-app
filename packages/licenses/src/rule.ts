/**
 * The licence rule of the family (docs/guides/licenses.md): which licence may go where. A decision of
 * the project, not a legal opinion.
 */

/** `allowed`: also inside our own code. `beside`: only as a separate program or system library. */
export type Group = "allowed" | "beside" | "never" | "unknown" | "none";

/**
 * What a licence asks of whoever passes the work on. `permissive`: keep the notices. `weak`: a changed file or
 * library stays under its licence. `strong`: what is built from it falls under the licence as a whole.
 */
export type Kind = "permissive" | "weak" | "strong" | "never" | "unknown" | "none";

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
const WEAK = ["LGPL-", "MPL-", "EPL-", "CDDL-"];
const STRONG = ["GPL-"];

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
  return starts(id, [...WEAK, ...STRONG]) || BESIDE_EXACT.has(id) ? "beside" : "unknown";
}

function kindOfId(id: string): Kind {
  const group = groupOfId(id);
  if (group !== "beside") return group === "allowed" ? "permissive" : group;
  if (starts(id, STRONG)) return "strong";
  return starts(id, WEAK) ? "weak" : "permissive";
}

/** From harmless to not at all. */
const GROUPS: readonly Group[] = ["allowed", "beside", "unknown", "never", "none"];
const KINDS: readonly Kind[] = ["permissive", "weak", "strong", "unknown", "never", "none"];

/**
 * The group of an SPDX expression, with brackets, AND, OR and WITH. An exception ("GPL-2.0-only WITH
 * Classpath-exception-2.0") keeps the group of its licence, so somebody still looks at it. What does not
 * read as an expression is `unknown`; an empty one is `none`.
 */
export const groupOf = (expression: string): Group => read(expression, groupOfId, GROUPS);

/** The kind of an SPDX expression, read like `groupOf`. Whether it may go in says only the group. */
export const kindOf = (expression: string): Kind => read(expression, kindOfId, KINDS);

/** Of parts joined by AND the last one in the order counts, of OR the first. */
function read<T extends string>(
  expression: string,
  ofId: (id: string) => T | "unknown",
  order: readonly (T | "unknown" | "none")[],
): T | "unknown" | "none" {
  type Value = T | "unknown" | "none";
  const worst = (list: readonly Value[]) => order.findLast((one) => list.includes(one)) ?? "none";
  const best = (list: readonly Value[]) => order.find((one) => list.includes(one)) ?? "none";
  const words = expression.replace(/[()]/gu, (bracket) => ` ${bracket} `).split(/\s+/u);
  const tokens = words.filter(Boolean);
  if (tokens.length === 0) return "none";
  let at = 0;
  const next = (word: string) => tokens[at]?.toUpperCase() === word && ++at > 0;
  const one = (): Value => {
    if (next("(")) {
      const inner = either();
      return next(")") ? inner : "unknown";
    }
    const id = tokens[at++];
    if (id === undefined || /^(?:AND|OR|WITH|\))$/iu.test(id)) return "unknown";
    if (next("WITH")) at += 1;
    return ofId(id.replace(/\+$/u, ""));
  };
  const all = (): Value => {
    const parts = [one()];
    while (next("AND")) parts.push(one());
    return worst(parts);
  };
  const either = (): Value => {
    const parts = [all()];
    while (next("OR")) parts.push(all());
    return best(parts);
  };
  const found = either();
  return at === tokens.length ? found : "unknown";
}
