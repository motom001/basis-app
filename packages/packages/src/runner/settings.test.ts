import { describe, expect, it } from "vitest";
import { checkSettings, readSettings, type SettingProblem } from "./settings.js";

const read = (raw: unknown) => {
  const problems: SettingProblem[] = [];
  return { fields: readSettings(raw, problems), keys: problems.map((p) => p.key) };
};

describe("package settings (#176)", () => {
  it("reads a link to where the value comes from, a web address or one from an address setting (#313)", () => {
    const r = read([
      { key: "address", type: "address", link: "https://example.org/help" },
      { key: "token", type: "secret", link: "{address}/account/interfaces" },
      { key: "bad", type: "secret", link: "javascript:alert(1)" },
      { key: "worse", type: "secret", link: "see {address}" },
    ]);
    expect(r.fields.map((f) => f.link)).toEqual([
      "https://example.org/help",
      "{address}/account/interfaces",
    ]);
    expect(r.keys).toEqual(["settings.link", "settings.link"]);
  });

  it("shows a help of a few sentences whole and names one that is too long (#400)", () => {
    const long = "Each range must lie in one private block. ".repeat(10).trim();
    const r = read([
      { key: "ranges", type: "ranges", help: long, de: { help: `${long} ` } },
      { key: "other", type: "text", help: "x".repeat(1001) },
    ]);
    expect(long.length).toBeGreaterThan(300);
    expect(r.fields[0]).toMatchObject({ help: long, helpDe: long });
    expect(r.fields[1]!.help).toHaveLength(1000);
    expect(r.keys).toEqual(["settings.help"]);
  });

  it("reads fields with German names, options and rules", () => {
    const r = read([
      { key: "city", name: "City", type: "text", required: true, de: { name: "Stadt" } },
      { key: "unit", name: "Unit", type: "choice", options: ["c", { value: "f", label: "°F" }] },
      { key: "code", type: "text", pattern: "[A-Z]{3}", message: "Three capitals" },
      { key: "server", type: "address", example: "http://weather.local:8080" },
    ]);
    expect(r.keys).toEqual([]);
    expect(r.fields[0]).toEqual({
      key: "city",
      name: "City",
      nameDe: "Stadt",
      type: "text",
      required: true,
    });
    expect(r.fields[1]?.options).toEqual([
      { value: "c", label: "c" },
      { value: "f", label: "°F" },
    ]);
  });

  it("refuses wrong fields", () => {
    expect(read("x").keys).toEqual(["settings.list"]);
    expect(
      read([
        { key: "Bad" },
        { key: "a", type: "colour" },
        { key: "b", type: "choice" },
        { key: "c", type: "text", pattern: "(" },
        { key: "d", type: "number", max: 2, default: 5 },
        { key: "e", type: "secret", default: "x" },
        { key: "f", type: "yesno" },
        { key: "f", type: "yesno" },
      ]).keys,
    ).toEqual([
      "settings.key",
      "settings.type",
      "settings.options",
      "settings.pattern",
      "settings.default",
      "settings.default",
      "settings.twice",
    ]);
  });

  it("checks a ranges setting: private ranges only, none wider than its block", () => {
    const { fields } = read([
      { key: "ranges", type: "ranges", maxLength: 500, example: "192.168.1.0/24" },
    ]);
    expect(fields[0]).toMatchObject({ type: "ranges", maxLength: 500, example: "192.168.1.0/24" });
    expect(checkSettings(fields, { ranges: "192.168.10.0/24, 192.168.21.0/24" }).problems).toEqual(
      {},
    );
    expect(checkSettings(fields, { ranges: "192.168.10.0/24, 192.168.0.0/8" }).problems).toEqual({
      ranges: {
        key: "setting.ranges.wide",
        values: { entry: "192.168.0.0/8", block: "192.168.0.0/16", meant: "192.168.0.0/16" },
      },
    });
    expect(checkSettings(fields, { ranges: "8.8.8.0/24" }).problems.ranges?.key).toBe(
      "setting.ranges.public",
    );
    expect(checkSettings(fields, { ranges: "nas" }).problems.ranges?.key).toBe(
      "setting.ranges.syntax",
    );
    expect(checkSettings(fields, { ranges: "" }).problems).toEqual({});
  });

  it("checks values per field and keeps a stored secret when the field stays empty", () => {
    const { fields } = read([
      { key: "city", type: "text", required: true },
      { key: "days", type: "number", min: 1, max: 7, step: 1 },
      { key: "on", type: "yesno" },
      { key: "from", type: "date" },
      { key: "sky", type: "multichoice", options: ["sun", "rain"] },
      { key: "code", type: "text", pattern: "[A-Z]{3}", message: "Three capitals" },
      { key: "server", type: "address" },
      { key: "key", type: "secret" },
    ]);
    const bad = checkSettings(fields, {
      days: 2.5,
      on: "yes",
      from: "tomorrow",
      sky: ["snow"],
      code: "abc",
      server: "ftp://x",
    });
    expect(Object.fromEntries(Object.entries(bad.problems).map(([k, p]) => [k, p.key]))).toEqual({
      city: "setting.required",
      days: "setting.step",
      on: "setting.yesno",
      from: "setting.date",
      sky: "setting.choice",
      code: "setting.pattern-own",
      server: "setting.address",
    });
    const good = checkSettings(
      fields,
      { city: "Musterstadt", days: 3, on: false, sky: ["sun"], key: "" },
      { key: "sealed-before" },
    );
    expect(good.problems).toEqual({});
    expect(good.values).toEqual({
      city: "Musterstadt",
      days: 3,
      on: false,
      sky: ["sun"],
      key: "sealed-before",
    });
  });
});
