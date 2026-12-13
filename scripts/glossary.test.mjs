import { readFileSync } from "node:fs";
import { check, load, PAGES, render } from "./glossary.mjs";

describe("glossary", () => {
  const glossary = load();

  it("is in order", () => {
    expect(check(glossary)).toEqual([]);
  });

  it("finds what is wrong", () => {
    const bad = {
      terms: [
        {
          id: "a",
          area: "basics",
          plain: "everyday",
          meets: ["sam"],
          en: { term: "A", meaning: "x" },
          de: { term: "A", meaning: "x" },
        },
        {
          id: "a",
          area: "nowhere",
          plain: "hard",
          meets: ["bob"],
          related: ["zz"],
          en: { term: "a", meaning: "y", avoid: ["X (one", "two)"] },
          de: {},
        },
      ],
      decisions: [{ date: "2026-12-13" }],
    };
    const problems = check(bad).join("\n");
    for (const part of [
      "id appears twice",
      "area must be",
      "plain must be",
      "meets must",
      "de.term and de.meaning",
      "split at a comma",
      'en "a" is also a',
      'related "zz"',
      "decisions[0]",
    ])
      expect(problems).toContain(part);
  });

  it.each(Object.entries(PAGES))(
    "page %s is written from glossary.yml (node scripts/glossary.mjs)",
    (lang, path) => {
      expect(readFileSync(path, "utf8")).toBe(render(glossary, lang));
    },
  );
});
