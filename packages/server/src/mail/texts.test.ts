import { localeOf, text, texts } from "./texts.js";

describe("mail texts", () => {
  it("English and German have the same keys, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const [k, v] of [...Object.entries(texts.en), ...Object.entries(texts.de)])
      expect(v.trim(), k).not.toBe("");
  });

  it("same placeholders in both languages", () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(texts.en) as Array<keyof typeof texts.en>)
      expect(names(texts.de[k]), k).toEqual(names(texts.en[k]));
  });

  it("fills placeholders, falls back to English", () => {
    expect(text("de-AT", "hint.help", { provider: "GMX" })).toBe("Hilfe von GMX");
    expect(text("fr", "hint.help", { provider: "GMX" })).toBe("Help from GMX");
    expect(text(null, "hint.help")).toBe("Help from {provider}");
    expect(localeOf("DE")).toBe("de");
  });
});
