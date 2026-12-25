/**
 * Looks for personal data in the files of a repository (#363): phone numbers, IBANs, e-mail addresses and
 * postal addresses that could belong to somebody. The rule of the family is "never personal data" (AGENTS.md).
 *
 *   node scripts/personal-data.mjs [--exceptions .github/personal-data-exceptions.json]
 *
 * Made-up data passes by itself: reserved domains (example.org, *.invalid), the phone numbers reserved for films
 * (Bundesnetzagentur "Drama Numbers", 555-01xx), numbers that count up (1234567), IBANs from the documentation of
 * banks, "Musterstraße". Anything else that is made up goes into the exceptions, each with a reason:
 *
 *   [{ "text": "+49 351 1234567", "reason": "Example of the notation" }]
 *
 * `file` limits an exception to one file. A file full of made-up examples of one kind can be excepted with `file`
 * and `kind` instead of `text`. Without the exceptions file the findings are only warnings, so a
 * repository can look at them first; with it (also an empty list) they fail. The report never repeats a finding
 * in full: logs of public repositories are public.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 2 * 1024 * 1024;
/** Written by tools: hashes and version numbers, no data of people. */
const SKIPPED =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$|\.min\.js$/u;

const digits = (s) => s.replace(/\D/gu, "");

// --- IBAN ---

/** IBANs that stand as examples in the documentation of banks and of the standard. */
const EXAMPLE_IBANS = new Set([
  "DE89370400440532013000",
  "DE02120300000000202051",
  "DE75512108001245126199",
  "GB82WEST12345698765432",
  "GB29NWBK60161331926819",
  "AT611904300234573201",
  "CH9300762011623852957",
  "FR1420041010050500013M02606",
  "NL91ABNA0417164300",
  "BE68539007547034",
]);

/** The check digits of an IBAN (ISO 7064, modulo 97). A string that only looks like one fails here. */
export function validIban(iban) {
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const c of moved) {
    const value = parseInt(c, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
}

const realIban = (text) => {
  const iban = text.replaceAll(" ", "");
  return iban.length >= 15 && iban.length <= 34 && !EXAMPLE_IBANS.has(iban) && validIban(iban);
};

// --- Phone numbers ---

/** Reserved for films and examples: https://www.bundesnetzagentur.de, "Drama Numbers"; 555-01xx in North America. */
const RESERVED_NUMBERS = [
  /^49(3023125|6990009|4066969|2214710|8999998)\d{3}$/u,
  /^49(17139200|176040690)\d{2}$/u,
  /^49(15228817386|15228895456|15254599371|1729925904|1729968532|1729973185|1729973186|1729980752|1749091317|1749464308)$/u,
  /^1\d{3}55501\d{2}$/u,
];

const realPhone = (text) => {
  let number = digits(text);
  if (text.startsWith("00")) number = number.slice(2);
  else if (text.startsWith("0")) number = `49${number.slice(1)}`;
  // "+49 (0)351 …"
  number = number.replace(/^490/u, "49");
  if (number.length < 9 || number.length > 15) return false;
  // "094/097/098": a list of three-digit numbers, such as migrations.
  if (/^\d{3}(\/\d{3}){2,}$/u.test(text)) return false;
  if (RESERVED_NUMBERS.some((r) => r.test(number))) return false;
  // Counting up or all the same: nobody's number.
  return !/123456|(\d)\1{5}/u.test(number);
};

// --- E-mail ---

const MADE_UP_DOMAIN =
  /(^|\.)(example\.(com|net|org|edu)|example|test|invalid|localhost|local|internal|lan)$|^users\.noreply\.github\.com$/u;
/** Only domains that exist: `door@garage.status` in code is no address. */
const TOP_LEVEL =
  /\.(de|at|ch|li|lu|eu|com|net|org|info|biz|name|me|io|dev|app|cloud|online|email|fr|nl|be|it|es|pl|dk|se|no|fi|cz|uk|ie|us|ca)$/u;

const realEmail = (text) => {
  const [person, domain] = text.toLowerCase().split("@");
  if (MADE_UP_DOMAIN.test(domain) || !TOP_LEVEL.test(domain)) return false;
  // Addresses of machines, for example in commit lines and clone addresses.
  return !/^(no-?reply|git)$/u.test(person);
};

// --- Postal address ---

const realAddress = (text) =>
  !/muster|beispiel|example|sample|demo/iu.test(text) && !/\b(12345|00000|99999)\b/u.test(text);

const KINDS = [
  {
    name: "IBAN",
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/gu,
    real: realIban,
  },
  {
    name: "phone number",
    // International with "+" or "00", or national with a separator behind the area code.
    // Not inside a longer row of digit groups, such as an IBAN.
    pattern:
      /(?<![\w.+-]|\d )(?:(?:\+|00)[1-9]\d{0,2}[ ()/-]{0,3}\d(?:[ ()/-]{0,2}\d){6,12}|0[1-9]\d{1,4}[ /-]{1,3}\d(?:[ /-]?\d){4,9})(?![\w-]|\.\d)/gu,
    real: realPhone,
  },
  {
    name: "e-mail address",
    // Not the user and password in front of a host: "https://user:password@host".
    pattern:
      /(?<![\w.%+-]|:\/\/[^\s/@]{0,100})[\w.%+-]{1,64}@[a-zA-Z0-9-]{1,63}(?:\.[a-zA-Z0-9-]{1,63}){1,5}(?![\w-])/gu,
    real: realEmail,
  },
  {
    name: "postal address",
    // Street with number, then, on the same or the next line, a German postcode and a town.
    pattern:
      /\b[A-ZÄÖÜ][\p{L}.-]{1,40}(?:straße|strasse|str\.|weg|platz|allee|gasse|ring|damm|ufer) \d{1,4} ?[a-z]?\b[^\p{L}\d]{1,40}(?:D-)?\d{5} [A-ZÄÖÜ]\p{L}{2,}/gu,
    real: realAddress,
  },
];

/** Findings in one text: kind, text and line. */
export function findPersonalData(text) {
  const found = [];
  for (const { name, pattern, real } of KINDS)
    for (const match of text.matchAll(pattern))
      if (real(match[0]))
        found.push({
          kind: name,
          text: match[0],
          line: text.slice(0, match.index).split("\n").length,
        });
  return found.sort((a, b) => a.line - b.line);
}

/** Enough to find it in the line, not enough to use it. */
export const masked = (text) => `${text.slice(0, 3)}…${text.slice(-2)}`;

/** Splits findings (with `file`) into open and excepted ones; also exceptions nobody needs and broken ones. */
export function applyExceptions(findings, exceptions) {
  const broken = exceptions.filter(
    (e) => !e.reason?.trim() || !(e.text?.trim() || (e.file && e.kind)),
  );
  const used = new Set();
  const open = findings.filter((f) => {
    const hit = exceptions.find(
      (e) =>
        !broken.includes(e) &&
        (!e.text || e.text === f.text) &&
        (!e.kind || e.kind === f.kind) &&
        (!e.file || e.file === f.file),
    );
    if (hit) used.add(hit);
    return !hit;
  });
  return { open, broken, unused: exceptions.filter((e) => !used.has(e) && !broken.includes(e)) };
}

function readIfThere(file) {
  try {
    return readFileSync(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function main(args) {
  const at = args.indexOf("--exceptions");
  const exceptionsFile = at < 0 ? ".github/personal-data-exceptions.json" : args[at + 1];
  const listed = readIfThere(exceptionsFile);
  const strict = listed !== null;
  const exceptions = strict ? JSON.parse(listed.toString("utf8")) : [];

  const files = execFileSync("git", ["ls-files", "-s", "-z"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const findings = [];
  for (const entry of files.split("\0")) {
    // "100644 <hash> 0<tab>path"; links (120000) and submodules (160000) hold no content of their own.
    const file = entry.slice(entry.indexOf("\t") + 1);
    if (!entry.startsWith("100") || file === exceptionsFile || SKIPPED.test(file)) continue;
    const content = readIfThere(file);
    // Deleted but not committed yet, very large, or a picture or other binary file.
    if (!content || content.length > MAX_BYTES || content.includes(0)) continue;
    for (const f of findPersonalData(content.toString("utf8"))) findings.push({ ...f, file });
  }

  const { open, broken, unused } = applyExceptions(findings, exceptions);
  const level = strict ? "error" : "warning";
  const say = (kind, file, line, message) =>
    console.log(
      process.env.GITHUB_ACTIONS
        ? `::${kind} file=${file}${line ? `,line=${line}` : ""},title=Personal data::${message}`
        : `${file}${line ? `:${line}` : ""}  ${kind}: ${message}`,
    );
  for (const f of open)
    say(
      level,
      f.file,
      f.line,
      `Could be a real ${f.kind} (${masked(f.text)}). Use made-up data; if it is made up, except it in ${exceptionsFile} with a reason.`,
    );
  for (const e of broken)
    say(
      "error",
      exceptionsFile,
      0,
      `An exception needs a reason and text, or file and kind (entry ${exceptions.indexOf(e) + 1}).`,
    );
  for (const e of unused)
    say(
      "notice",
      exceptionsFile,
      0,
      `Entry ${exceptions.indexOf(e) + 1} is no longer needed; remove it.`,
    );
  console.log(`Personal data: ${open.length} open, ${findings.length - open.length} excepted.`);
  return broken.length || (strict && open.length) ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
