import { describe, expect, it } from "vitest";
import { OVERVIEW } from "./areas.js";
import { demoAreaList } from "./demo/demo.js";
import { parseLocation, phoneAreasHref, phoneBack, phoneStep } from "./location.js";

const list = demoAreaList();

describe("location", () => {
  it("reads area, entry and the areas step", () => {
    expect(parseLocation(list, "/workbench")).toEqual({
      area: OVERVIEW,
      areas: false,
      group: null,
    });
    expect(parseLocation(list, "/workbench/rooms/kitchen%201")).toMatchObject({
      area: "rooms",
      id: "kitchen 1",
    });
    expect(parseLocation(list, "/workbench", "?areas=accounts")).toMatchObject({
      areas: true,
      group: "accounts",
    });
    expect(parseLocation(list, "/workbench", "?areas=nowhere").group).toBeNull();
  });

  it("sends old paths to where the area moved", () => {
    expect(parseLocation(list, "/workbench/restore").redirect).toBe("/workbench/backup");
  });

  it("shows the list first on the phone, the page once an entry is chosen", () => {
    expect(phoneStep(list, { area: "rooms", areas: false })).toBe("list");
    expect(phoneStep(list, { area: "rooms", id: "kitchen", areas: false })).toBe("page");
    expect(phoneStep(list, { area: "region", areas: false })).toBe("page");
    expect(phoneStep(list, { area: "packages", areas: false }, true)).toBe("page");
    expect(phoneStep(list, { area: OVERVIEW, areas: true })).toBe("areas");
  });

  it("leads back to the list, the group or the areas", () => {
    expect(phoneBack(list, "rooms", "page")).toEqual({ kind: "list", href: "/workbench/rooms" });
    expect(phoneBack(list, "rooms", "list")).toEqual({
      kind: "group",
      group: "home",
      href: "/workbench?areas=home",
    });
    expect(phoneBack(list, "backup", "page")).toEqual({ kind: "areas", href: "/workbench?areas" });
    expect(phoneBack(list, OVERVIEW, "list")).toBeNull();
    expect(phoneAreasHref(list)).toBe("/workbench?areas");
  });
});
