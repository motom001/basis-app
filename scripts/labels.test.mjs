import { readFileSync } from "node:fs";
import {
  checkLabels,
  exclusiveRemovals,
  mergeLabels,
  missingOf,
  parseLabels,
  reportBody,
} from "./labels.mjs";

const family = parseLabels(readFileSync(new URL("../.github/labels.yml", import.meta.url), "utf8"));

describe("labels", () => {
  it("basis-app's file is in order", () => {
    expect(checkLabels(mergeLabels(family))).toEqual([]);
  });

  it("marks the groups as exclusive that allow one label", () => {
    const exclusive = family.groups.filter((g) => g.exclusive).map((g) => g.group);
    expect(exclusive.sort()).toEqual([
      "confirmation",
      "language",
      "severity",
      "size",
      "status",
      "type",
    ]);
    expect(family.labels.map((l) => l.name)).toContain("size:XL");
  });

  it("reads both flow forms", () => {
    const { groups, labels } = parseLabels(
      [
        "# comment",
        '- { group: "size", exclusive: true }',
        '- {name: "size:S", color: "e6f4ea", description: "Small", aliases: ["small", "klein"]}',
        '- { name: "size:M", color: "a2d9b1" }',
      ].join("\n"),
    );
    expect(groups).toEqual([{ group: "size", exclusive: true, required: false, own: false }]);
    expect(labels[0]).toEqual({
      name: "size:S",
      color: "e6f4ea",
      description: "Small",
      aliases: ["small", "klein"],
    });
    expect(labels[1].aliases).toEqual([]);
  });

  it("gives an app the shared groups and its own personas, not basis-app's", () => {
    const app = parseLabels(
      [
        '- {name: "persona:anna", color: "1d76db", description: "Anna"}',
        '- {name: "package:scanner", color: "bfdadc", description: "Scanner"}',
        '- {name: "type:feature", aliases: ["Feature"]}',
      ].join("\n"),
    );
    const merged = mergeLabels(app, family);
    const names = merged.labels.map((l) => l.name);
    expect(names).toContain("persona:anna");
    expect(names).toContain("package:scanner");
    expect(names).toContain("status:deferred");
    expect(names).not.toContain("persona:dana");
    expect(names).not.toContain("package:ui");
    const feature = merged.labels.find((l) => l.name === "type:feature");
    expect(feature.color).toBe("0e8a16");
    expect(feature.aliases).toEqual(["enhancement", "Feature"]);
    expect(checkLabels(merged)).toEqual([]);
  });

  it("merging basis-app with itself changes nothing", () => {
    const byName = (a, b) => a.name.localeCompare(b.name);
    expect(mergeLabels(family, family).labels.sort(byName)).toEqual(
      mergeLabels(family).labels.sort(byName),
    );
  });

  it("finds what is wrong", () => {
    const bad = parseLabels(
      [
        '- {group: "size"}',
        '- {name: "size:S", aliases: ["small"]}',
        '- {name: "area:x", color: "ffffff"}',
        '- {name: "size:M", color: "ffffff", aliases: ["small"]}',
        '- {group: "empty"}',
      ].join("\n"),
    );
    expect(checkLabels(bad)).toEqual([
      "size:S: colour missing or not hex",
      'area:x: group "area" is not declared',
      "small: named by size:S and size:M",
      'group "empty" has no labels',
    ]);
  });

  it("keeps the label added last of an exclusive group only", () => {
    const { groups } = family;
    const current = ["size:L", "size:M", "persona:mo", "package:ui", "package:repo"];
    expect(exclusiveRemovals(groups, current, ["size:M", "package:ui", "size:L"])).toEqual([
      "size:M",
    ]);
    expect(exclusiveRemovals(groups, current, ["size:L", "size:M"])).toEqual(["size:L"]);
    expect(exclusiveRemovals(groups, ["preview", "size:S"], ["preview"])).toEqual([]);
    expect(
      exclusiveRemovals(
        groups,
        ["status:deferred", "status:needs-decision", "type:bug", "type:chore"],
        ["type:chore", "status:deferred", "type:bug", "status:needs-decision"],
      ).sort(),
    ).toEqual(["status:deferred", "type:chore"]);
  });

  it("names what an issue lacks", () => {
    const { groups } = family;
    expect(missingOf(groups, { labels: [], milestone: null })).toEqual([
      "persona",
      "type",
      "size",
      "milestone",
    ]);
    expect(
      missingOf(groups, { labels: ["persona:mo", "type:bug", "size:S"], milestone: { number: 1 } }),
    ).toEqual([]);
  });

  it("writes the summary", () => {
    const body = reportBody([{ number: 7, missing: ["size", "milestone"] }], family.groups);
    expect(body).toContain("(persona, type, size)");
    expect(body).toContain("- [ ] #7: size, milestone");
    expect(reportBody([], family.groups)).toContain("Nothing is missing.");
  });
});
