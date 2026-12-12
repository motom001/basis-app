import { text, texts } from "./texts.js";

describe("service account texts", () => {
  it("has the same keys in English and German, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dict of [texts.en, texts.de])
      for (const v of Object.values(dict)) expect(v.trim()).not.toBe("");
  });

  it("fills in values, picks the plural and falls back to English", () => {
    expect(text("de", "groupPackages", { count: 1 })).toBe("1 Paket");
    expect(text("de-AT", "groupPackages", { count: 4 })).toBe("4 Pakete");
    expect(text("fr", "ofPackage", { name: "Notes" })).toBe(
      "Service account of the package “Notes”",
    );
    expect(text("en", "no.such.key")).toBe("no.such.key");
  });
});
