/** The search of the handbook without the page around it. An entry is [page, anchor, heading, text]. */

/** Case and accents do not matter. Same length as the text, so places in it can be marked. */
export const fold = (text) =>
  Array.from(text, (char) => {
    const plain = char.normalize("NFD")[0].toLowerCase();
    return plain.length === char.length ? plain : char;
  }).join("");

export const wordsOf = (query) => fold(query).split(/\s+/u).filter(Boolean);

function worth(text, word, begins, inside) {
  const place = text.indexOf(word);
  if (place < 0) return 0;
  return place === 0 || /[^\p{L}\p{N}]/u.test(text[place - 1]) ? begins : inside;
}

/** The best places first: every word has to be in the name of the page, the heading or the text. */
export function find({ pages, entries }, query, most = 12) {
  const words = wordsOf(query);
  if (words.length === 0) return { count: 0, hits: [] };
  const hits = [];
  for (const [page, anchor, heading, text] of entries) {
    const name = fold(pages[page].title);
    const head = fold(heading);
    const body = fold(text);
    let points = 0;
    for (const word of words) {
      const point =
        worth(head, word, 12, 6) + worth(name, word, anchor ? 3 : 20, 2) + worth(body, word, 2, 1);
      if (point === 0) {
        points = 0;
        break;
      }
      points += point;
    }
    if (points === 0) continue;
    if (head === words.join(" ") || (!anchor && name === words.join(" "))) points += 10;
    hits.push({ page: pages[page], anchor, heading, text, points });
  }
  hits.sort((a, b) => b.points - a.points);
  return { count: hits.length, hits: hits.slice(0, most) };
}

/** The part of the text around the first word found. */
export function excerpt(text, words, length = 130) {
  const folded = fold(text);
  const places = words.map((word) => folded.indexOf(word)).filter((place) => place >= 0);
  const first = places.length ? Math.min(...places) : 0;
  let from = Math.max(0, first - 40);
  if (from > 0) from = text.indexOf(" ", from) + 1 || from;
  if (from > first) from = first;
  const to = Math.min(text.length, from + length);
  return `${from > 0 ? "… " : ""}${text.slice(from, to).trim()}${to < text.length ? " …" : ""}`;
}

/** The text in pieces: [words, found or not]. */
export function pieces(text, words) {
  const folded = fold(text);
  const marks = Array.from({ length: text.length }, () => false);
  for (const word of words)
    for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + word.length))
      marks.fill(true, i, i + word.length);
  const result = [];
  for (let i = 0; i < text.length; i++) {
    const last = result.at(-1);
    if (last && last[1] === marks[i]) last[0] += text[i];
    else result.push([text[i], marks[i]]);
  }
  return result;
}
