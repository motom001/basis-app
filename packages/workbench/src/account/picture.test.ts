import { describe, expect, it } from "vitest";
import { PREVIEW, ZOOM_MAX, keepCovered, placed } from "./picture.js";

const wide = { width: 400, height: 200 };

describe("cutting a profile picture (#578)", () => {
  it("fills the square with the shorter side, in the middle", () => {
    expect(placed({ zoom: 1, x: 0, y: 0 }, wide, 256)).toEqual({
      x: -128,
      y: 0,
      width: 512,
      height: 256,
    });
  });

  it("never lets a gap show, however far one drags or zooms", () => {
    const far = keepCovered({ zoom: 0.2, x: 999, y: -999 }, wide);
    expect(far).toEqual({ zoom: 1, x: PREVIEW / 2, y: -0 });
    expect(keepCovered({ zoom: 99, x: 0, y: 0 }, wide).zoom).toBe(ZOOM_MAX);
  });
});
