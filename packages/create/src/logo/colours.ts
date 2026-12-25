/** The colours of the mark, worked out from the one colour a person gives. */

export const isColour = (value: string) => /^#[0-9a-f]{6}$/iu.test(value);

export type Rgb = readonly [number, number, number];

export const rgb = (hex: string): Rgb => {
  const at = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return [at(1), at(3), at(5)];
};

const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast of two colours (1 … 21). */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** White or near-black, whichever reads better on the colour. */
export const inkOn = (colour: string) =>
  contrast(colour, "#ffffff") >= contrast(colour, "#111111") ? "#ffffff" : "#111111";

/** The surface of the dark designs of `@basis-app/ui`, on which the dark mark stands. */
const DARK_SURFACE = "#1a2029";

/** The colour for dark surfaces: lightened until it stands out as well as text does (4.5:1). */
export function onDark(colour: string): string {
  let result = colour.toLowerCase();
  for (let share = 0.05; contrast(result, DARK_SURFACE) < 4.5 && share <= 1; share += 0.05)
    result = `#${rgb(colour)
      .map((v) =>
        Math.round(v + (255 - v) * share)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  return result;
}
