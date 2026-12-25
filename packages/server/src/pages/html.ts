import type { Locale } from "./texts.js";

/** HTML that is already safe; everything else put into `html` is escaped. */
export class Safe {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

export function escape(value: unknown): string {
  return String(value)
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

type Part = Safe | string | number | null | undefined | false | readonly Part[];

function render(part: Part): string {
  if (part === null || part === undefined || part === false) return "";
  if (part instanceof Safe) return part.value;
  if (Array.isArray(part)) return part.map(render).join("");
  return escape(part);
}

/** Template tag: values are escaped unless they are `Safe` (or lists of them). */
export function html(strings: TemplateStringsArray, ...values: Part[]): Safe {
  let out = strings[0] ?? "";
  values.forEach((v, i) => {
    out += render(v) + (strings[i + 1] ?? "");
  });
  return new Safe(out);
}

/** Where the package serves the styles of `@basis-app/ui` and its own. */
export const ASSETS = "/_basis";

export interface LayoutOptions {
  /** A wider column, for lists such as the admin's accounts. */
  wide?: boolean;
  /** Link the app's brand colours (`/_basis/brand.css`). */
  brand?: boolean;
  /** Show the app's mark (`/_basis/logo.svg`) beside its name, and use it as the tab's icon. */
  logo?: boolean;
  /** The path the pages are served under (#160), e.g. `/auth`. */
  base?: string;
}

/**
 * An app's own look on the server's pages (#28): the accent of buttons and links, as `#rgb` or `#rrggbb`, and its
 * mark. Without an accent the colours of `@basis-app/ui` stay, light and dark.
 */
export interface Brand {
  accent?: string;
  /** Text on the accent; default white. */
  accentInk?: string;
  /** The accent in dark mode, usually lighter; without it dark mode keeps the accent of `@basis-app/ui`. */
  accentDark?: string;
  /** Text on `accentDark`; default white. */
  accentDarkInk?: string;
  /**
   * The app's mark as an SVG document (`<svg …>…</svg>`), square, shown at 28 px beside the name and as the tab's
   * icon. A `@media (prefers-color-scheme: dark)` rule inside it follows dark mode.
   */
  logo?: string;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu;

/** The style sheet for a brand; throws on a colour that is not `#hex`, so nothing else reaches the CSS. */
export function brandCss(brand: Brand): string {
  const colours = (selector: string, accent: string, ink: string) => {
    for (const colour of [accent, ink]) {
      if (!HEX.test(colour)) throw new TypeError(`Brand colour must be #rgb or #rrggbb: ${colour}`);
    }
    return `${selector} { --ba-accent: ${accent}; --ba-accent-ink: ${ink}; }`;
  };
  const css: string[] = [];
  if (brand.accent !== undefined)
    css.push(colours(":root", brand.accent, brand.accentInk ?? "#ffffff"));
  if (brand.accentDark !== undefined) {
    // The selector of tokens.css, which would win over a plain ":root".
    const root = ':root:not([data-ba-scheme="light"])';
    const dark = colours(root, brand.accentDark, brand.accentDarkInk ?? "#ffffff");
    css.push(`@media (prefers-color-scheme: dark) { ${dark} }`);
  }
  return css.map((rule) => `${rule}\n`).join("");
}

/** The mark of a brand, checked to be one SVG document of at most 64 KB; throws otherwise. */
export function brandLogo(brand: Brand): string | null {
  if (brand.logo === undefined) return null;
  const svg = brand.logo.trim();
  if (!/^<svg[\s>]/u.test(svg) || !svg.endsWith("</svg>") || svg.length > 65_536) {
    throw new TypeError("Brand logo must be one SVG document (<svg …>…</svg>) of at most 64 KB");
  }
  return svg;
}

/**
 * A whole page: works without script, styled by `@basis-app/ui` (ADR 0001, decision 8). Strict headers come from
 * `page()` in routes.
 */
export function layout(
  locale: Locale,
  title: string,
  site: string,
  body: Safe,
  options: LayoutOptions = {},
): string {
  const assets = `${options.base ?? ""}${ASSETS}`;
  return `<!DOCTYPE html>${
    html`<html lang="${locale}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="same-origin" />
        <title>${title} · ${site}</title>
        ${options.logo ? html`<link rel="icon" type="image/svg+xml" href="${assets}/logo.svg" />` : ""}
        <link rel="stylesheet" href="${assets}/ui/tokens.css" />
        <link rel="stylesheet" href="${assets}/ui/parts.css" />
        <link rel="stylesheet" href="${assets}/pages.css" />
        ${options.brand ? html`<link rel="stylesheet" href="${assets}/brand.css" />` : ""}
      </head>
      <body class="bas-page">
        <main class="bas-box${options.wide ? " bas-box--wide" : ""}">
          <p class="bas-site">
            ${
              options.logo
                ? html`<img
                    class="bas-site__logo"
                    src="${assets}/logo.svg"
                    alt=""
                    width="28"
                    height="28"
                  />`
                : ""
            }${site}
          </p>
          ${body}
        </main>
      </body>
    </html>`.value
  }`;
}

/** The few rules the pages need beyond `@basis-app/ui`. */
export const PAGES_CSS = `
.bas-page { margin: 0; min-height: 100vh; display: grid; place-items: start center; background: var(--ba-ground, #f4f5f7); font-family: var(--ba-font, system-ui, sans-serif); color: var(--ba-ink, #1d2430); }
.bas-box { width: min(440px, calc(100vw - 32px)); margin: 10vh 0 32px; display: flex; flex-direction: column; gap: 16px; }
.bas-box--wide { width: min(720px, calc(100vw - 32px)); margin-top: 6vh; }
.bas-as { position: sticky; top: 0; z-index: 1; box-sizing: border-box; width: 100%; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 16px; padding: 8px 16px; background: var(--ba-warn-soft, #faf0d9); color: var(--ba-warn, #835700); border-bottom: 1px solid currentColor; }
.bas-as p { margin: 0; font-weight: 600; }
.bas-as form { display: inline-flex; }
.bas-box h2 { margin: 0; font-size: 1.125rem; }
.bas-box section { display: flex; flex-direction: column; gap: 12px; }
.bas-field select { font: inherit; padding: 8px 10px; border: 1px solid var(--ba-input-border, #868f9d); border-radius: var(--ba-radius, 6px); background: var(--ba-surface, #fff); color: inherit; }
.bas-box a.ba-button, .bas-box .ba-entries > li { box-sizing: border-box; }
.bas-box section p, .bas-box .ba-card p { margin: 0; }
.bas-box .ba-button-row { align-items: center; }
.bas-item { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.bas-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.bas-actions form { display: inline-flex; }
.bas-tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.bas-tag { font-size: 0.8125rem; padding: 2px 8px; border-radius: 999px; background: var(--ba-sunken, #f5f6f8); color: var(--ba-muted, #5a6475); }
.bas-tag--warn { background: var(--ba-warn-soft, #faf0d9); color: var(--ba-warn, #835700); }
.bas-qr { width: 200px; height: 200px; align-self: center; }
.bas-key, .bas-codes { font-family: var(--ba-mono, ui-monospace, monospace); }
.bas-codes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 24px; margin: 0; padding: 16px; list-style: none; }
.bas-copy { font: inherit; font-family: var(--ba-mono, ui-monospace, monospace); width: 100%; padding: 8px 10px; border: 1px solid var(--ba-input-border, #868f9d); border-radius: var(--ba-radius, 6px); background: var(--ba-surface, #fff); color: inherit; box-sizing: border-box; }
@media print { .bas-page { background: #fff; } .bas-noprint { display: none; } }
.bas-site { margin: 0; font-weight: 600; color: var(--ba-muted, #5b6472); display: flex; align-items: center; gap: 8px; }
.bas-site__logo { width: 28px; height: 28px; flex: none; }
.bas-box h1 { margin: 0; font-size: 1.5rem; }
.bas-box form { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
.bas-box form > .bas-field, .bas-box form > .ba-card, .bas-box form > .ba-notice { align-self: stretch; }
.bas-box .ba-entries { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.bas-box .ba-entry__sub { margin: 0; }
.bas-field { display: flex; flex-direction: column; gap: 4px; }
.bas-field input { font: inherit; padding: 8px 10px; border: 1px solid var(--ba-input-border, #868f9d); border-radius: var(--ba-radius, 6px); background: var(--ba-surface, #fff); color: inherit; }
.bas-check { display: flex; gap: 8px; align-items: center; }
.bas-muted { color: var(--ba-muted, #5b6472); margin: 0; }
.bas-inline { display: inline; }
`;

export function button(
  label: string,
  kind: "primary" | "secondary" | "danger" = "secondary",
  name?: string,
  value?: string,
): Safe {
  const cls = kind === "secondary" ? "ba-button" : `ba-button ba-button--${kind}`;
  return html`<button
    type="submit"
    class="${cls}"
    ${name ? html` name="${name}" value="${value ?? ""}"` : ""}
  >
    <span class="ba-button__label">${label}</span>
  </button>`;
}

export function notice(tone: "good" | "bad" | "info" | "warn", message: string): Safe {
  return html`<p class="ba-notice ba-notice--${tone}" role="${tone === "bad" ? "alert" : "status"}">
    ${message}
  </p>`;
}
