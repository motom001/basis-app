import { text, texts } from "./texts.js";

describe("recycle bin texts", () => {
  it("has the same keys in English and German, none empty", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
    for (const dict of [texts.en, texts.de])
      for (const v of Object.values(dict)) expect(v.trim()).not.toBe("");
  });

  it("fills in values, picks the plural and falls back to English", () => {
    expect(text("de", "switchOffConfirm", { count: 3 })).toBe(
      "Alle 3 Einträge darin werden sofort endgültig gelöscht.",
    );
    expect(text("de-AT", "switchOffConfirm", { count: 1 })).toBe(
      "Was darin liegt, wird sofort endgültig gelöscht.",
    );
    expect(text("fr", "tooMany", { max: 5000 })).toBe("At most 5000 at once.");
    expect(text("en", "no.such.key")).toBe("no.such.key");
  });
});
