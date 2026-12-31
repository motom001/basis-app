/**
 * Markdown of this repository as HTML for the handbook (#604): headings with the same anchors as on GitHub,
 * links that lead to the page of the handbook where there is one and to GitHub otherwise.
 */
import { existsSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { Marked } from "marked";

const GITHUB = "https://github.com/motom001/basis-app";
const SHOWCASE = /^https:\/\/basis-app\.de\/showcase\//u;

export const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** The words of a piece of HTML. */
export const plain = (html) =>
  html
    .replace(/<svg.*?<\/svg>/gsu, " ")
    .replace(/<\/?(?:a|b|code|em|kbd|span|strong)\b[^>]*>/gu, "")
    .replace(/<[^>]*>/gu, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/gu, " ")
    .trim();

/** The anchor GitHub gives a heading. */
export const anchorOf = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .trim()
    .replace(/\s/gu, "-");

const COMMENT = {
  js: String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`,
  hash: String.raw`(?<=^|\s)#[^\n]*`,
};
const COMMENTS = {
  ts: COMMENT.js,
  tsx: COMMENT.js,
  js: COMMENT.js,
  css: String.raw`\/\*[\s\S]*?\*\/`,
  c: COMMENT.js,
  sh: COMMENT.hash,
  yaml: COMMENT.hash,
  yml: COMMENT.hash,
};

/** Comments quieter, texts in colour. No more: that is enough to read by and cannot get a language wrong. */
export function highlight(code, language) {
  const comment = COMMENTS[language];
  if (!comment) return escape(code);
  const pattern = new RegExp(`(${comment})|("(?:[^"\\\\\\n]|\\\\.)*")`, "gmu");
  let html = "";
  let done = 0;
  for (const match of code.matchAll(pattern)) {
    html += escape(code.slice(done, match.index));
    html += `<span class="${match[1] ? "code-comment" : "code-text"}">${escape(match[0])}</span>`;
    done = match.index + match[0].length;
  }
  return html + escape(code.slice(done));
}

export const codeBlock = (code, language, label) =>
  `<pre class="code" tabindex="0" role="region" aria-label="${escape(label)}"><code>${highlight(code.trimEnd(), language)}</code></pre>`;

/**
 * `file` is the place of the source in the repository, `pageAt(path, hash)` the address of a page of the
 * handbook made from that file, `image(path)` the address of a picture. Returns title, HTML and the headings.
 */
export function render(source, { repository, file, lang, root, words, pageAt, image }) {
  const headings = [];
  const seen = new Map();
  let title = "";

  const target = (href) => {
    if (SHOWCASE.test(href)) return href.replace(SHOWCASE, `${root}showcase/`);
    const own = new RegExp(`^${GITHUB}/(?:blob|tree)/main/(.*)$`, "u").exec(href);
    if (href.startsWith("#") || (!own && /^[a-z]+:/u.test(href))) return href;
    const [path, hash] = (own ? own[1] : posix.join(posix.dirname(file), href)).split("#");
    const clean = path.replace(/\/$/u, "");
    const after = hash ? `#${hash}` : "";
    const page = pageAt(clean, hash);
    if (page) return page;
    if (clean.startsWith("..") || !existsSync(join(repository, clean)))
      throw new Error(`${file}: the link ${href} leads nowhere`);
    const folder = statSync(join(repository, clean)).isDirectory();
    const german = clean.replace(/(?:\.de)?\.md$/u, ".de.md");
    const best = lang === "de" && existsSync(join(repository, german)) ? german : clean;
    return `${GITHUB}/${folder ? "tree" : "blob"}/main/${best}${after}`;
  };

  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const text = plain(inner);
        if (depth === 1 && !title) {
          title = text;
          return "";
        }
        const base = anchorOf(text);
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        const id = count ? `${base}-${count}` : base;
        headings.push({ id, text, depth });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}">${inner.replace(/<\/?a\b[^>]*>/gu, "")}</a></h${depth}>\n`;
      },
      link({ href, tokens }) {
        return `<a href="${escape(target(href))}">${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) {
        if (/^[a-z]+:/u.test(href)) return `<a href="${escape(href)}">${escape(text)}</a>`;
        const { src, width, height } = image(posix.join(dirname(file), href));
        const picture = `<img src="${escape(src)}" alt="${escape(text)}" width="${width}" height="${height}" loading="lazy">`;
        // The words in a drawing have to stay readable on a phone, so it scrolls instead of shrinking.
        return href.endsWith(".svg")
          ? `<span class="drawing" tabindex="0" role="group" aria-label="${escape(words.drawing)}">${picture}</span>`
          : picture;
      },
      code({ text, lang: language }) {
        return codeBlock(text, language, words.code);
      },
      table({ header, rows }) {
        const cells = (row, tag) =>
          `<tr>${row.map((cell) => `<${tag}${tag === "th" ? ' scope="col"' : ""}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("")}</tr>`;
        return `<div class="table" tabindex="0" role="region" aria-label="${escape(words.table)}"><table><thead>${cells(header, "th")}</thead><tbody>${rows.map((row) => cells(row, "td")).join("")}</tbody></table></div>\n`;
      },
      // A checklist to read, not to tick.
      checkbox: ({ checked }) => `<span class="box">${checked ? "☑" : "☐"}</span> `,
      // Only comments (places for examples) and anchors. Anything else is shown as it was written.
      html({ text }) {
        return /^\s*(?:<!--|<a id="[\w-]+">|<\/a>)/u.test(text) ? text : escape(text);
      },
    },
  });

  // The switch between the languages stands in the header of the website.
  const html = marked.parse(
    source.replace(/^\*\*(?:English|Deutsch)\*\* · .*$|^.* · \*\*(?:English|Deutsch)\*\*$/gmu, ""),
  );
  return { title, html, headings };
}
