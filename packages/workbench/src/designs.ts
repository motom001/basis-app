/**
 * Designs: a base (automatic, light, dark, contrast), a primary and a secondary colour, a logo, a
 * wordmark and own CSS. Every other colour is derived here, and a colour is pushed towards black or
 * white until it is readable on its background (WCAG 4.5:1, 7:1 in the contrast design). The result
 * is a set of `--ba-*` tokens of `@basis-app/ui`. From Ablago (motom001/dms), paths
 * web/src/design.ts and server/src/oberflaeche/designs.ts. Shared by server and browser.
 */

import type { AreaDefinition } from "./areas.js";

/** The Workbench area for designs; the app adds it to its areas. */
export const DESIGNS = "designs";
export const DESIGNS_AREA: AreaDefinition = {
  path: DESIGNS,
  icon: "palette",
  group: "settings",
  from: "household",
  middle: true,
  help: "designs/",
};

export const BASES = ["automatic", "light", "dark", "contrast"] as const;
export type Base = (typeof BASES)[number];

export interface DesignLogo {
  readonly sha256: string;
  readonly mime: string;
  readonly size: number;
  /** The app's own mark (`AppBrand`), not one somebody uploaded: it follows the app's updates. */
  readonly app?: true;
}

export interface Design {
  readonly id: string;
  /** Empty for the built-in designs: shown as the name of their base in the person's language. */
  readonly name: string;
  readonly base: Base;
  /** "#RRGGBB" */
  readonly primary: string;
  readonly secondary: string;
  readonly css: string;
  /** Text beside the logo: `null` = the app's name, "" = the logo only. */
  readonly wordmark: string | null;
  readonly logo: DesignLogo | null;
}

/** What a person edits; id and logo are kept by the server. */
export type DesignInput = Omit<Design, "id" | "logo">;

export const NAME_MAX = 60;
export const WORDMARK_MAX = 30;
export const CSS_MAX = 50_000;
export const LOGO_MAX = 1024 * 1024;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;

/** Brand colours of the family: blue and green, with their readable forms on dark. */
export const BRAND = {
  blue: "#1F4E79",
  blueDark: "#8DB8E0",
  green: "#2B7656",
  greenDark: "#6CC39B",
} as const;

/** The four built-in designs, created when an installation has none yet. */
export const BUILT_IN_DESIGNS: readonly Design[] = BASES.map((base) => ({
  id: base,
  name: "",
  base,
  primary: base === "contrast" ? "#0040A0" : BRAND.blue,
  secondary: base === "contrast" ? "#006B3C" : BRAND.green,
  css: "",
  wordmark: null,
  logo: null,
}));

/**
 * An app's own look (#356): its colours and its mark in every design nobody has changed yet, so an
 * installation starts in the app's look and not in the family's.
 */
export interface AppBrand {
  /** "#RRGGBB" */
  readonly primary?: string;
  /** "#RRGGBB" */
  readonly secondary?: string;
  /** The mark as an SVG document or as the bytes of an image. */
  readonly logo?: string | Uint8Array;
}

/* ---------- Colours ---------- */

const COLOUR = /^#[0-9a-f]{6}$/iu;
export const isColour = (value: string) => COLOUR.test(value);

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: readonly number[]) =>
  `#${c
    .map((x) =>
      Math.round(Math.max(0, Math.min(255, x)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase();

/** `a` mixed with the share `amount` (0…1) of `b`. */
export function mix(a: string, b: string, amount: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex(x.map((v, i) => v + ((y[i] ?? 0) - v) * amount));
}

const luminance = (h: string) => {
  const [r = 0, g = 0, b = 0] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two colours (1…21). */
export function contrast(a: string, b: string): number {
  const [x = 0, y = 0] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Pushes a colour towards black or white until it reaches `target` on `background`. */
export function readable(colour: string, background: string, target = 4.5): string {
  const towards = luminance(background) > 0.4 ? "#000000" : "#FFFFFF";
  let result = colour;
  for (let amount = 0.08; contrast(result, background) < target && amount <= 1; amount += 0.08)
    result = mix(colour, towards, amount);
  if (contrast(result, background) < target) result = towards;
  return result;
}

const inkOn = (colour: string) =>
  contrast(colour, "#FFFFFF") >= contrast(colour, "#111111") ? "#FFFFFF" : "#111111";

/** Token values without the `--ba-` prefix, plus `color-scheme`. */
export type Palette = Readonly<Record<string, string>>;

/* The neutral values of @basis-app/ui's tokens.css, light and dark. */
const LIGHT: Palette = {
  ground: "#ECEFF3",
  surface: "#FFFFFF",
  sunken: "#F5F6F8",
  ink: "#17202B",
  muted: "#5A6475",
  line: "#D8DDE4",
  "line-strong": "#C3CAD4",
  "input-border": "#868F9D",
  bad: "#B42318",
  "bad-soft": "#FBE9E7",
  warn: "#835700",
  "warn-soft": "#FAF0D9",
};
const DARK: Palette = {
  ground: "#11151B",
  surface: "#1A2029",
  sunken: "#151A22",
  ink: "#E5E9EF",
  muted: "#98A2B2",
  line: "#2B3340",
  "line-strong": "#3A4452",
  "input-border": "#646E7E",
  bad: "#F28B82",
  "bad-soft": "#3A1F1E",
  warn: "#E3B655",
  "warn-soft": "#34291A",
};
/* Contrast: light with stronger values; input borders 7:1 on white. */
const CONTRAST: Palette = {
  ground: "#FFFFFF",
  surface: "#FFFFFF",
  sunken: "#F0F0F0",
  ink: "#000000",
  muted: "#262626",
  line: "#6B6B6B",
  "line-strong": "#000000",
  "input-border": "#595959",
  bad: "#A00000",
  "bad-soft": "#FFE5E5",
  warn: "#6B4300",
  "warn-soft": "#FFF1D6",
};
const NEUTRAL = { light: LIGHT, dark: DARK, contrast: CONTRAST } as const;

/** Every colour of a design for one fixed base. */
export function palette(
  base: Exclude<Base, "automatic">,
  primary: string,
  secondary: string,
): Palette {
  const n = NEUTRAL[base];
  const dark = base === "dark";
  const target = base === "contrast" ? 7 : 4.5;
  const surface = n.surface as string;
  // The family's blue and green: on dark their brand values, not a computed, greyish lighter form.
  const accentBase = dark && primary.toUpperCase() === BRAND.blue ? BRAND.blueDark : primary;
  const accent = readable(accentBase, surface, target);
  const goodSoft = mix(surface, secondary, dark ? 0.24 : 0.12);
  const goodBase = dark && secondary.toUpperCase() === BRAND.green ? BRAND.greenDark : secondary;
  // Green also stands on its own soft background (tag "good"): readable on both.
  const good = readable(readable(goodBase, goodSoft, target), surface, target);
  return {
    ...n,
    accent,
    "accent-ink": inkOn(accent),
    "accent-soft": mix(surface, primary, dark ? 0.24 : 0.12),
    good,
    "good-soft": goodSoft,
    highlight: accent,
    "color-scheme": dark ? "dark" : "light",
  };
}

const block = (p: Palette) =>
  Object.entries(p)
    .map(([k, v]) => (k === "color-scheme" ? `color-scheme: ${v};` : `--ba-${k}: ${v};`))
    .join(" ");

/* Stronger than tokens.css (`:root`, `:root:not([data-ba-scheme])`), so a design always wins. */
const ROOT = ":root:root:root";

/** Removes "<" so own CSS can never leave a `<style>` element (the server refuses it anyway). */
const safeCss = (css: string) => css.replaceAll("<", "\\3C ");

/** The CSS of a design; `withCss = false` leaves the own CSS out (the rescue way). */
export function designCss(
  design: Pick<Design, "base" | "primary" | "secondary" | "css">,
  withCss = true,
): string {
  const { base, primary, secondary } = design;
  const parts =
    base === "automatic"
      ? [
          `${ROOT} { ${block(palette("light", primary, secondary))} }`,
          `@media (prefers-color-scheme: dark) { ${ROOT}:not([data-ba-scheme="light"]) { ${block(palette("dark", primary, secondary))} } }`,
          `${ROOT}[data-ba-scheme="dark"] { ${block(palette("dark", primary, secondary))} }`,
        ]
      : [`${ROOT} { ${block(palette(base, primary, secondary))} }`];
  if (base === "contrast")
    parts.push(
      `${ROOT} { --ba-radius: 4px; } :focus-visible { outline-width: 3px; } a { text-decoration: underline; }`,
    );
  if (withCss && design.css.trim())
    parts.push(`/* Own CSS of the design */\n${safeCss(design.css)}`);
  return parts.join("\n");
}

/* ---------- Checking what comes in ---------- */

/** Text keys of the problems found, empty when all is well. */
export type DesignProblem =
  | "name-missing"
  | "name-too-long"
  | "base-unknown"
  | "primary-invalid"
  | "secondary-invalid"
  | "css-too-long"
  | "css-angle-bracket"
  | "wordmark-too-long";

/** Cleans and checks an edited design. */
export function cleanDesign(
  input: unknown,
  { builtIn = false }: { readonly builtIn?: boolean } = {},
): { readonly design: DesignInput; readonly problems: readonly DesignProblem[] } {
  const x = (input ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const name = text(x.name).trim();
  const base = text(x.base) as Base;
  const primary = text(x.primary).trim().toUpperCase();
  const secondary = text(x.secondary).trim().toUpperCase();
  const css = text(x.css);
  const wordmark =
    x.wordmark === null || x.wordmark === undefined
      ? null
      : text(x.wordmark).replace(/\s+/gu, " ").trim();
  const problems: DesignProblem[] = [];
  if (!name && !builtIn) problems.push("name-missing");
  if (name.length > NAME_MAX) problems.push("name-too-long");
  if (!BASES.includes(base)) problems.push("base-unknown");
  if (!isColour(primary)) problems.push("primary-invalid");
  if (!isColour(secondary)) problems.push("secondary-invalid");
  if (css.length > CSS_MAX) problems.push("css-too-long");
  if (css.includes("<")) problems.push("css-angle-bracket");
  if (wordmark !== null && wordmark.length > WORDMARK_MAX) problems.push("wordmark-too-long");
  return { design: { name, base, primary, secondary, css, wordmark }, problems };
}

/**
 * Does the text start with an SVG element, after an optional XML declaration and comments? Without
 * a nested regular expression: one could be made very slow with many comments (ReDoS).
 */
export function isSvg(text: string): boolean {
  let t = text.trimStart();
  if (t.slice(0, 5).toLowerCase() === "<?xml") {
    const end = t.indexOf("?>");
    if (end < 0) return false;
    t = t.slice(end + 2).trimStart();
  }
  while (t.startsWith("<!--")) {
    const end = t.indexOf("-->", 4);
    if (end < 0) return false;
    t = t.slice(end + 3).trimStart();
  }
  return /^<svg[\s>]/iu.test(t);
}

const SVG_REFUSED = [
  /<script/iu,
  /<foreignObject/iu,
  /\son[a-z]+\s*=/iu,
  /javascript:/iu,
  /<!ENTITY/iu,
  /<!DOCTYPE/iu,
  /<(iframe|embed|object|link|meta|style)\b/iu,
  /(xlink:)?href\s*=\s*["']\s*(?!#)/iu,
  /url\(\s*["']?\s*(?!#)/iu,
  /@import/iu,
];

export type LogoCheck =
  | { readonly mime: (typeof LOGO_TYPES)[number] }
  | { readonly problem: "logo-empty" | "logo-too-big" | "logo-type" | "logo-svg-unsafe" };

/**
 * The image type from the content; SVG only without scripts, events and outside references.
 * `trusted`: the app's own mark, whose SVG may hold a `<style>` that follows light and dark.
 */
export function checkLogo(
  bytes: Uint8Array,
  { trusted = false }: { readonly trusted?: boolean } = {},
): LogoCheck {
  if (bytes.length === 0) return { problem: "logo-empty" };
  if (bytes.length > LOGO_MAX) return { problem: "logo-too-big" };
  const head = String.fromCharCode(...bytes.subarray(0, 12));
  if (bytes[0] === 0x89 && head.slice(1, 4) === "PNG") return { mime: "image/png" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg" };
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return { mime: "image/webp" };
  const text = new TextDecoder().decode(bytes);
  if (isSvg(text))
    return !trusted && SVG_REFUSED.some((r) => r.test(text))
      ? { problem: "logo-svg-unsafe" }
      : { mime: "image/svg+xml" };
  return { problem: "logo-type" };
}

/** A design for lists and the person's choice: no CSS. */
export interface DesignSummary {
  readonly id: string;
  readonly name: string;
  readonly base: Base;
  readonly primary: string;
  readonly secondary: string;
}

export const summary = (d: Design): DesignSummary => ({
  id: d.id,
  name: d.name,
  base: d.base,
  primary: d.primary,
  secondary: d.secondary,
});

/** Logo and wordmark shown in the header, the tab and on the sign-in page. */
export interface Brand {
  /** `null` = the app's name. */
  readonly wordmark: string | null;
  /** Address of the logo, or `null` for the app's own symbol. */
  readonly logo: string | null;
}
