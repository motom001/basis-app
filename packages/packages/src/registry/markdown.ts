/**
 * A small, safe Markdown subset for README and CHANGELOG on the catalogue website: headings, paragraphs, lists,
 * tables, code blocks, inline code, bold, italics and links. Everything else is shown as text; no HTML passes through.
 */
export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Only web addresses, mail addresses and relative links; never `javascript:` and the like. */
export const safeHref = (href: string): string | null => {
  const h = href.trim();
  if (/^(https?:|mailto:)/i.test(h)) return h;
  if (/^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith("//")) return null;
  return h;
};

function inline(text: string): string {
  const parts: string[] = [];
  // Inline code first, so that its content stays as it is.
  const re = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    parts.push(escapeHtml(text.slice(last, m.index)));
    if (m[1] !== undefined) parts.push(`<code>${escapeHtml(m[1])}</code>`);
    else if (m[2] !== undefined) {
      const href = safeHref(m[3]!);
      parts.push(
        href
          ? `<a href="${escapeHtml(href)}" rel="nofollow noopener">${escapeHtml(m[2])}</a>`
          : escapeHtml(m[2]),
      );
    } else if (m[4] !== undefined) parts.push(`<strong>${escapeHtml(m[4])}</strong>`);
    else parts.push(`<em>${escapeHtml(m[5] ?? m[6]!)}</em>`);
    last = m.index + m[0].length;
  }
  parts.push(escapeHtml(text.slice(last)));
  return parts.join("");
}

/** Cells of a table row `| a | b |`; a `|` inside inline code stays in its cell. */
function cells(line: string): string[] {
  const row = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const out: string[] = [];
  let cell = "";
  let code = false;
  for (const ch of row) {
    if (ch === "`") code = !code;
    if (ch === "|" && !code) {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}
const isTableLine = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isDivider = (line: string) =>
  /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*(:?-{3,}:?\s*)?\|?\s*$/.test(line);

/**
 * Markdown to HTML. `shift` lowers headings (a README's `#` becomes `<h2>` with shift 1). With `dropTitle` a first
 * `# Title` line is left out, since the page shows the name already.
 */
export function markdown(md: string, shift = 1, dropTitle = false): string {
  const out: string[] = [];
  const text = md.replace(/\r\n?/g, "\n");
  const lines = (dropTitle ? text.replace(/^\s*# [^\n]*\n/, "") : text).split("\n");
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
    if (list)
      out.push(
        `<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`,
      );
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line.startsWith("```");
    if (fence) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i]!.startsWith("```")) code.push(lines[i]!);
      out.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (isTableLine(line) && i + 1 < lines.length && isDivider(lines[i + 1]!)) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      i++;
      while (i + 1 < lines.length && isTableLine(lines[i + 1]!)) rows.push(cells(lines[++i]!));
      out.push(
        `<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${head.map((_, n) => `<td>${inline(r[n] ?? "")}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const level = Math.min(6, h[1]!.length + shift);
      out.push(`<h${level}>${inline(h[2]!.trim())}</h${level}>`);
      continue;
    }
    const li = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      if (para.length) flush();
      const tag = /\d/.test(li[1]!) ? "ol" : "ul";
      if (list && list.tag !== tag) flush();
      list ??= { tag, items: [] };
      list.items.push(li[2]!);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (list && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (list) flush();
    para.push(line.trim());
  }
  flush();
  return out.join("\n");
}
