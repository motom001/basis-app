import { describe, expect, it, vi } from "vitest";
import { createAreaList, CUSTOMISE, DEFAULT_GROUPS, OVERVIEW } from "./areas.js";
import { DEMO_TEXTS, demoAreaList } from "./demo/demo.js";
import { createTexts, WORKBENCH_TEXTS } from "./texts/texts.js";

const de = createTexts("de", DEMO_TEXTS);
const en = createTexts("en", DEMO_TEXTS);

describe("area list", () => {
  it("orders areas by group, whatever the order they came in", () => {
    const list = demoAreaList();
    expect(list.all().map((a) => a.group)).toEqual([
      "build",
      "build",
      "home",
      "accounts",
      "accounts",
      "data",
      "settings",
      "settings",
      "settings",
      "maintenance",
      "maintenance",
    ]);
  });

  it("has the default groups of every app, with names in German and English", () => {
    expect(DEFAULT_GROUPS).toEqual(["build", "accounts", "data", "settings", "maintenance"]);
    const list = createAreaList();
    expect(list.groups.map((g) => list.groupName(g, en))).toEqual([
      "Build",
      "Accounts and security",
      "Keep data safe",
      "Settings",
      "Maintenance and troubleshooting",
    ]);
    expect(list.groupName("data", de)).toBe("Daten sichern");
  });

  it("names an icon for each default group, and the app's own on top (#415)", () => {
    const list = createAreaList({
      groups: [...DEFAULT_GROUPS, "home"],
      groupIcons: { home: "house", data: "archive" },
    });
    expect(list.groupIcon("build")).toBe("hammer");
    expect(list.groupIcon("data")).toBe("archive");
    expect(list.groupIcon("home")).toBe("house");
    expect(list.groupIcon("toString")).toBeUndefined();
  });

  it("refuses unknown groups and levels and the reserved paths", () => {
    const list = createAreaList();
    expect(() => {
      list.add({ path: "x", group: "nowhere" });
    }).toThrow(/unknown group/);
    expect(() => {
      list.add({ path: "x", group: "build", from: "never" });
    }).toThrow(/unknown level/);
    expect(() => {
      list.add({ path: OVERVIEW, group: "build" });
    }).toThrow(/not allowed/);
    expect(() => {
      list.add({ path: "Bad Path", group: "build" });
    }).toThrow(/not allowed/);
  });

  it("lets packages add and remove areas and tells who listens", () => {
    const list = demoAreaList();
    const listener = vi.fn();
    const stop = list.subscribe(listener);
    const before = list.version();
    list.add({ path: "heating", group: "home", counter: "heating" });
    expect(list.get("heating")?.from).toBe("start");
    expect(list.all().findIndex((a) => a.path === "heating")).toBe(3);
    list.remove("heating");
    expect(list.get("heating")).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(list.version()).toBe(before + 2);
    stop();
    list.add({ path: "heating", group: "home" });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("opens a page with its own right or one of alsoWith; overview and customise for everyone", () => {
    const list = demoAreaList();
    list.add({ path: "deletion-log", group: "data", alsoWith: ["backup"] });
    expect(list.rightsFor("deletion-log")).toEqual(["backup", "deletion-log"]);
    expect(list.mayOpen(["backup"], "deletion-log")).toBe(true);
    expect(list.mayOpen(["rooms"], "deletion-log")).toBe(false);
    expect(list.mayOpen([], OVERVIEW)).toBe(true);
    expect(list.mayOpen([], CUSTOMISE)).toBe(true);
    expect(list.mayOpen(null, "log")).toBe(true);
  });

  it("shows an area from its level on; the last level shows everything", () => {
    const list = demoAreaList();
    expect(list.inLevel("start", "tours")).toBe(false);
    expect(list.inLevel("business", "tours")).toBe(true);
    expect(list.inLevel("all", "tours")).toBe(true);
    expect(list.inLevel("start", "backup")).toBe(true);
    expect(list.inLevel("start", OVERVIEW)).toBe(true);
  });

  it("finds areas by name, when and former names, without minding case or umlauts", () => {
    const list = demoAreaList();
    expect(list.matches("tours", "rundgange", de)).toBe(true);
    expect(list.matches("backup", "WIEDERHERST", de)).toBe(true);
    expect(list.matches("backup", "restore", en)).toBe(true);
    expect(list.matches("region", "zeitzone", de)).toBe(true);
    expect(list.matches("region", "backup", en)).toBe(false);
  });

  it("knows where entries lead, and where moved areas went", () => {
    const list = demoAreaList();
    expect(list.href(OVERVIEW)).toBe("/workbench");
    expect(list.href("rooms", "kitchen 1")).toBe("/workbench/rooms/kitchen%201");
    expect(list.movedTo("restore")).toBe("backup");
    expect(list.onTheGo()).toEqual([OVERVIEW, "backup", "health", "accounts", "packages"]);
    expect(list.hasMiddle(OVERVIEW)).toBe(true);
    expect(list.hasMiddle("region")).toBe(false);
  });

  it("has a name for every built-in level in both languages", () => {
    const list = createAreaList();
    for (const level of list.levels)
      for (const dict of Object.values(WORKBENCH_TEXTS))
        expect(dict[`workbench.level.${level}.name`]).toBeTruthy();
  });
});
