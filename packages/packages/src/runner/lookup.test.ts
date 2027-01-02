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

  it("reads columns, and leaves out cells that do not fit them", () => {
    const columns = [
      { name: "Name" },
      {
        name: "State",
        de: { name: "Zustand", words: { private: "privat" } },
        filter: true,
        tags: true,
      },
    ];
    const entries = [
      { value: "A x", cells: ["x", "private,old"] },
      { value: "b", cells: ["", "old"] },
      { value: "A y", cells: ["y"] },
      { value: "A z", cells: "z" },
    ];
    expect(readLookup(JSON.stringify({ columns, entries }))).toEqual({
      ok: true,
      columns: [{ name: "Name" }, { name: "State", nameDe: "Zustand", filter: true, tags: true }],
      entries: [
        { value: "A x", cells: ["x", "private,old"], cellsDe: ["x", "privat, old"] },
        // An empty first cell stands for the value.
        { value: "b", cells: ["b", "old"] },
        { value: "A y" },
        { value: "A z" },
      ],
    });
    const bad = readLookup(JSON.stringify({ columns: [{ name: "Name" }, {}], entries }));
    expect(bad.columns).toBeUndefined();
    expect(bad.entries[0]).toEqual({ value: "A x" });
  });

  it("names the line that means everything where the empty value means nothing", () => {
    const problems: SettingProblem[] = [];
    const named = { value: "*", name: "All records", de: { name: "Alle Einträge" } };
    const fields = readSettings(
      [
        { key: "records", type: "multiline", lookup: true, lookupAll: named },
        { key: "comma", type: "multiline", lookup: true, lookupAll: { ...named, value: "a,b" } },
        { key: "english", type: "multiline", lookup: true, lookupAll: { value: "*", name: "All" } },
        {
          key: "both",
          type: "multiline",
          lookup: { all: "All", de: { all: "Alle" } },
          lookupAll: named,
        },
      ],
      problems,
    );
    expect(fields).toMatchObject([
      { lookup: true, lookupAll: "All records", lookupAllDe: "Alle Einträge", lookupAllValue: "*" },
    ]);
    expect(problems.map((p) => p.values.setting)).toEqual(["comma", "english", "both"]);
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
