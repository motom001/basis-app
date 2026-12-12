// From Ablago (motom001/dms), server/src/pdf/notfallblatt.ts – there drawn with pdf-lib; here a small writer
// without dependencies: one A4 page, text only, the built-in fonts Helvetica, Helvetica-Bold and Courier in
// WinAnsiEncoding (German umlauts, ß, typographic quotes and dashes).

/** One paragraph of the page. */
export interface PdfBlock {
  text: string;
  font?: "regular" | "bold" | "mono";
  /** Font size in points; default 10. */
  size?: number;
  /** Space above in points; default 0. */
  before?: number;
  /** Indent from the left margin in points. */
  indent?: number;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;

/** Widths of ASCII 32–126 in 1/1000 em (Adobe's AFM files). */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
/** Widths of some characters beyond ASCII (same in both weights, close enough for wrapping). */
const WIDE: Readonly<Record<string, number>> = {
  "–": 556,
  "—": 1000,
  "…": 1000,
  "•": 350,
  "“": 500,
  "”": 500,
  "„": 500,
  "‘": 278,
  "’": 278,
  "‚": 278,
  ß: 611,
  "€": 556,
  "·": 278,
  "→": 584,
};

/** WinAnsiEncoding (Windows-1252) bytes for characters outside Latin-1 that it holds. */
const CP1252: Readonly<Record<string, number>> = {
  "€": 0x80,
  "‚": 0x82,
  "„": 0x84,
  "…": 0x85,
  "‹": 0x8b,
  "›": 0x9b,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "™": 0x99,
};
/** Characters WinAnsi lacks, written as something close. */
const REPLACE: Readonly<Record<string, string>> = { "→": "->", "←": "<-", "✓": "+", " ": " " };

/** Text as WinAnsi bytes in a latin1 string; anything WinAnsi cannot show becomes "?". */
export function winAnsi(value: string): string {
  let out = "";
  for (const raw of value.normalize("NFC")) {
    for (const ch of REPLACE[raw] ?? raw) {
      const code = ch.codePointAt(0)!;
      if (CP1252[ch] !== undefined) out += String.fromCharCode(CP1252[ch]);
      else if ((code >= 32 && code < 127) || (code >= 160 && code <= 255)) out += ch;
      else out += "?";
    }
  }
  return out;
}

/** Width of a text in points. */
export function textWidth(value: string, font: PdfBlock["font"], size: number): number {
  if (font === "mono") return [...value].length * 600 * (size / 1000);
  const table = font === "bold" ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const raw of value) {
    const code = raw.codePointAt(0)!;
    if (code >= 32 && code <= 126) units += table[code - 32]!;
    else if (WIDE[raw] !== undefined) units += WIDE[raw];
    else {
      const base = raw.normalize("NFD")[0] ?? "";
      const b = base.codePointAt(0) ?? 0;
      units += b >= 32 && b <= 126 ? table[b - 32]! : 556;
    }
  }
  return units * (size / 1000);
}

/** Breaks a paragraph into lines that fit `width`; a word longer than a line is cut. */
export function wrap(value: string, font: PdfBlock["font"], size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/ +/u)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, font, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      let rest = word;
      while (textWidth(rest, font, size) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && textWidth(rest.slice(0, cut), font, size) > width) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

const escapeText = (value: string) => value.replace(/[\\()]/gu, (c) => `\\${c}`);
const FONT_NAME = { regular: "F1", bold: "F2", mono: "F3" } as const;

/**
 * One A4 page with the paragraphs from top to bottom; what does not fit on the page is left out (the caller
 * keeps the content short). Returns the PDF file.
 */
export function textPdf(blocks: readonly PdfBlock[], info: { title: string }): Buffer {
  const ops: string[] = [];
  let y = PAGE_HEIGHT - MARGIN;
  outer: for (const block of blocks) {
    const font = block.font ?? "regular";
    const size = block.size ?? 10;
    const indent = block.indent ?? 0;
    const leading = size * 1.3;
    y -= block.before ?? 0;
    for (const line of wrap(block.text, font, size, PAGE_WIDTH - 2 * MARGIN - indent)) {
      y -= leading;
      if (y < MARGIN) break outer;
      if (!line) continue;
      ops.push(
        `BT /${FONT_NAME[font]} ${size} Tf ${(MARGIN + indent).toFixed(2)} ${y.toFixed(2)} Td (${escapeText(winAnsi(line))}) Tj ET`,
      );
    }
  }
  const content = ops.join("\n");
  const font = (base: string) =>
    `<< /Type /Font /Subtype /Type1 /BaseFont /${base}${base === "Courier" ? "" : " /Encoding /WinAnsiEncoding"} >>`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    font("Helvetica"),
    font("Helvetica-Bold"),
    font("Courier"),
    `<< /Title (${escapeText(winAnsi(info.title))}) /Producer (basis-app) >>`,
  ];
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
