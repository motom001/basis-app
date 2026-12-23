#!/usr/bin/env node
/**
 * Start and end instead of left and right (#437): new styles name the reading direction, so that the apps can be
 * mirrored for Arabic or Hebrew one day.
 *
 * Counts, per CSS file under packages/, the declarations with a fixed side:
 * - properties such as margin-left, padding-right, border-left, left, right, border-top-left-radius,
 * - the values left and right of text-align, float and clear,
 * - shorthands with four values whose right and left differ (padding: 0 8px 0 4px).
 * Today's numbers are in scripts/sides.json and may only go down (scripts/sides.test.mjs, part of `npm test`).
 * `node scripts/sides.mjs` rewrites the file after a move or when there are fewer.
 *
 * Exception: a comment on the same line, for example for a mark on a document page: side-fixed: <reason>.
 */
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIST = fileURLToPath(new URL("./sides.json", import.meta.url));

const FIXED = /side-fixed:\s*[^\s*]/;
const PROPERTY =
  /^(?:(?:scroll-)?(?:margin|padding)-(?:left|right)|border-(?:left|right)(?:-\w+)?|border-(?:top|bottom)-(?:left|right)-radius|left|right)$/;
const SHORTHAND = /^(?:(?:scroll-)?(?:margin|padding)|inset|border-(?:width|style|color))$/;
const DECLARATION = /(?:^|[;{])\s*([a-z-]+)\s*:([^;{}]*)(?=[;}])/g;

/** Splits a value at spaces outside brackets: "0 calc(1px + 2px) 0 4px" has 4 parts. */
function parts(value) {
  const result = [""];
  let depth = 0;
  for (const c of value.replace(/!important/g, "").trim()) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (/\s/.test(c) && !depth) {
      if (result.at(-1)) result.push("");
    } else result[result.length - 1] += c;
  }
  return result.filter(Boolean);
}

function hasFixedSide(property, value) {
  if (PROPERTY.test(property)) return true;
  if (/^(?:text-align|float|clear)$/.test(property)) return /^\s*(?:left|right)\b/.test(value);
  if (!SHORTHAND.test(property)) return false;
  const p = parts(value);
  return p.length === 4 && p[1] !== p[3];
}

/** The declarations with a fixed side in a style sheet, with their line. */
export function sidesIn(css) {
  const raw = css.split("\n");
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const found = [];
  for (const m of plain.matchAll(DECLARATION)) {
    if (!hasFixedSide(m[1], m[2])) continue;
    const line = plain.slice(0, m.index + m[0].indexOf(m[1])).split("\n").length;
    if (!FIXED.test(raw[line - 1])) found.push({ line, text: `${m[1]}: ${m[2].trim()}` });
  }
  return found;
}

/** What each style sheet of the packages contains, without files that contain nothing. */
export function collect(root = ROOT) {
  return Object.fromEntries(
    globSync("packages/*/{src,site}/**/*.css", { cwd: root })
      .map((file) => file.replaceAll("\\", "/"))
      .sort()
      .map((file) => [file, sidesIn(readFileSync(`${root}/${file}`, "utf8"))])
      .filter(([, found]) => found.length),
  );
}

export const loadList = () => JSON.parse(readFileSync(LIST, "utf8"));

/** One message per file with more fixed sides than the list allows. */
export function tooMany(list, now) {
  return Object.entries(now)
    .filter(([file, found]) => found.length > (list[file] ?? 0))
    .map(
      ([file, found]) =>
        `${file}: ${found.length} styles with left/right, ${list[file] ?? 0} allowed. Use margin-inline-start, ` +
        `inset-inline-end, text-align: start (docs/guides/styles.md). ` +
        found.map((f) => `Line ${f.line}: ${f.text}`).join("; "),
    );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const counts = Object.fromEntries(Object.entries(collect()).map(([file, f]) => [file, f.length]));
  writeFileSync(LIST, `${JSON.stringify(counts, null, 2)}\n`);
  console.log(`${Object.values(counts).reduce((s, n) => s + n, 0)} styles with a fixed side.`);
}
