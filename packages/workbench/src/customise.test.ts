import { describe, expect, it } from "vitest";
import { CUSTOMISE, OVERVIEW } from "./areas.js";
import {
  allVisible,
  forEveryone,
  navigationOrder,
  readInstallation,
  readOwn,
  storedOrder,
  viewFrom,
  visibleFor,
} from "./customise.js";
import { demoAreaList } from "./demo/demo.js";

const list = demoAreaList();

describe("customise", () => {
  it("shows everything without a setting", () => {
    const view = allVisible(list);
    expect(list.all().every((a) => forEveryone(list, view, a.path))).toBe(true);
  });

  it("shows an area from its level, plus on, minus off; overview and customise always", () => {
    const view = { level: "start", on: ["log"], off: ["backup"] };
    expect(forEveryone(list, view, "log")).toBe(true);
    expect(forEveryone(list, view, "tours")).toBe(false);
    expect(forEveryone(list, view, "backup")).toBe(false);
    expect(forEveryone(list, view, "region")).toBe(true);
    expect(forEveryone(list, view, OVERVIEW)).toBe(true);
    expect(forEveryone(list, view, CUSTOMISE)).toBe(true);
  });

  it("follows the installation without an own level, and adds own areas", () => {
    const inst = { level: "start", on: [], off: ["backup"] };
    expect(visibleFor(list, inst, { on: ["tours"] }, "tours")).toBe(true);
    expect(visibleFor(list, inst, { on: [] }, "sign-in")).toBe(false);
    expect(visibleFor(list, inst, { on: [], level: "household" }, "sign-in")).toBe(true);
    // Hidden for everyone stays hidden with an own level.
    expect(visibleFor(list, inst, { on: [], level: "all" }, "backup")).toBe(false);
    // The installation changes later: a person without an own list follows.
    expect(visibleFor(list, { ...inst, level: "business" }, { on: [] }, "tours")).toBe(true);
  });

  it("stores only differences from the level", () => {
    const view = viewFrom(list, "start", [
      "packages",
      "rooms",
      "accounts",
      "region",
      "health",
      "log",
    ]);
    expect(view).toEqual({ level: "start", on: ["log"], off: ["backup"] });
  });

  it("keeps only what differs from the app's order, and puts new areas at the end", () => {
    const own = navigationOrder(list);
    expect(own.groups).toEqual(list.groups);
    expect(storedOrder(list, own)).toEqual({});
    const group = list.groups.find((g) => (own.areas[g] ?? []).length > 1) as string;
    const [first, second, ...rest] = own.areas[group] as [string, string, ...string[]];
    const groups = [...list.groups].reverse();
    const stored = storedOrder(list, {
      groups,
      areas: { ...own.areas, [group]: [second, first, ...rest] },
    });
    expect(stored).toEqual({ groups, order: { [group]: [second, first, ...rest] } });
    // Only the second one is named, one is unknown and one repeated: the others follow.
    expect(
      navigationOrder(list, { order: { [group]: ["nope", second, second] } }).areas[group],
    ).toEqual([second, first, ...rest]);
    expect(
      readInstallation(list, { level: "start", groups: ["nope", 3], order: { [group]: 1 } }),
    ).toEqual({ level: "start", on: [], off: [] });
    expect(readInstallation(list, { level: "start", ...stored })).toMatchObject(stored);
  });

  it("reads stored values, follows moved areas and drops unknown ones", () => {
    expect(readInstallation(list, { level: "start", on: ["restore", "nope"], off: 3 })).toEqual({
      level: "start",
      on: ["backup"],
      off: [],
    });
    expect(readInstallation(list, { level: "never" })).toBeNull();
    expect(readInstallation(list, null)).toBeNull();
    expect(readOwn(list, { on: ["log", "log"], level: "x" })).toEqual({ on: ["log"] });
  });
});
