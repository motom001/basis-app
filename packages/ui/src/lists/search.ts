/**
 * Search in a list the page has already loaded (after Ablago's list search, #622): every word has to be
 * found somewhere in an entry, and each hit knows where. Case, accents and the ways to write an umlaut do
 * not matter: "kuendigen", "kundigen" and "kündigen" find the same.
 */
export interface SearchSource {
  /** Where this text stands, ready to show, such as "Note"; empty for the title. */
  readonly where: string;
  readonly text: string;
  /** The name of the entry itself: marked in the title, not listed as a place. */
  readonly title?: boolean | undefined;
}

/** A piece of a text, marked or not. */
export interface TextPart {
  readonly text: string;
  readonly hit: boolean;
}

export interface FoundPlace {
  readonly where: string;
  readonly parts: readonly TextPart[];
}

export interface SearchHit<T> {
  readonly item: T;
  /** The title with what was found in it; undefined when nothing was. */
  readonly title: readonly TextPart[] | undefined;
  /** Where else it was found. */
  readonly places: readonly FoundPlace[];
}

type Range = [from: number, to: number];

/** Longer texts show only what stands around the first hit. */
const WHOLE = 80;
const AROUND = 32;

export const searchWords = (query: string): string[] =>
  query.trim().split(/\s+/u).filter(Boolean).slice(0, 10);

/** The text made simple, and for each simple letter where it stands in the original. */
function simple(text: string): { readonly text: string; readonly at: readonly Range[] } {
  const letters: { letter: string; at: Range }[] = [];
  let index = 0;
  for (const char of text) {
    const at: Range = [index, index + char.length];
    const plain = char
      .toLowerCase()
      .normalize("NFKD")
      .replaceAll(/[\u0300-\u036F]/gu, "")
      .replaceAll("ß", "ss");
    for (const letter of plain) {
      const last = letters.at(-1);
      // "ae", "oe" and "ue" are the long way to write an umlaut.
      if (letter === "e" && last && "aou".includes(last.letter) && last.at[1] === index)
        last.at = [last.at[0], at[1]];
      else letters.push({ letter, at });
    }
    index += char.length;
  }
  return { text: letters.map((one) => one.letter).join(""), at: letters.map((one) => one.at) };
}

/** Where the words stand in the original, sorted and joined. */
function rangesOf(text: string, words: readonly string[]): Range[] {
  const plain = simple(text);
  const found: Range[] = [];
  for (const word of words) {
    let from = word ? plain.text.indexOf(word) : -1;
    while (from >= 0) {
      const first = plain.at[from];
      const last = plain.at[from + word.length - 1];
      if (first && last) found.push([first[0], last[1]]);
      from = plain.text.indexOf(word, from + word.length);
    }
  }
  const joined: Range[] = [];
  for (const [from, to] of found.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}

function split(text: string, ranges: readonly Range[]): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    if (from > at) parts.push({ text: text.slice(at, from), hit: false });
    parts.push({ text: text.slice(from, to), hit: true });
    at = to;
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false });
  return parts;
}

/** Short texts whole, long ones as "… when you have to cancel it …", cut between words. */
function excerpt(source: string, ranges: readonly Range[]): TextPart[] {
  const text = source.replaceAll(/\s/gu, " ");
  const first = ranges[0];
  if (text.length <= WHOLE || !first) return split(text, ranges);
  let from = Math.max(0, first[0] - AROUND);
  let to = Math.min(text.length, first[1] + AROUND);
  if (from > 0) {
    const gap = text.indexOf(" ", from);
    if (gap >= 0 && gap < first[0]) from = gap + 1;
  }
  if (to < text.length) {
    const gap = text.lastIndexOf(" ", to);
    if (gap >= first[1]) to = gap;
  }
  const inside = ranges
    .filter(([a, b]) => a >= from && b <= to)
    .map(([a, b]): Range => [a - from, b - from]);
  return [
    ...(from > 0 ? [{ text: "… ", hit: false }] : []),
    ...split(text.slice(from, to), inside),
    ...(to < text.length ? [{ text: " …", hit: false }] : []),
  ];
}

/** The text with the words of the search marked. */
export const markWords = (text: string, query: string): TextPart[] =>
  split(
    text,
    rangesOf(
      text,
      searchWords(query).map((word) => simple(word).text),
    ),
  );

/** The same for a longer text: only what stands around the first word; without a hit its first words. */
export function markExcerpt(text: string, query: string): TextPart[] {
  const ranges = rangesOf(
    text,
    searchWords(query).map((word) => simple(word).text),
  );
  if (ranges.length > 0 || text.length <= WHOLE) return excerpt(text, ranges);
  const gap = text.lastIndexOf(" ", WHOLE);
  return [{ text: `${text.slice(0, gap > 0 ? gap : WHOLE)} …`, hit: false }];
}

/** What fits, in the order it had. Without a word everything does. */
export function searchList<T>(
  items: readonly T[],
  sources: (item: T) => readonly SearchSource[],
  query: string,
): SearchHit<T>[] {
  const words = searchWords(query).map((word) => simple(word).text);
  if (words.length === 0) return items.map((item) => ({ item, title: undefined, places: [] }));
  const hits: SearchHit<T>[] = [];
  for (const item of items) {
    const all = sources(item).map((source) => ({
      ...source,
      ranges: rangesOf(source.text, words),
    }));
    const texts = all.map((source) => simple(source.text).text);
    if (!words.every((word) => texts.some((text) => text.includes(word)))) continue;
    const found = all.filter((source) => source.ranges.length > 0);
    const title = found.find((source) => source.title);
    hits.push({
      item,
      title: title && split(title.text, title.ranges),
      places: found
        .filter((source) => !source.title)
        .map(({ where, text, ranges }) => ({ where, parts: excerpt(text, ranges) })),
    });
  }
  return hits;
}
