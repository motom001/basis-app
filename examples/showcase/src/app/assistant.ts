/**
 * The assistant of the showcase (#180): the manual is basis-app's own (`docs/manual`), read from
 * Markdown at build time; links open the pages on GitHub. "Ask" has no AI behind it: a made-up
 * provider answers from the manual search, and every answer is marked as an example.
 */
import {
  manualFromMarkdown,
  searchManual,
  type AssistantAsk,
  type AssistantManual,
  type ManualSection,
} from "@basis-app/workbench";

export const DOCS = "https://github.com/motom001/basis-app/blob/main/docs/manual/";
const WHOLE = "https://github.com/motom001/basis-app/tree/main/docs/manual";

/** Every page of the manual, English and German, loaded when the tab is first opened. */
const PAGES = import.meta.glob<string>("../../../../docs/manual/*.md", {
  query: "?raw",
  import: "default",
});

/** The pages of one language: `x.de.md` in German, `x.md` otherwise. */
export async function manualPages(
  language: string,
  pages: Readonly<Record<string, () => Promise<string>>> = PAGES,
): Promise<{ path: string; markdown: string }[]> {
  const german = language.startsWith("de");
  const chosen = Object.keys(pages)
    .filter((p) => p.endsWith(".de.md") === german)
    .sort();
  return Promise.all(
    chosen.map(async (p) => ({
      path: p.slice(p.lastIndexOf("/") + 1),
      // The language switch on top of each page is no content.
      markdown: (await pages[p]!())
        .replace(/^\*\*English\*\*.*$/mu, "")
        .replace(/^\[English\].*$/mu, ""),
    })),
  );
}

export function showcaseManual(language: string): AssistantManual {
  const name = language.startsWith("de") ? "Handbuch von basis-app" : "basis-app manual";
  let sections: Promise<ManualSection[]> | null = null;
  return {
    name,
    href: (path) => (path ? `${DOCS}${path}` : WHOLE),
    load: () => (sections ??= manualPages(language).then(manualFromMarkdown)),
  };
}

const SAY = {
  en: {
    lead: "Ask about basis-app, e.g. “How do I restore a backup?”",
    placeholder: "Ask the showcase … e.g. How do I restore a backup?",
    note: "Example only: the showcase has no AI connected. It answers from a search in the manual. In an app, a package plugs in its own service here.",
    found:
      "No AI is connected here, so this is a made-up example answer. The manual says about it in “{title}”: {text}",
    none: "No AI is connected here, so this is a made-up example answer. The manual has nothing on that; try other words.",
  },
  de: {
    lead: "Frag etwas zu basis-app, z. B. „Wie stelle ich eine Sicherung wieder her?“",
    placeholder: "Frag den Showcase … z. B. Wie stelle ich eine Sicherung wieder her?",
    note: "Nur ein Beispiel: Am Showcase hängt keine KI. Er antwortet aus einer Suche im Handbuch. In einer App steckt hier ein Paket seinen eigenen Dienst ein.",
    found:
      "Hier ist keine KI angebunden, deshalb ist das eine ausgedachte Beispielantwort. Das Handbuch sagt dazu in „{title}“: {text}",
    none: "Hier ist keine KI angebunden, deshalb ist das eine ausgedachte Beispielantwort. Im Handbuch steht dazu nichts; versuch andere Wörter.",
  },
} as const;

/** Words that carry no meaning for the search ("how do I …"). */
const SMALL = new Set(
  "a an and are can do does for how i in is it me my of on or the to what when where which who why with you your ich du ein eine einen der die das den dem des und oder wie was wo wann warum wer kann ich mich mir mein meine ist sind zu im in am an auf mit für von".split(
    " ",
  ),
);

export function showcaseAsk(language: string, manual: AssistantManual): AssistantAsk {
  const say = language.startsWith("de") ? SAY.de : SAY.en;
  return {
    lead: say.lead,
    placeholder: say.placeholder,
    note: say.note,
    async ask(question, _before, signal) {
      const sections = (await manual.load()) ?? [];
      // A short pause, as if someone thought about it.
      await new Promise((r) => setTimeout(r, 500));
      if (signal.aborted) throw new Error("aborted");
      const words = question
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 2 && !SMALL.has(w));
      // The section with most words found, the first one when equal.
      const scored = sections
        .map((s, i) => ({
          s,
          i,
          n: words.filter((w) => searchManual([s], w, 1).length > 0).length,
        }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n || a.i - b.i)
        .slice(0, 3);
      const best = scored[0]?.s;
      if (!best) return { text: say.none, example: true };
      const text =
        best.text.length > 320 ? `${best.text.slice(0, 320).replace(/\s\S*$/u, "")} …` : best.text;
      return {
        text: say.found.replace("{title}", best.title).replace("{text}", text),
        example: true,
        sources: scored.map((x) => ({
          title: x.s.isPage || !x.s.page ? x.s.title : `${x.s.page} › ${x.s.title}`,
          href: manual.href(x.s.path),
        })),
      };
    },
  };
}
