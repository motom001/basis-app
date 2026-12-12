import { localeOf, text, texts } from "./texts.js";

describe("admin mode texts", () => {
  it("English and German have the same keys, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dictionary of [texts.en, texts.de])
      for (const value of Object.values(dictionary)) expect(value.trim()).not.toBe("");
  });

  it("fills in placeholders, names the app and falls back to English", () => {
    expect(text("de", "start", { app: "Ablago" })).toBe("Ablago verwalten");
    expect(text("de", "start")).toBe("Die App verwalten");
    expect(text("en", "notAdmin")).toBe("You may not administer the app.");
    expect(text("fr", "minutesLeft", { minutes: 14 })).toBe("14 min left");
  });

  it("reads the language from Accept-Language", () => {
    const r = (v: string) =>
      new Request("http://example.org", { headers: { "accept-language": v } });
    expect(localeOf(r("de-DE,de;q=0.9"))).toBe("de");
    expect(localeOf(null)).toBe("en");
  });
});
