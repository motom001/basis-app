/**
 * A small Markdown parser for texts that packages and apps bring along (README, CHANGELOG, help).
 * It covers what such texts use: headings, paragraphs, lists (also nested and numbered), tables,
 * block quotes, code blocks, rules, bold, italic, strikethrough, code, links and line breaks.
 *
 * It never produces HTML. The result is a plain tree that `Markdown` turns into React elements, so
 * raw HTML in the text stays visible text and nothing in a package can run a script. Links are
 * kept only for http, https and mailto; images are not loaded, only named as a link.
 */

export type Align = "left" | "center" | "right" | null;

export type Inline =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "strong" | "em" | "del"; readonly children: readonly Inline[] }
  | { readonly kind: "link"; readonly href: string; readonly children: readonly Inline[] }
  | { readonly kind: "break" };

export type Block =
  | { readonly kind: "heading"; readonly level: number; readonly children: readonly Inline[] }
  | { readonly kind: "paragraph"; readonly children: readonly Inline[] }
  | { readonly kind: "code"; readonly text: string; readonly lang: string }
  | { readonly kind: "rule" }
  | { readonly kind: "quote"; readonly children: readonly Block[] }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly start: number;
      readonly tight: boolean;
      readonly items: readonly (readonly Block[])[];
    }
  | {
      readonly kind: "table";
      readonly align: readonly Align[];
      readonly head: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    };

/** Lists and quotes deeper than this are read as plain paragraphs. */
const MAX_DEPTH = 8;

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const BULLET = /^( {0,3})([-*+])( {1,4}|\t|$)/;
const ORDERED = /^( {0,3})(\d{1,9})([.)])( {1,4}|\t|$)/;
const DELIMITER_ROW = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;

/** Turns Markdown into blocks. */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
  return blocks(lines, 0);
}

function blank(line: string): boolean {
  return line.trim() === "";
}

interface Marker {
  readonly ordered: boolean;
  readonly sign: string;
  readonly start: number;
  /** Columns from the start of the line to the content of the item. */
  readonly indent: number;
  readonly rest: string;
}

function marker(line: string): Marker | null {
  const bullet = BULLET.exec(line);
  if (bullet) {
    const [all, lead, sign, gap] = bullet as unknown as [string, string, string, string];
    const indent = gap === "" || gap.length > 4 ? lead.length + 2 : all.length;
    return { ordered: false, sign, start: 1, indent, rest: line.slice(all.length) };
  }
  const ordered = ORDERED.exec(line);
  if (ordered) {
    const [all, lead, digits, sign, gap] = ordered as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    const indent = gap === "" || gap.length > 4 ? lead.length + digits.length + 2 : all.length;
    return {
      ordered: true,
      sign,
      start: Number(digits),
      indent,
      rest: line.slice(all.length),
    };
  }
  return null;
}

/** A line that ends a paragraph because it starts a block of its own. */
function startsBlock(line: string): boolean {
  if (FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
  const item = marker(line);
  return item !== null && !blank(item.rest) && (!item.ordered || item.start === 1);
}

function cells(row: string): string[] {
  let text = row.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const out: string[] = [];
  let cell = "";
  let tick = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\" && text[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (c === "`") {
      let run = 0;
      while (text[i + run] === "`") run++;
      tick = tick === 0 ? run : tick === run ? 0 : tick;
      cell += "`".repeat(run);
      i += run - 1;
    } else if (c === "|" && tick === 0) {
      out.push(cell.trim());
      cell = "";
    } else {
      cell += c;
    }
  }
  out.push(cell.trim());
  return out;
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return null;
}

function blocks(lines: readonly string[], depth: number): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (blank(line)) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const [, mark, lang] = fence as unknown as [string, string, string];
      const indent = line.length - line.trimStart().length;
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const next = lines[i]!;
        const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(next);
        if (close && close[1]![0] === mark[0] && close[1]!.length >= mark.length) {
          i++;
          break;
        }
        const lead = next.length - next.trimStart().length;
        body.push(next.slice(Math.min(lead, indent)));
        i++;
      }
      out.push({ kind: "code", text: body.join("\n"), lang });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      out.push({
        kind: "heading",
        level: heading[1]!.length,
        children: parseInline(heading[2] ?? ""),
      });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      out.push({ kind: "rule" });
      i++;
      continue;
    }

    if (depth < MAX_DEPTH && QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && !blank(lines[i]!)) {
        const next = lines[i]!;
        if (QUOTE.test(next)) inner.push(next.replace(QUOTE, ""));
        else if (startsBlock(next)) break;
        else inner.push(next);
        i++;
      }
      out.push({ kind: "quote", children: blocks(inner, depth + 1) });
      continue;
    }

    const first = marker(line);
    if (depth < MAX_DEPTH && first) {
      const items: string[][] = [];
      let tight = true;
      let gapBefore = false;
      while (i < lines.length) {
        const head = marker(lines[i]!);
        if (!head || head.ordered !== first.ordered || head.sign !== first.sign) break;
        if (gapBefore) tight = false;
        const item = [head.rest];
        i++;
        let lastBlank = blank(head.rest);
        while (i < lines.length) {
          const next = lines[i]!;
          const lead = next.length - next.trimStart().length;
          if (blank(next)) {
            item.push("");
            lastBlank = true;
            i++;
          } else if (lead >= head.indent) {
            item.push(next.slice(head.indent));
            lastBlank = false;
            i++;
          } else if (!lastBlank && !startsBlock(next) && !marker(next)) {
            item.push(next.trim());
            i++;
          } else {
            break;
          }
        }
        gapBefore = false;
        while (item.length > 1 && blank(item[item.length - 1]!)) {
          item.pop();
          gapBefore = true;
        }
        if (item.slice(1).some(blank)) tight = false;
        items.push(item);
      }
      out.push({
        kind: "list",
        ordered: first.ordered,
        start: first.start,
        tight,
        items: items.map((item) => blocks(item, depth + 1)),
      });
      continue;
    }

    const next = lines[i + 1];
    if (line.includes("|") && next !== undefined && DELIMITER_ROW.test(next)) {
      const head = cells(line);
      const align = cells(next).map(alignOf);
      if (head.length === align.length) {
        const rows: (readonly Inline[])[][] = [];
        i += 2;
        while (i < lines.length && !blank(lines[i]!) && lines[i]!.includes("|")) {
          const row = cells(lines[i]!);
          rows.push(head.map((_, n) => parseInline(row[n] ?? "")));
          i++;
        }
        out.push({ kind: "table", align, head: head.map((c) => parseInline(c)), rows });
        continue;
      }
    }

    const para: string[] = [line];
    i++;
    let level = 0;
    while (i < lines.length) {
      const more = lines[i]!;
      if (blank(more)) break;
      const setext = SETEXT.exec(more);
      if (setext) {
        level = setext[1]![0] === "=" ? 1 : 2;
        i++;
        break;
      }
      if (startsBlock(more)) break;
      if (more.includes("|") && lines[i + 1] !== undefined && DELIMITER_ROW.test(lines[i + 1]!)) {
        break;
      }
      para.push(more);
      i++;
    }
    const children = paragraph(para);
    out.push(level ? { kind: "heading", level, children } : { kind: "paragraph", children });
  }
  return out;
}

/** The lines of a paragraph: a line ending in two spaces or a backslash breaks, others flow on. */
function paragraph(lines: readonly string[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((raw, n) => {
    const last = n === lines.length - 1;
    let line = raw.trim();
    const hard = !last && (/ {2,}$/.test(raw) || line.endsWith("\\"));
    if (hard && line.endsWith("\\")) line = line.slice(0, -1);
    out.push(...parseInline(line));
    if (!last) out.push(hard ? { kind: "break" } : { kind: "text", text: " " });
  });
  return merge(out);
}

/** Only these links are kept; anything else (javascript:, data:, relative paths) stays text. */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  if (/^https?:\/\/[^\s/?#]+/i.test(href) || /^mailto:[^\s@]+@[^\s@]+$/i.test(href)) return href;
  return null;
}

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const BARE_URL = /^https?:\/\/[^\s<>]*[^\s<>.,:;"')\]!?*_~]/i;
const AUTOLINK = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i;
const EMAIL_AUTOLINK = /^<([^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+)>/;

function merge(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    const prev = out[out.length - 1];
    if (node.kind === "text" && prev?.kind === "text") {
      out[out.length - 1] = { kind: "text", text: prev.text + node.text };
    } else if (node.kind !== "text" || node.text !== "") {
      out.push(node);
    }
  }
  return out;
}

/** The closing run of `delim` after `from`, not after a space, and for `_` not inside a word. */
function closer(text: string, delim: string, from: number): number {
  const c = delim[0]!;
  for (let j = from; j <= text.length - delim.length; j++) {
    if (text[j] === "\\") {
      j++;
      continue;
    }
    if (text[j] === "`") {
      let run = 0;
      while (text[j + run] === "`") run++;
      const end = text.indexOf("`".repeat(run), j + run);
      if (end !== -1) j = end + run - 1;
      continue;
    }
    if (!text.startsWith(delim, j)) continue;
    if (delim.length === 1 && (text[j + 1] === c || text[j - 1] === c)) {
      // part of a longer run: skip the whole run
      while (text[j + 1] === c) j++;
      continue;
    }
    if (/\s/.test(text[j - 1] ?? " ")) continue;
    if (c === "_" && /\w/.test(text[j + delim.length] ?? "")) continue;
    return j;
  }
  return -1;
}

/** The end of a link label that starts after `[` at `from`, or -1. */
function labelEnd(text: string, from: number): number {
  let depth = 1;
  for (let j = from; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") j++;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return j;
  }
  return -1;
}

/** Destination and length of `(url "title")` at `at`, or null. */
function destination(text: string, at: number): { url: string; length: number } | null {
  if (text[at] !== "(") return null;
  let depth = 1;
  for (let j = at + 1; j < text.length; j++) {
    const c = text[j];
    if (c === "\\") j++;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) {
      const inner = text.slice(at + 1, j).trim();
      const url = /^<([^<>]*)>/.exec(inner)?.[1] ?? inner.split(/\s+/)[0] ?? "";
      return { url, length: j - at + 1 };
    }
  }
  return null;
}

/** Turns one line or cell of Markdown into inline parts. */
export function parseInline(text: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
  };
  const nested = (inner: string) =>
    depth < MAX_DEPTH ? parseInline(inner, depth + 1) : [{ kind: "text" as const, text: inner }];

  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const rest = text.slice(i);

    if (c === "\\" && PUNCTUATION.test(text[i + 1] ?? "")) {
      plain += text[i + 1];
      i += 2;
      continue;
    }

    if (c === "`") {
      let run = 0;
      while (text[i + run] === "`") run++;
      const fence = "`".repeat(run);
      let end = text.indexOf(fence, i + run);
      while (end !== -1 && text[end + run] === "`") {
        let skip = end;
        while (text[skip] === "`") skip++;
        end = text.indexOf(fence, skip);
      }
      if (end === -1) {
        plain += fence;
        i += run;
        continue;
      }
      let code = text.slice(i + run, end);
      if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) {
        code = code.slice(1, -1);
      }
      flush();
      out.push({ kind: "code", text: code });
      i = end + run;
      continue;
    }

    if (c === "!" && text[i + 1] === "[") {
      const end = labelEnd(text, i + 2);
      const dest = end === -1 ? null : destination(text, end + 1);
      if (dest) {
        const alt = text.slice(i + 2, end) || dest.url;
        const href = safeHref(dest.url);
        flush();
        out.push(
          href
            ? { kind: "link", href, children: [{ kind: "text", text: alt }] }
            : { kind: "text", text: alt },
        );
        i = end + 1 + dest.length;
        continue;
      }
    }

    if (c === "[") {
      const end = labelEnd(text, i + 1);
      const dest = end === -1 ? null : destination(text, end + 1);
      if (dest) {
        const label = nested(text.slice(i + 1, end));
        const href = safeHref(dest.url);
        flush();
        if (href) out.push({ kind: "link", href, children: label });
        else out.push(...label);
        i = end + 1 + dest.length;
        continue;
      }
    }

    if (c === "<") {
      const auto = AUTOLINK.exec(rest);
      const mail = auto ? null : EMAIL_AUTOLINK.exec(rest);
      const found = auto ?? mail;
      const href = found && safeHref(auto ? found[1]! : `mailto:${found[1]}`);
      if (found && href) {
        flush();
        out.push({ kind: "link", href, children: [{ kind: "text", text: found[1]! }] });
        i += found[0].length;
        continue;
      }
    }

    if ((c === "h" || c === "H") && !/\w/.test(text[i - 1] ?? "")) {
      const bare = BARE_URL.exec(rest);
      const href = bare && safeHref(bare[0]);
      if (bare && href) {
        flush();
        out.push({ kind: "link", href, children: [{ kind: "text", text: bare[0] }] });
        i += bare[0].length;
        continue;
      }
    }

    if (c === "*" || c === "_" || c === "~") {
      let run = 0;
      while (text[i + run] === c) run++;
      const opensWord = !/\s/.test(text[i + run] ?? " ");
      const intraword = c === "_" && /\w/.test(text[i - 1] ?? "");
      const tries: [string, "strong" | "em" | "del"][] =
        c === "~"
          ? [["~~", "del"]]
          : run >= 2
            ? [
                [c + c, "strong"],
                [c, "em"],
              ]
            : [[c, "em"]];
      let done = false;
      if (opensWord && !intraword) {
        for (const [delim, kind] of tries) {
          if (run < delim.length) continue;
          const start = i + delim.length;
          const end = closer(text, delim, start + 1);
          if (end === -1) continue;
          flush();
          out.push({ kind, children: nested(text.slice(start, end)) });
          i = end + delim.length;
          done = true;
          break;
        }
      }
      if (done) continue;
      plain += c.repeat(run);
      i += run;
      continue;
    }

    plain += c;
    i++;
  }
  flush();
  return merge(out);
}
