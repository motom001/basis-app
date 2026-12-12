import { localeOf, text, texts } from "./texts.js";

describe("provider sign-in texts", () => {
  it("English and German have the same keys, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dictionary of [texts.en, texts.de])
      for (const value of Object.values(dictionary)) expect(value.trim()).not.toBe("");
  });

  it("fills in placeholders and falls back to English", () => {
    expect(text("de", "passwordProviderOnly", { button: "Mit Firmenkonto anmelden" })).toBe(
      "Bitte über „Mit Firmenkonto anmelden“ anmelden.",
    );
    expect(text("fr", "buttonDefault")).toBe("Sign in with company account");
  });

  it("reads the language from Accept-Language", () => {
    const r = (v: string) =>
      new Request("http://example.org", { headers: { "accept-language": v } });
    expect(localeOf(r("de-DE,de;q=0.9"))).toBe("de");
    expect(localeOf(r("en-US,de;q=0.5"))).toBe("en");
    expect(localeOf(null)).toBe("en");
  });
});
