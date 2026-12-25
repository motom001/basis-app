/**
 * The letters of the placeholder logo, drawn as strokes: one line width, round ends. So the mark
 * needs no font, looks the same everywhere, and becomes a PNG without an image library.
 *
 * Every glyph stands on a grid 10 units high (y grows downwards). A path knows only absolute
 * M (move), L (line) and C (cubic curve), which is all the rasterizer has to read.
 */
export interface Glyph {
  readonly width: number;
  readonly path: string;
}

export const GLYPH_HEIGHT = 10;

const RING = "M5 0C7.76 0 10 2.24 10 5C10 7.76 7.76 10 5 10C2.24 10 0 7.76 0 5C0 2.24 2.24 0 5 0";
const OPEN_RING =
  "M8.6 1.5C7.7 0.55 6.4 0 5 0C2.24 0 0 2.24 0 5C0 7.76 2.24 10 5 10C6.4 10 7.7 9.45 8.6 8.5";
const SMALL_RING =
  "M3.3 3.4C5.12 3.4 6.6 4.88 6.6 6.7C6.6 8.52 5.12 10 3.3 10C1.48 10 0 8.52 0 6.7C0 4.88 1.48 3.4 3.3 3.4";

const GLYPHS: Readonly<Record<string, Glyph>> = {
  A: { width: 8, path: "M0 10L4 0L8 10M1.4 6.6L6.6 6.6" },
  B: {
    width: 6.6,
    path: "M0 4.8L3.4 4.8C5 4.8 6 3.9 6 2.4C6 0.9 5 0 3.4 0L0 0L0 10L3.6 10C5.4 10 6.6 9 6.6 7.4C6.6 5.8 5.4 4.8 3.6 4.8",
  },
  C: { width: 8.6, path: OPEN_RING },
  D: { width: 8, path: "M0 0L0 10L3 10C5.8 10 8 7.8 8 5C8 2.2 5.8 0 3 0L0 0" },
  E: { width: 6, path: "M6 0L0 0L0 10L6 10M0 5L5.2 5" },
  F: { width: 6, path: "M6 0L0 0L0 10M0 5L5.2 5" },
  G: {
    width: 9.4,
    path: "M8.6 1.5C7.7 0.55 6.4 0 5 0C2.24 0 0 2.24 0 5C0 7.76 2.24 10 5 10C7.6 10 9.4 8.2 9.4 5.4L5.6 5.4",
  },
  H: { width: 7.4, path: "M0 0L0 10M7.4 0L7.4 10M0 5L7.4 5" },
  I: { width: 0, path: "M0 0L0 10" },
  J: { width: 5, path: "M5 0L5 6.8C5 8.8 4 10 2.5 10C1 10 0 9 0 7.6" },
  K: { width: 7, path: "M0 0L0 10M6.8 0L0 6.2M2.6 3.9L7 10" },
  L: { width: 5.6, path: "M0 0L0 10L5.6 10" },
  M: { width: 9, path: "M0 10L0 0L4.5 6.5L9 0L9 10" },
  N: { width: 7.6, path: "M0 10L0 0L7.6 10L7.6 0" },
  O: { width: 10, path: RING },
  P: { width: 6.5, path: "M0 10L0 0L3.5 0C5.3 0 6.5 1.1 6.5 2.8C6.5 4.5 5.3 5.6 3.5 5.6L0 5.6" },
  Q: { width: 10, path: `${RING}M6.4 6.4L10 10` },
  R: {
    width: 6.8,
    path: "M0 10L0 0L3.5 0C5.3 0 6.5 1.1 6.5 2.8C6.5 4.5 5.3 5.6 3.5 5.6L0 5.6M3.4 5.6L6.8 10",
  },
  S: {
    width: 6.4,
    path: "M6 1.7C5.5 0.6 4.5 0 3.2 0C1.5 0 0.3 1 0.3 2.5C0.3 4.1 1.6 4.6 3.2 4.95C4.9 5.3 6.4 5.9 6.4 7.5C6.4 9 5.1 10 3.3 10C1.7 10 0.5 9.3 0 8",
  },
  T: { width: 7.2, path: "M0 0L7.2 0M3.6 0L3.6 10" },
  U: { width: 7.4, path: "M0 0L0 6.3C0 8.6 1.5 10 3.7 10C5.9 10 7.4 8.6 7.4 6.3L7.4 0" },
  V: { width: 8, path: "M0 0L4 10L8 0" },
  W: { width: 11, path: "M0 0L2.8 10L5.5 1.5L8.2 10L11 0" },
  X: { width: 7.2, path: "M0 0L7.2 10M7.2 0L0 10" },
  Y: { width: 7.6, path: "M0 0L3.8 5.2L7.6 0M3.8 5.2L3.8 10" },
  Z: { width: 6.8, path: "M0 0L6.8 0L0 10L6.8 10" },
  "0": {
    width: 7,
    path: "M3.5 0C5.5 0 7 2 7 5C7 8 5.5 10 3.5 10C1.5 10 0 8 0 5C0 2 1.5 0 3.5 0",
  },
  "1": { width: 2.6, path: "M0 2L2.6 0L2.6 10" },
  "2": {
    width: 6.2,
    path: "M0.2 2.6C0.3 1 1.5 0 3.1 0C4.8 0 6 1.1 6 2.7C6 4 5.3 4.9 4.2 6L0 10L6.2 10",
  },
  "3": {
    width: 6.2,
    path: "M0.4 0L5.8 0L2.8 3.9C4.9 3.9 6.2 5.1 6.2 6.9C6.2 8.8 4.9 10 3 10C1.6 10 0.5 9.3 0 8.1",
  },
  "4": { width: 7, path: "M5.2 10L5.2 0L0 7.2L7 7.2" },
  "5": {
    width: 6.2,
    path: "M5.6 0L1 0L0.6 4.5C1.2 4 2 3.7 3 3.7C4.9 3.7 6.2 5 6.2 6.8C6.2 8.7 4.9 10 3 10C1.6 10 0.5 9.3 0 8.2",
  },
  "6": { width: 6.6, path: `M4.8 0L0.55 4.9${SMALL_RING}` },
  "7": { width: 6.2, path: "M0 0L6.2 0L2 10" },
  "8": {
    width: 6.4,
    path: "M3.2 0C4.6 0 5.6 1 5.6 2.4C5.6 3.8 4.6 4.8 3.2 4.8C1.8 4.8 0.8 3.8 0.8 2.4C0.8 1 1.8 0 3.2 0M3.2 4.8C5.1 4.8 6.4 5.8 6.4 7.4C6.4 9 5.1 10 3.2 10C1.3 10 0 9 0 7.4C0 5.8 1.3 4.8 3.2 4.8",
  },
  "9": {
    width: 6.6,
    path: "M1.8 10L6.05 5.1M3.3 0C5.12 0 6.6 1.48 6.6 3.3C6.6 5.12 5.12 6.6 3.3 6.6C1.48 6.6 0 5.12 0 3.3C0 1.48 1.48 0 3.3 0",
  },
};

/** For a name without a letter this alphabet has (Greek, Japanese …): a ring. */
export const FALLBACK: Glyph = { width: 10, path: RING };

const plain = (text: string) => text.replaceAll("ß", "ss").normalize("NFD").replace(/\p{M}/gu, "");

/** Ä, Ö and Ü: the letter with two dots above the grid (a line without length is a dot). */
const withDots = ({ width, path }: Glyph): Glyph => {
  const dot = (x: number) => `M${x} -2.8L${x} -2.8`;
  return { width, path: `${path}${dot(width / 2 - 1.7)}${dot(width / 2 + 1.7)}` };
};

/**
 * The glyphs of a text, in capitals; `null` is a space. Umlauts keep their dots, other accents go,
 * and signs the alphabet does not know are left out.
 */
export function glyphsOf(text: string): (Glyph | null)[] {
  const all = [...text.normalize("NFC").toUpperCase()].flatMap((c) => {
    if (/\s/u.test(c)) return [null];
    const glyph = GLYPHS[plain(c)];
    return glyph ? (["Ä", "Ö", "Ü"].includes(c) ? [withDots(glyph)] : [glyph]) : [];
  });
  return all.filter((g, i) => g !== null || (i > 0 && all[i - 1] !== null));
}

/**
 * One or two letters for the mark: "Pantry" gives P, "Demo pantry" DP, "GardenBook" GB. Empty when
 * the name has no letter or digit the alphabet knows.
 */
export function initials(name: string): string {
  const words = plain(name)
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
    .split(/[^A-Za-z0-9]+/u)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}
