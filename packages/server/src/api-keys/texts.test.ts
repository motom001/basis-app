import { text, texts } from "./texts.js";

describe("API key texts", () => {
  it("has the same keys in English and German, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dict of [texts.en, texts.de])
      for (const v of Object.values(dict)) expect(v.trim()).not.toBe("");
  });

  it("fills in values and falls back to English", () => {
    expect(text("de-DE", "tooMany", { max: 50 })).toBe("Höchstens 50 Schlüssel je Benutzer.");
    expect(text("fr", "expiredKey", { date: "2026-01-02" })).toBe(
      "This API key expired on 2026-01-02.",
    );
    expect(text("en", "no.such.key")).toBe("no.such.key");
  });
});
