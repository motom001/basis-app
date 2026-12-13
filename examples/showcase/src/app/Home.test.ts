import { describe, expect, it } from "vitest";
import { fits } from "./Home.js";

const kitchen = {
  id: "kitchen",
  name: "Küche",
  floor: "ground",
  temperature: 20,
  sensor: "Sensor 2",
};

describe("search in the work area", () => {
  it("ignores case and accents and needs every word", () => {
    expect(fits(kitchen, "Erdgeschoss", "kuche")).toBe(true);
    expect(fits(kitchen, "Erdgeschoss", "KÜCHE erd")).toBe(true);
    expect(fits(kitchen, "Erdgeschoss", "küche keller")).toBe(false);
  });

  it("finds a room by its sensor and shows all for an empty search", () => {
    expect(fits(kitchen, "Ground floor", "sensor 2")).toBe(true);
    expect(fits(kitchen, "Ground floor", "  ")).toBe(true);
  });
});
