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

/**
 * A whole page: works without script, styled by `@basis-app/ui` (ADR 0001, decision 8). Strict headers come from
 * `page()` in routes.
 */
export function layout(locale: Locale, title: string, site: string, body: Safe): string {
  return `<!DOCTYPE html>${
    html`<html lang="${locale}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <title>${title} · ${site}</title>
        <link rel="stylesheet" href="${ASSETS}/ui/tokens.css" />
        <link rel="stylesheet" href="${ASSETS}/ui/parts.css" />
        <link rel="stylesheet" href="${ASSETS}/pages.css" />
      </head>
      <body class="bas-page">
        <main class="bas-box">
          <p class="bas-site">${site}</p>
          ${body}
        </main>
      </body>
    </html>`.value
  }`;
}

/** The few rules the pages need beyond `@basis-app/ui`. */
export const PAGES_CSS = `
.bas-page { margin: 0; min-height: 100vh; display: grid; place-items: start center; background: var(--ba-canvas, #f4f5f7); font-family: var(--ba-font, system-ui, sans-serif); color: var(--ba-ink, #1d2430); }
.bas-box { width: min(440px, calc(100vw - 32px)); margin: 10vh 0 32px; display: flex; flex-direction: column; gap: 16px; }
.bas-site { margin: 0; font-weight: 600; color: var(--ba-ink-soft, #5b6472); }
.bas-box h1 { margin: 0; font-size: 1.5rem; }
.bas-box form { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
.bas-box form > .bas-field, .bas-box form > .ba-card, .bas-box form > .ba-notice { align-self: stretch; }
.bas-box .ba-entries { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.bas-box .ba-entry__sub { margin: 0; }
.bas-field { display: flex; flex-direction: column; gap: 4px; }
.bas-field input { font: inherit; padding: 8px 10px; border: 1px solid var(--ba-line, #c9ced6); border-radius: var(--ba-radius, 6px); background: var(--ba-surface, #fff); color: inherit; }
.bas-check { display: flex; gap: 8px; align-items: center; }
.bas-muted { color: var(--ba-ink-soft, #5b6472); margin: 0; }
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
