/**
 * A placeholder logo from an app's name and one colour (#356): its initials on a rounded tile, so a
 * new app has something to look at from day one. `logo.svg` is the mark itself; the pictures are for
 * the places that take no SVG.
 */
import { inkOn, isColour, onDark, rgb } from "./colours.js";
import { ico, Picture, png, segments } from "./draw.js";
import { FALLBACK, GLYPH_HEIGHT, glyphsOf, initials, type Glyph } from "./glyphs.js";

export { initials } from "./glyphs.js";
export { inkOn, isColour, onDark } from "./colours.js";

export interface LogoOptions {
  /** The app's name; the mark shows its initials. */
  readonly name: string;
  /** "#rrggbb" */
  readonly colour: string;
}

/** The mark's own size; every measure below is in these units. */
const SIZE = 64;
const RADIUS = 14;
const STROKE = 6;
/** The box the letters have to fit into, stroke included. */
const LETTERS = { width: 42, height: 32 } as const;
/** Space between two letters, in units of the glyph grid. */
const GAP = 3.6;

interface Placed {
  readonly path: string;
  readonly stroke: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** The letters side by side, as large as the box allows, in the middle of the tile. */
function place(name: string): Placed[] {
  const found = glyphsOf(initials(name)).filter((g): g is Glyph => g !== null);
  const glyphs = found.length ? found : [FALLBACK];
  const width = glyphs.reduce((sum, g) => sum + g.width, 0) + GAP * (glyphs.length - 1);
  const scale = Math.min(
    (LETTERS.height - STROKE) / GLYPH_HEIGHT,
    (LETTERS.width - STROKE) / Math.max(width, 1),
  );
  // Wide pairs such as WW are drawn smaller, so their lines get thinner too.
  const stroke = Math.min(STROKE, scale * 2.9);
  let x = (SIZE - width * scale) / 2;
  const y = (SIZE - GLYPH_HEIGHT * scale) / 2;
  return glyphs.map((g) => {
    const placed = { path: g.path, stroke, scale, x, y };
    x += (g.width + GAP) * scale;
    return placed;
  });
}

function check({ name, colour }: LogoOptions): void {
  if (!name.trim()) throw new TypeError("The logo needs the app's name.");
  if (!isColour(colour)) throw new TypeError(`The colour must look like #2f6f4f: ${colour}`);
}

const round = (n: number) => String(Math.round(n * 100) / 100);
const xml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The mark as SVG; a rule inside it follows light and dark. */
export function logoSvg(options: LogoOptions): string {
  check(options);
  const colour = options.colour.toLowerCase();
  const dark = onDark(colour);
  const placed = place(options.name);
  const path = placed
    .map(({ path: d, scale, x, y }) =>
      d.replace(
        /(-?[\d.]+) (-?[\d.]+)/gu,
        (_, px: string, py: string) => `${round(+px * scale + x)} ${round(+py * scale + y)}`,
      ),
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img">
  <title>${xml(options.name.trim())}</title>
  <style>
    .tile { fill: ${colour}; }
    .ink { fill: none; stroke: ${inkOn(colour)}; stroke-width: ${round(placed[0]?.stroke ?? STROKE)}; stroke-linecap: round; stroke-linejoin: round; }
    @media (prefers-color-scheme: dark) {
      .tile { fill: ${dark}; }
      .ink { stroke: ${inkOn(dark)}; }
    }
  </style>
  <rect class="tile" width="${SIZE}" height="${SIZE}" rx="${RADIUS}" />
  <path class="ink" d="${path}" />
</svg>
`;
}

function drawMark(
  picture: Picture,
  options: LogoOptions,
  at: { left: number; top: number; size: number; square?: boolean; letters?: number },
): void {
  const { left, top, size, square = false, letters = 1 } = at;
  const unit = size / SIZE;
  picture.box(left, top, size, size, square ? 0 : RADIUS * unit, rgb(options.colour));
  // `letters` shrinks the letters around the middle of the tile.
  const move = (v: number) => (v * letters + (SIZE * (1 - letters)) / 2) * unit;
  const placed = place(options.name);
  picture.stroke(
    placed.flatMap((p) =>
      segments(p.path, p.scale * letters * unit, left + move(p.x), top + move(p.y)),
    ),
    (placed[0]?.stroke ?? STROKE) * letters * unit,
    rgb(inkOn(options.colour)),
  );
}

/** The mark as a square picture. `square`: to the edge, for systems that cut the corners themselves. */
export function logoPng(
  options: LogoOptions,
  size: number,
  { square = false, letters = 1 }: { square?: boolean; letters?: number } = {},
): Buffer {
  check(options);
  const picture = new Picture(size, size);
  drawMark(picture, options, { left: 0, top: 0, size, square, letters });
  return png(picture);
}

/** What a link to the app shows (1280 × 640, the size GitHub asks for): the mark and the name. */
export function socialPreview(options: LogoOptions): Buffer {
  check(options);
  const picture = new Picture(1280, 640);
  picture.box(0, 0, 1280, 640, 0, [255, 255, 255]);
  const glyphs = glyphsOf(options.name.trim());
  const space = 6;
  const gap = 3.2;
  const width =
    glyphs.reduce((sum, g) => sum + (g?.width ?? space), 0) + gap * Math.max(0, glyphs.length - 1);
  const drawn = glyphs.some((g) => g !== null);
  drawMark(picture, options, { left: 520, top: drawn ? 130 : 200, size: 240 });
  if (drawn) {
    const scale = Math.min(6.4, 1040 / width);
    let x = (1280 - width * scale) / 2;
    const lines = glyphs.flatMap((g) => {
      const here = g ? segments(g.path, scale, x, 440 + (64 - GLYPH_HEIGHT * scale) / 2) : [];
      x += ((g?.width ?? space) + gap) * scale;
      return here;
    });
    picture.stroke(lines, scale * 1.35, rgb("#17202b"));
  }
  return png(picture);
}

/** Every file of the logo, by the path below the app's public folder. */
export function logoFiles(options: LogoOptions): ReadonlyMap<string, string | Buffer> {
  return new Map<string, string | Buffer>([
    ["logo.svg", logoSvg(options)],
    ["favicon.ico", ico([16, 32, 48].map((size) => ({ size, png: logoPng(options, size) })))],
    ["icons/icon-192.png", logoPng(options, 192)],
    ["icons/icon-512.png", logoPng(options, 512)],
    // Android cuts any shape out of the middle 80 %, iOS rounds the corners: both want a full square.
    ["icons/maskable-512.png", logoPng(options, 512, { square: true, letters: 0.8 })],
    ["icons/apple-touch-icon.png", logoPng(options, 180, { square: true, letters: 0.9 })],
    ["social-preview.png", socialPreview(options)],
  ]);
}
