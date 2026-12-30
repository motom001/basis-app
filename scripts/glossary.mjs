#!/usr/bin/env node
/**
 * Writes docs/glossary.md and docs/glossary.de.md from docs/glossary.yml (#257).
 *
 *     node scripts/glossary.mjs           write both pages
 *     node scripts/glossary.mjs --check   fail if a page is behind docs/glossary.yml
 *
 * `check(glossary)` lists what is wrong with the file itself; scripts/glossary.test.mjs runs it and the
 * page comparison, so `npm test` fails while the glossary or its pages are out of order.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = new URL("..", import.meta.url);
export const SOURCE = fileURLToPath(new URL("docs/glossary.yml", root));
export const PAGES = {
  en: fileURLToPath(new URL("docs/glossary.md", root)),
  de: fileURLToPath(new URL("docs/glossary.de.md", root)),
};

export const AREAS = ["basics", "packages", "rights", "accounts", "operations"];
export const PLAIN = ["everyday", "explain", "technical"];
export const PERSONAS = ["sam", "lea", "assistant", "dana", "mo"];
const APPS = ["ablago", "custoshome", "domuspagina", "domusvox", "laserlog"];

const WORDS = {
  en: {
    title: "Glossary",
    switch: "**English** · [Deutsch](glossary.de.md)",
    lead: [
      "The words the family uses, one per thing, with what they mean, how plain they are and who meets them. Screens, manuals, help texts, issues and release notes use exactly these words.",
      "This page is written from [`glossary.yml`](glossary.yml) by `node scripts/glossary.mjs`; change the file, not the page. A new word comes with the pull request that brings it to a screen. An app keeps its own glossary for its own words (Ablago: `docs/glossar.yml`); where it says something different, the app wins for that app.",
    ],
    legend:
      "**Plain** rates how well Sam and Lea ([personas](personas.md)) understand the word without help: _everyday_ at once, _explain_ with one line on the screen, _technical_ only with an explanation or only for developers.",
    head: ["Word", "Meaning", "Plain", "Meets", "Not", "Code"],
    areas: {
      basics: "Basics",
      packages: "Packages and connections",
      rights: "Assistant and rights",
      accounts: "Accounts",
      operations: "Operations",
    },
    plain: { everyday: "everyday", explain: "explain", technical: "technical" },
    others: "Also known as",
    only: "Only in",
    decisions: "Decisions",
    decisionsLead:
      "A word that was in question stays here with the answer, so it is not asked again.",
    updated: "Updated",
  },
  de: {
    title: "Wörterbuch",
    switch: "[English](glossary.md) · **Deutsch**",
    lead: [
      "Die Wörter der Familie, eins je Sache, mit ihrer Bedeutung, wie allgemeinverständlich sie sind und wer ihnen begegnet. Oberfläche, Handbücher, Hilfetexte, Issues und Release-Notizen benutzen genau diese Wörter.",
      "Diese Seite entsteht aus [`glossary.yml`](glossary.yml) mit `node scripts/glossary.mjs`; geändert wird die Datei, nicht die Seite. Ein neues Wort kommt mit dem Pull Request, der es in die Oberfläche bringt. Eine App führt ihre eigenen Wörter in ihrem eigenen Wörterbuch (Ablago: `docs/glossar.yml`); wo sie etwas anderes sagt, gilt für diese App die App.",
    ],
    legend:
      "**Verständlich** sagt, wie gut Sam und Lea ([Personas](personas.de.md)) das Wort ohne Hilfe verstehen: _Alltag_ sofort, _erklären_ mit einer Zeile in der Oberfläche, _Fachwort_ nur mit Erklärung oder nur für Entwickler.",
    head: ["Wort", "Bedeutung", "Verständlich", "Begegnet", "Nicht", "Code"],
    areas: {
      basics: "Grundbegriffe",
      packages: "Pakete und Verbindungen",
      rights: "Assistent und Rechte",
      accounts: "Konten",
      operations: "Betrieb",
    },
    plain: { everyday: "Alltag", explain: "erklären", technical: "Fachwort" },
    others: "Auch bekannt als",
    only: "Nur in",
    decisions: "Entscheidungen",
    decisionsLead:
      "Ein Wort, das in Frage stand, bleibt hier mit der Antwort, damit die Frage nicht wieder kommt.",
    updated: "Stand",
  },
};

const PERSONA_NAMES = {
  en: { sam: "Sam", lea: "Lea", assistant: "Assistant", dana: "Dana", mo: "Mo" },
  de: { sam: "Sam", lea: "Lea", assistant: "Assistent", dana: "Dana", mo: "Mo" },
};
const APP_NAMES = {
  ablago: "Ablago",
  custoshome: "CustosHome",
  domuspagina: "DomusPagina",
  domusvox: "DomusVox",
  laserlog: "laserlog",
};

export const load = (path = SOURCE) => parse(readFileSync(path, "utf8"));

/** What is wrong with the glossary; empty when nothing is. */
export function check(glossary) {
  const problems = [];
  const terms = glossary?.terms;
  if (!Array.isArray(terms) || !terms.length) return ["terms: missing"];
  const ids = new Set();
  const words = { en: new Map(), de: new Map() };
  for (const [i, t] of terms.entries()) {
    const at = `terms[${i}]${t?.id ? ` (${t.id})` : ""}`;
    if (!/^[a-z][a-z0-9-]*$/.test(t?.id ?? ""))
      problems.push(`${at}: id must be lower-case-with-dashes`);
    else if (ids.has(t.id)) problems.push(`${at}: id appears twice`);
    else ids.add(t.id);
    if (!AREAS.includes(t.area)) problems.push(`${at}: area must be one of ${AREAS.join(", ")}`);
    if (!PLAIN.includes(t.plain)) problems.push(`${at}: plain must be one of ${PLAIN.join(", ")}`);
    if (!Array.isArray(t.meets) || !t.meets.length || t.meets.some((p) => !PERSONAS.includes(p)))
      problems.push(`${at}: meets must list personas of ${PERSONAS.join(", ")}`);
    if (t.apps && (!Array.isArray(t.apps) || t.apps.some((a) => !APPS.includes(a))))
      problems.push(`${at}: apps must list apps of ${APPS.join(", ")}`);
    for (const lang of ["en", "de"]) {
      const w = t[lang];
      if (!w?.term || !w?.meaning) {
        problems.push(`${at}: ${lang}.term and ${lang}.meaning are needed`);
        continue;
      }
      const key = w.term.toLowerCase();
      if (words[lang].has(key))
        problems.push(`${at}: ${lang} "${w.term}" is also ${words[lang].get(key)}`);
      words[lang].set(key, t.id);
      for (const word of [...(w.avoid ?? []), ...(w.others ?? [])])
        if ((String(word).match(/\(/g) ?? []).length !== (String(word).match(/\)/g) ?? []).length)
          problems.push(`${at}: ${lang} "${word}" was split at a comma; quote it`);
      for (const list of ["avoid", "others"])
        if (w[list] !== undefined && !Array.isArray(w[list]))
          problems.push(`${at}: ${lang}.${list} must be a list`);
    }
  }
  for (const t of terms)
    for (const r of t.related ?? [])
      if (!ids.has(r)) problems.push(`terms (${t.id}): related "${r}" is not an id`);
  for (const [i, d] of (glossary.decisions ?? []).entries())
    if (!d?.date || !d?.question || !d?.answer)
      problems.push(`decisions[${i}]: date, question and answer are needed`);
  return problems;
}

const cell = (s) =>
  String(s ?? "")
    .replace(/[\\|]/g, "\\$&")
    .replace(/\s*\n\s*/g, " ")
    .trim();
const anchor = (lang, t) => `${lang === "de" ? "wort" : "word"}-${t.id}`;

/** The Markdown page of one language. */
export function render(glossary, lang) {
  const w = WORDS[lang];
  const byId = new Map(glossary.terms.map((t) => [t.id, t]));
  const out = [`# ${w.title}`, "", w.switch, "", ...w.lead.flatMap((p) => [p, ""]), w.legend, ""];
  out.push(`${w.updated}: ${glossary.updated}`, "");
  for (const area of AREAS) {
    const terms = glossary.terms
      .filter((t) => t.area === area)
      .sort((a, b) => a[lang].term.localeCompare(b[lang].term, lang));
    if (!terms.length) continue;
    out.push(
      `## ${w.areas[area]}`,
      "",
      `| ${w.head.join(" | ")} |`,
      `| ${w.head.map(() => "---").join(" | ")} |`,
    );
    for (const t of terms) {
      const own = t[lang];
      const other = t[lang === "de" ? "en" : "de"].term;
      const meaning = [own.meaning];
      if (own.others?.length) meaning.push(`${w.others}: ${own.others.join(", ")}.`);
      if (t.apps?.length) meaning.push(`${w.only} ${t.apps.map((a) => APP_NAMES[a]).join(", ")}.`);
      if (t.related?.length)
        meaning.push(
          "→ " +
            t.related
              .map((r) => byId.get(r))
              .map((r) => `[${r[lang].term}](#${anchor(lang, r)})`)
              .join(", "),
        );
      out.push(
        "| " +
          [
            `<a id="${anchor(lang, t)}"></a>**${own.term}** (${other})`,
            meaning.join(" "),
            w.plain[t.plain],
            t.meets.map((p) => PERSONA_NAMES[lang][p]).join(", "),
            (own.avoid ?? []).join(", "),
            (t.code ?? []).map((c) => `\`${c}\``).join(", "),
          ]
            .map(cell)
            .join(" | ") +
          " |",
      );
    }
    out.push("");
  }
  if (glossary.decisions?.length) {
    out.push(`## ${w.decisions}`, "", w.decisionsLead, "");
    for (const d of glossary.decisions)
      out.push(`- **${d.date}:** ${cell(d.question)} ${cell(d.answer)}`);
    out.push("");
  }
  return out.join("\n");
}

function main(args) {
  const glossary = load();
  const problems = check(glossary);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  let behind = false;
  for (const [lang, path] of Object.entries(PAGES)) {
    const page = render(glossary, lang);
    if (args.includes("--check")) {
      let now = "";
      try {
        now = readFileSync(path, "utf8");
      } catch {
        // missing counts as behind
      }
      if (now !== page) {
        console.error(`${path} is behind docs/glossary.yml: run node scripts/glossary.mjs`);
        behind = true;
      }
    } else writeFileSync(path, page);
  }
  if (behind) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  main(process.argv.slice(2));
