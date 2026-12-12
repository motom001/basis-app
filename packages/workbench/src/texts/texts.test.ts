import { describe, expect, it } from "vitest";
import { createTexts, WORKBENCH_TEXTS } from "./texts.js";

describe("texts", () => {
  it("has every English text in German too, with the same placeholders", () => {
    const { de, en } = WORKBENCH_TEXTS;
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
    const holes = (text: string) => (text.match(/\{\w+\}/gu) ?? []).sort();
    for (const key of Object.keys(en))
      expect(holes(de[key] ?? ""), key).toEqual(holes(en[key] ?? ""));
  });

  it("falls back from the person's language to English, then German", () => {
    const texts = createTexts("fr", { de: { "only.de": "Nur Deutsch" } });
    expect(texts.t("workbench.group.settings")).toBe("Settings");
    expect(texts.t("only.de")).toBe("Nur Deutsch");
    expect(texts.t("missing.key")).toBe("missing.key");
    expect(createTexts("de-AT").t("workbench.group.settings")).toBe("Einstellungen");
  });

  it("lets the app's texts win and picks plurals", () => {
    const texts = createTexts("en", { en: { "workbench.group.build": "Set up" } });
    expect(texts.t("workbench.group.build")).toBe("Set up");
    expect(texts.t("workbench.count.notice", { count: 1 })).toBe("1 notice");
    expect(texts.t("workbench.count.notice", { count: 3 })).toBe("3 notices");
    expect(texts.has("workbench.count.notice")).toBe(true);
  });
});
