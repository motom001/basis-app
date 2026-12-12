import { textPdf, textWidth, winAnsi, wrap } from "./pdf.js";
import {
  EMERGENCY_CODE_LENGTH,
  codeInGroups,
  confusedLine,
  newEmergencyCode,
  normalizeEmergencyCode,
  sheetAddress,
  sheetBlocks,
  sheetPdf,
} from "./sheet.js";
import { localeOf, text, texts } from "./texts.js";

describe("encryption texts", () => {
  it("English and German have the same keys, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dictionary of [texts.en, texts.de])
      for (const value of Object.values(dictionary)) expect(value.trim()).not.toBe("");
  });

  it("fills in placeholders, falls back to English and reads Accept-Language", () => {
    expect(text("de", "emergencyWait", { seconds: 30 })).toBe(
      "Bitte 30 Sekunden warten, dann ist eine neue Eingabe möglich.",
    );
    expect(text("fr", "stateReady")).toBe("present");
    const r = new Request("http://example.org", { headers: { "accept-language": "de-DE,de" } });
    expect(localeOf(r)).toBe("de");
  });
});

describe("pdf writer", () => {
  it("writes WinAnsi with umlauts, quotes and dashes", () => {
    expect(winAnsi("Schlüssel „ä“ – ß €")).toBe("Schl\xfcssel \x84\xe4\x93 \x96 \xdf \x80");
    expect(winAnsi("a → b ✓ 漢")).toBe("a -> b + ?");
  });

  it("measures and wraps text", () => {
    expect(textWidth("Ab", "regular", 10)).toBeCloseTo(12.23, 1);
    expect(textWidth("AAAA", "mono", 10)).toBe(24);
    const lines = wrap("one two three four five six", "regular", 10, 50);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, "regular", 10)).toBeLessThanOrEqual(50);
    expect(wrap("x".repeat(80), "mono", 10, 60).every((l) => l.length <= 10)).toBe(true);
  });

  it("makes a valid one-page PDF with a correct cross-reference table", () => {
    const pdf = textPdf(
      [
        { text: "Notfallblatt (Test) \\ ok", font: "bold", size: 20 },
        { text: "Größe", before: 4 },
      ],
      { title: "Prüfung" },
    );
    const s = pdf.toString("latin1");
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("(Notfallblatt \\(Test\\) \\\\ ok) Tj");
    expect(s).toContain("(Gr\xf6\xdfe) Tj");
    expect(s).toContain("/Count 1");
    const xref = Number(/startxref\n(\d+)/u.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gmu)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});

describe("emergency sheet", () => {
  it("makes codes of 28 characters and reads them back however typed", () => {
    const code = newEmergencyCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{28}$/u);
    expect(newEmergencyCode()).not.toBe(code);
    expect(normalizeEmergencyCode(codeInGroups(code).toLowerCase())).toBe(code);
    expect(normalizeEmergencyCode(` ${code.slice(0, 4)} ${code.slice(4)} `)).toBe(code);
    expect(normalizeEmergencyCode(code.slice(1))).toBeNull();
    expect(normalizeEmergencyCode(`O${code.slice(1)}`)).toBeNull();
    expect(normalizeEmergencyCode(42)).toBeNull();
    expect(EMERGENCY_CODE_LENGTH).toBe(28);
  });

  it("names easily confused characters per group", () => {
    expect(confusedLine("en", "abcd0lxy")).toBe("Easily confused: group 2: 0 zero, l small L");
    expect(confusedLine("de", "abcd")).toBeNull();
  });

  it("writes addresses without credentials and without http://", () => {
    expect(sheetAddress("https://sam:pw@demo.example.org/")).toBe("https://demo.example.org");
    expect(sheetAddress("http://nas.home.arpa:8080")).toBe("nas.home.arpa:8080");
  });

  it("holds key, fingerprint, address and code in the downloader's language", () => {
    const data = {
      locale: "de" as const,
      app: "Demo",
      version: "1.0",
      by: "Sam",
      at: Date.UTC(2026, 11, 12, 9),
      timeZone: "Europe/Berlin",
      keyText: "A".repeat(43),
      fingerprint: "ABCD-EF01-2345-6789",
      address: "http://nas.home.arpa:8080",
      emergencyPath: "/emergency",
      code: "2".repeat(28),
    };
    const all = sheetBlocks(data)
      .map((b) => b.text)
      .join("\n");
    expect(all).toContain("Notfallblatt · Demo");
    expect(all).toContain("12. Dezember 2026 um 10:00");
    expect(all).toContain("von Sam");
    expect(all).toContain("AAAA AAAA");
    expect(all).toContain("Fingerabdruck: ABCD-EF01-2345-6789");
    expect(all).toContain("nas.home.arpa:8080/emergency");
    expect(all).toContain("2222-2222-2222-2222-2222-2222-2222");
    const en = sheetBlocks({ ...data, locale: "en", address: "" })
      .map((b) => b.text)
      .join("\n");
    expect(en).toContain("Emergency sheet");
    expect(en).toContain("with /emergency at the end");
    const pdf = sheetPdf(data).toString("latin1");
    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf).toContain("Schl\xfcssel");
  });
});
