import { describe, expect, it } from "vitest";
import {
  checkPackTexts,
  coverage,
  languageFor,
  languageName,
  placeholders,
  readLanguageSetting,
  withoutPlural,
} from "./languages.js";

const source = {
  "demo.hello": "Hallo {name}",
  "demo.items_one": "{count} Eintrag",
  "demo.items_other": "{count} Einträge",
  "demo.command": "demo <GET|POST>",
  "demo.plain": "Einfach",
};

describe("language setting", () => {
  it("always allows German and the installation language, drops unknown ones", () => {
    expect(readLanguageSetting(null)).toEqual({ installation: "de", allowed: ["de", "en"] });
    expect(readLanguageSetting({ installation: "en", allowed: ["fr"] })).toEqual({
      installation: "en",
      allowed: ["de", "en"],
    });
    expect(
      readLanguageSetting({ installation: "fr", allowed: ["fr"] }, ["de", "en", "fr"]),
    ).toEqual({
      installation: "fr",
      allowed: ["de", "fr"],
    });
  });

  it("picks the person's choice, then the browser's, then the installation's", () => {
    const setting = { installation: "de", allowed: ["de", "en"] };
    expect(languageFor(setting, "en")).toBe("en");
    expect(languageFor(setting, "fr", "en-GB,en;q=0.8")).toBe("en");
    expect(languageFor(setting, null, "fr-FR,fr")).toBe("de");
    expect(languageFor(setting, undefined, null)).toBe("de");
  });

  it("names languages", () => {
    expect(languageName("fr", "de")).toBe("Französisch");
    expect(languageName("fr", "fr")).toBe("français");
  });
});

describe("language packs", () => {
  it("knows placeholders and plural keys", () => {
    expect(placeholders("{b} and {a} and {b}")).toEqual(["a", "b"]);
    expect(withoutPlural("demo.items_few")).toBe("demo.items");
  });

  it("keeps what fits, drops what no longer fits this version", () => {
    const { texts, dropped, problems } = checkPackTexts(source, {
      "demo.hello": "Bonjour {name}",
      "demo.items_one": "{count} entrée",
      "demo.items_few": "{count} entrées",
      "demo.command": "démo <GET|POST>",
      "demo.gone": "Plus là",
      "demo.plain": "Simple {extra}",
    });
    expect(problems).toEqual([]);
    expect(texts).toEqual({
      "demo.hello": "Bonjour {name}",
      "demo.items_one": "{count} entrée",
      "demo.items_few": "{count} entrées",
      "demo.command": "démo <GET|POST>",
    });
    expect(dropped).toEqual(["demo.gone", "demo.plain"]);
  });

  it("refuses HTML, control characters, non-texts and too long texts", () => {
    const { problems } = checkPackTexts(source, {
      "demo.hello": "<b>Bonjour</b> {name}",
      "demo.plain": "a\u0007b",
      "demo.items_one": 3,
      "demo.items_other": "x".repeat(4001),
    });
    expect(problems).toEqual([
      "demo.hello: angle brackets (HTML)",
      "demo.plain: control characters",
      "demo.items_one: not a text",
      "demo.items_other: longer than 4000 characters",
    ]);
  });

  it("counts coverage by base keys, rounded down", () => {
    expect(coverage(source, { "demo.hello": "Bonjour", "demo.items_few": "x" })).toEqual({
      present: 2,
      total: 4,
      percent: 50,
    });
    expect(
      coverage(source, { "demo.hello": "a", "demo.items_one": "b", "demo.command": "c" }).percent,
    ).toBe(75);
  });
});
