/**
 * Search in the app's manual for the assistant (#180). From Ablago (motom001/dms), paths
 * shared/src/handbuchsuche.ts and shared/src/listensuche.ts.
 *
 * The manual comes as sections: from the search index mkdocs puts next to every built manual
 * (`search/search_index.json`, plugin `search`), or from Markdown pages split at their headings.
 * Search runs as you type, without capitals, accents or umlaut spellings ("kuendigen", "kundigen"
 * and "kündigen" find the same); with several words every one must occur. Hits in the title come
 * first, each group in the order of the manual.
 *
 * No React and no network here: the browser and tests use it alike.
 */

import { withoutTrailing } from "../trim.js";

/** One section of the manual, as the search needs it. */
export interface ManualSection {
  /** Place in the manual, relative to its start, e.g. "backup/#restore" ("" = the start page). */
  readonly path: string;
  readonly title: string;
  /** Title of the page the section belongs to (a page: its own title). */
  readonly page: string;
  /** A whole page, not a section of one. */
  readonly isPage: boolean;
  /** Plain text, no HTML or Markdown. */
  readonly text: string;
}

/** A piece of text, marked or not. */
export interface TextPart {
  readonly text: string;
  readonly hit: boolean;
}

export interface ManualHit {
  readonly section: ManualSection;
  /** The title with the search words marked; only when a word is in the title. */
  readonly title?: readonly TextPart[];
  /** Excerpt around the first place in the text; without one the first words. */
  readonly excerpt: readonly TextPart[];
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** HTML as plain text: tags gone, entities resolved, white space folded. */
export function withoutHtml(html: string): string {
  return html
    .replace(/<[^<>]*>/gu, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/giu, (whole, name: string) => {
      if (name.startsWith("#")) {
        const hex = name[1] === "x" || name[1] === "X";
        const n = hex ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/gu, " ")
    .trim();
}

/** The first words of a text, at most `max` characters, cut at a word with "…". */
export function firstWords(text: string, max = 140): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()} …`;
}

/** Sections from a page path and an anchor: pages have no "#". */
function withPages(
  entries: readonly { path: string; title: string; text: string }[],
): ManualSection[] {
  const pages = new Map(entries.filter((e) => !e.path.includes("#")).map((e) => [e.path, e.title]));
  return entries.map((e) => {
    const isPage = !e.path.includes("#");
    const page = isPage ? e.title : (pages.get(e.path.split("#")[0] ?? "") ?? "");
    return { ...e, isPage, page };
  });
}

/**
 * Reads the search index of mkdocs (`{ config, docs: [{ location, title, text }] }`). Unknown and
 * broken entries drop out quietly; without `docs` the manual is empty.
 */
export function manualFromMkdocs(raw: unknown): ManualSection[] {
  const docs =
    raw && typeof raw === "object" && Array.isArray((raw as { docs?: unknown }).docs)
      ? (raw as { docs: unknown[] }).docs
      : [];
  return withPages(
    docs.flatMap((d) => {
      if (!d || typeof d !== "object") return [];
      const { location, title, text } = d as Record<string, unknown>;
      if (typeof location !== "string" || typeof title !== "string" || !title.trim()) return [];
      return [
        {
          path: location,
          title: withoutHtml(title),
          text: typeof text === "string" ? withoutHtml(text) : "",
        },
      ];
    }),
  );
}

/** Anchor of a heading as GitHub and mkdocs make it: lower case, words joined with "-". */
export function headingAnchor(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/gu, "-");
}

/** Markdown as plain text: code fences, links, images, emphasis and tables reduced to their words. */
export function markdownText(markdown: string): string {
  return withoutHtml(
    markdown
      .replace(/```[\s\S]*?```/gu, " ")
      .replace(/!\[[^[\]]*\]\([^()]*\)/gu, " ")
      .replace(/\[([^[\]]*)\]\([^()]*\)/gu, "$1")
      .replace(/^\s*\|?\s*:?-{3,}.*$/gmu, " ")
      .replace(/[`*]/gu, "")
      .replace(/(^|\s)_+|_+(?=\s|$)/gmu, "$1")
      .replace(/[>|#]/gu, " "),
  );
}

/**
 * The text of a Markdown heading of level 1 to 3 (`## Title ##` → `Title`), else `null`. Without one pattern for the
 * whole line, which took quadratic time on long lines (CodeQL js/polynomial-redos).
 */
function headingText(line: string): string | null {
  const level = /^#{1,3}(?=\s)/u.exec(line);
  if (!level) return null;
  const text = withoutTrailing(line.slice(level[0].length).trim(), "#").trim();
  return text || null;
}

/**
 * Markdown pages split at their headings (`#` to `###`): the first heading names the page, every
 * further one starts a section `<path>#<anchor>`. For apps without a built manual.
 */
export function manualFromMarkdown(
  pages: readonly { readonly path: string; readonly markdown: string }[],
): ManualSection[] {
  const entries: { path: string; title: string; text: string }[] = [];
  for (const { path, markdown } of pages) {
    let title = "";
    let anchor: string | null = null;
    let lines: string[] = [];
    let fenced = false;
    const flush = () => {
      if (!title) return;
      entries.push({
        path: anchor ? `${path}#${anchor}` : path,
        title,
        text: markdownText(lines.join("\n")),
      });
    };
    for (const line of markdown.split(/\r?\n/u)) {
      if (/^\s*```/u.test(line)) fenced = !fenced;
      const heading = fenced ? null : headingText(line);
      if (heading) {
        const text = markdownText(heading);
        if (!title) {
          title = text;
          lines = [];
          continue;
        }
        flush();
        title = text;
        anchor = headingAnchor(heading.replace(/\[([^[\]]*)\]\([^()]*\)/gu, "$1"));
        lines = [];
        continue;
      }
      lines.push(line);
    }
    flush();
  }
  return withPages(entries);
}

/* ---------- Search ---------- */

/** One character folded: lower case, no accents, ß as ss. */
function foldChar(c: string): string {
  return c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/gu, "ss");
}

/**
 * Text folded, with the way back: for each folded character its place in the original (from, to).
 * Also "ae", "oe", "ue" become "a", "o", "u", so "Kuendigen" finds "kündigen".
 */
export function folded(text: string): { s: string; from: number[]; to: number[] } {
  const chars: { c: string; from: number; to: number }[] = [];
  let i = 0;
  for (const c of text) {
    for (const f of foldChar(c)) chars.push({ c: f, from: i, to: i + c.length });
    i += c.length;
  }
  const out: typeof chars = [];
  for (let k = 0; k < chars.length; k++) {
    const x = chars[k];
    const next = chars[k + 1];
    if (!x) continue;
    if ((x.c === "a" || x.c === "o" || x.c === "u") && next?.c === "e") {
      out.push({ c: x.c, from: x.from, to: next.to });
      k++;
      continue;
    }
    out.push(x);
  }
  return {
    s: out.map((x) => x.c).join(""),
    from: out.map((x) => x.from),
    to: out.map((x) => x.to),
  };
}

/** Search words: split at white space, at most ten, folded. */
export function searchWords(query: string): string[] {
  return query
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 10)
    .map((w) => folded(w).s)
    .filter(Boolean);
}

/** Places of the words in a text (original positions), sorted, overlaps joined. */
function places(text: string, words: readonly string[]): [number, number][] {
  const f = folded(text);
  const found: [number, number][] = [];
  for (const w of words) {
    let at = f.s.indexOf(w);
    while (at >= 0) {
      found.push([f.from[at] ?? 0, f.to[at + w.length - 1] ?? text.length]);
      at = f.s.indexOf(w, at + w.length);
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const p of found) {
    const last = joined[joined.length - 1];
    if (last && p[0] <= last[1]) last[1] = Math.max(last[1], p[1]);
    else joined.push([p[0], p[1]]);
  }
  return joined;
}

function marked(text: string, at: readonly [number, number][]): TextPart[] {
  const parts: TextPart[] = [];
  let i = 0;
  for (const [from, to] of at) {
    if (from > i) parts.push({ text: text.slice(i, from), hit: false });
    parts.push({ text: text.slice(from, to), hit: true });
    i = to;
  }
  if (i < text.length) parts.push({ text: text.slice(i), hit: false });
  return parts;
}

/** Excerpt of `around` characters left and right of the first place, cut at words. */
function excerpt(text: string, at: readonly [number, number][], around: number): TextPart[] {
  const first = at[0];
  if (!first || text.length <= around * 2 + 20) return marked(text, at);
  let from = Math.max(0, first[0] - around);
  let to = Math.min(text.length, first[1] + around);
  if (from > 0) {
    const space = text.indexOf(" ", from);
    if (space >= 0 && space < first[0]) from = space + 1;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(" ", to);
    if (space > first[1]) to = space;
  }
  const part = text.slice(from, to);
  const inside = at
    .filter(([a, b]) => a >= from && b <= to)
    .map(([a, b]): [number, number] => [a - from, b - from]);
  const parts = marked(part, inside);
  return [
    ...(from > 0 ? [{ text: "… ", hit: false }] : []),
    ...parts,
    ...(to < text.length ? [{ text: " …", hit: false }] : []),
  ];
}

/**
 * Searches the manual: hits in the title first, then the others, each group in the order of the
 * manual. At most `max` hits; without a search word none.
 */
export function searchManual(
  sections: readonly ManualSection[],
  query: string,
  max = 8,
): ManualHit[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const inTitle: ManualHit[] = [];
  const inText: ManualHit[] = [];
  for (const section of sections) {
    const title = folded(section.title).s;
    const text = folded(section.text).s;
    if (!words.every((w) => title.includes(w) || text.includes(w))) continue;
    const titleAt = places(section.title, words);
    const textAt = places(section.text, words);
    const hit: ManualHit = {
      section,
      ...(titleAt.length ? { title: marked(section.title, titleAt) } : {}),
      excerpt: textAt.length
        ? excerpt(section.text, textAt, 48)
        : [{ text: firstWords(section.text), hit: false }],
    };
    (titleAt.length ? inTitle : inText).push(hit);
  }
  return [...inTitle, ...inText].slice(0, max);
}
