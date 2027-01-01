import { describe, expect, it } from "vitest";
import { LOOKUP_MAX, readLookup } from "./lookup.js";
import { readSettings, type SettingProblem } from "./settings.js";

describe("the list of a setting (#805)", () => {
  it("reads the entries and leaves out what the setting could not hold", () => {
    expect(
      readLookup(
        JSON.stringify({
          entries: [
            { value: " example/app ", note: "private", de: { note: "privat" }, also: "https://x" },
            { value: "example/app" },
            { value: "two\nlines" },
            { value: "a,b" },
            { value: "" },
            { value: 7 },
            null,
            { value: "example/site" },
          ],
          max: 50,
          hint: "Hint",
          de: { hint: "Hinweis" },
        }),
      ),
    ).toEqual({
      ok: true,
      entries: [
        { value: "example/app", note: "private", noteDe: "privat", also: "https://x" },
        { value: "example/site" },
      ],
      max: 50,
      hint: "Hint",
      hintDe: "Hinweis",
    });
  });

  it("says that there are more than it offers", () => {
    const entries = Array.from({ length: LOOKUP_MAX + 1 }, (_, i) => ({ value: `e${i}` }));
    const r = readLookup(JSON.stringify({ entries }));
    expect(r.entries).toHaveLength(LOOKUP_MAX);
    expect(r.more).toBe(true);
  });

  it("gives the reason of the package when there is no list", () => {
    expect(
      readLookup(JSON.stringify({ text: "Refused.", failed: true, de: { text: "Abgelehnt." } })),
    ).toEqual({ ok: false, error: "Refused.", errorDe: "Abgelehnt.", entries: [] });
    expect(readLookup("no json").ok).toBe(false);
  });

  it("belongs to a setting of type multiline", () => {
    const problems: SettingProblem[] = [];
    const fields = readSettings(
      [
        { key: "repos", type: "multiline", lookup: true },
        { key: "name", type: "text", lookup: true },
        { key: "shares", type: "multiline", lookup: { all: "All", de: { all: "Alle" } } },
        {
          key: "needed",
          type: "multiline",
          required: true,
          lookup: { all: "A", de: { all: "A" } },
        },
        { key: "english", type: "multiline", lookup: { all: "All" } },
      ],
      problems,
    );
    expect(fields).toMatchObject([
      { key: "repos", lookup: true },
      { key: "shares", lookup: true, lookupAll: "All", lookupAllDe: "Alle" },
    ]);
    expect(problems.map((p) => p.values.setting)).toEqual(["name", "needed", "english"]);
  });
});
