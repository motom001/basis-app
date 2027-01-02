/**
 * Markdown as HTML for the website of an app: headings with the same anchors as on GitHub, links that lead to the
 * page of the website where there is one and to GitHub otherwise, tables and code that scroll on a phone.
 * The files keep reading well on GitHub.
 */
import { existsSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { Marked } from "marked";

export const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Without drawings: cut by hand, because a pattern for it takes very long on a file with many open tags. */
function withoutDrawings(html) {
  const [first, ...rest] = html.split("<svg");
  return rest.reduce((text, part) => {
    const end = part.indexOf("</svg>");
    return `${text} ${end < 0 ? "" : part.slice(end + "</svg>".length)}`;
  }, first);
}

/** The words of a piece of HTML. */
export const plain = (html) =>
  withoutDrawings(html)
    .replace(/<\/?(?:a|b|code|em|kbd|span|strong)\b[^<>]*>/gu, "")
    .replace(/<[^<>]*>/gu, " ")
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
    html += `<span class="ba-site-pre__${match[1] ? "comment" : "text"}">${escape(match[0])}</span>`;
    done = match.index + match[0].length;
  }
  return html + escape(code.slice(done));
}

export const codeBlock = (code, language, label) =>
  `<pre class="ba-site-pre" tabindex="0" role="region" aria-label="${escape(label)}"><code>${highlight(code.trimEnd(), language)}</code></pre>`;

export const WORDS = {
  de: { code: "Code", table: "Tabelle", drawing: "Grafik, seitlich verschiebbar" },
  en: { code: "Code", table: "Table", drawing: "Drawing, scrolls sideways" },
};

/** Only comments and anchors. Anything else is shown as it was written. */
const knownHtml = (text) =>
  /^\s*(?:<!--|<a id="[\w-]+">|<\/a>)/u.test(text) ? text : escape(text);

export function render(
  source,
  {
    root,
    file,
    github,
    lang,
    pageAt,
    image,
    words = WORDS[lang],
    link = () => undefined,
    html: own = () => undefined,
  },
) {
  const headings = [];
  const seen = new Map();
  let title = "";

  const target = (href) => {
    const known = link(href);
    if (known !== undefined) return known;
    const main = ["blob", "tree"].find((kind) => href.startsWith(`${github}/${kind}/main/`));
    if (href.startsWith("#") || (!main && /^[a-z][a-z\d+.-]*:/iu.test(href))) return href;
    const [path, hash] = (
      main ? href.slice(`${github}/${main}/main/`.length) : posix.join(posix.dirname(file), href)
    ).split("#");
    const clean = decodeURIComponent(path).replace(/\/$/u, "");
    const page = pageAt(clean, hash);
    if (page) return page;
    if (clean.startsWith("..") || !existsSync(join(root, clean)))
      throw new Error(`${file}: the link ${href} leads nowhere`);
    const folder = statSync(join(root, clean)).isDirectory();
    const german = clean.replace(/(?:\.de)?\.md$/u, ".de.md");
    const best = lang === "de" && existsSync(join(root, german)) ? german : clean;
    return `${github}/${folder ? "tree" : "blob"}/main/${best}${hash ? `#${hash}` : ""}`;
  };

  const picture = (href, text, shown) => {
    if (/^[a-z]+:/u.test(href)) return `<a href="${escape(href)}">${escape(text)}</a>`;
    const { src, width, height } = image(posix.join(posix.dirname(file), href));
    const size = width && height ? ` width="${width}" height="${height}"` : "";
    const style = shown ? ` style="width: ${shown}px"` : "";
    const drawn = `<img src="${escape(src)}" alt="${escape(text)}"${size}${style} loading="lazy">`;
    // The words in a drawing have to stay readable on a phone, so it scrolls instead of shrinking.
    return href.endsWith(".svg")
      ? `<span class="ba-site-drawing" tabindex="0" role="group" aria-label="${escape(words.drawing)}">${drawn}</span>`
      : drawn;
  };
  /** A picture with a width, which Markdown cannot say: `<img src="a.png" width="300" alt="…">`. */
  const shownPicture = (html) => {
    const tag = /^\s*<img\b([^<>]*)>\s*$/u.exec(html)?.[1];
    if (tag === undefined) return undefined;
    const say = (name) => new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag)?.[1];
    const [src, alt, width] = [say("src"), say("alt"), say("width")];
    if (!src || !alt) throw new Error(`${file}: a picture needs src and alt: ${html.trim()}`);
    return picture(src, alt, /^\d+$/u.test(width ?? "") ? width : undefined);
  };

  const film = (href, { href: poster, text }) => {
    const { src, width, height } = image(posix.join(posix.dirname(file), poster));
    const size = width && height ? ` width="${width}" height="${height}"` : "";
    return `<video class="ba-site-film" controls preload="none" playsinline src="${escape(href)}" poster="${escape(src)}" aria-label="${escape(text)}"${size}></video>`;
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
        return `<h${depth} id="${id}"><a class="ba-site-anchor" href="#${id}">${inner.replace(/<\/?a\b[^<>]*>/gu, "")}</a></h${depth}>\n`;
      },
      link({ href, tokens }) {
        // A picture that leads to a film is the film. Nothing of it is loaded before somebody starts it.
        if (/\.(?:mp4|webm)$/iu.test(href) && tokens.length === 1 && tokens[0].type === "image")
          return film(href, tokens[0]);
        return `<a href="${escape(target(href))}">${this.parser.parseInline(tokens)}</a>`;
      },
      image: ({ href, text }) => picture(href, text),
      code({ text, lang: language }) {
        return codeBlock(text, language, words.code);
      },
      table({ header, rows }) {
        const cells = (row, tag) =>
          `<tr>${row.map((cell) => `<${tag}${tag === "th" ? ' scope="col"' : ""}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join("")}</tr>`;
        return `<div class="ba-site-table" tabindex="0" role="region" aria-label="${escape(words.table)}"><table><thead>${cells(header, "th")}</thead><tbody>${rows.map((row) => cells(row, "td")).join("")}</tbody></table></div>\n`;
      },
      // A checklist to read, not to tick.
      checkbox: ({ checked }) => `<span class="ba-site-tick">${checked ? "☑" : "☐"}</span> `,
      html({ text }) {
        return own(text) ?? shownPicture(text) ?? knownHtml(text);
      },
    },
  });

  // The switch between the languages stands in the header of the website.
  const html = marked.parse(
    source.replace(/^\*\*(?:English|Deutsch)\*\* · .*$|^.* · \*\*(?:English|Deutsch)\*\*$/gmu, ""),
  );
  return { title, html, headings };
}
