import { describe, expect, it } from "vitest";
import { clampMiddle, defaults, layout, LIMITS, readState } from "./layout.js";

const both = { middle: true, right: true };

describe("layout", () => {
  it("uses the usual widths on a wide screen", () => {
    expect(layout(defaults(1600), 1600, both).columns).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("is a little narrower on a medium screen", () => {
    expect(defaults(1000)).toMatchObject({ left: 180, middle: 280 });
  });

  it("keeps the left column within its bounds", () => {
    expect(layout({ ...defaults(1600), left: 20 }, 1600, both).left).toBe(LIMITS.minLeft);
    expect(layout({ ...defaults(1600), left: 900 }, 1600, both).left).toBe(LIMITS.maxLeft);
  });

  it("never lets the middle squeeze the chosen item below its minimum", () => {
    const shown = layout({ ...defaults(1600), middle: 2000 }, 1200, both);
    expect(1200 - shown.left - shown.middle).toBe(LIMITS.minRight);
  });

  it("leaves a tab for a folded column", () => {
    expect(layout({ ...defaults(1600), leftFolded: true }, 1600, both).columns).toBe(
      "32px 340px minmax(0px, 1fr)",
    );
    expect(layout({ ...defaults(1600), rightFolded: true }, 1600, both).columns).toBe(
      "220px minmax(0px, 1fr) 32px",
    );
  });

  it("gives the rest to one column when there is no middle or no right", () => {
    expect(layout(defaults(1600), 1600, { middle: false, right: true }).columns).toBe(
      "220px minmax(0px, 1fr)",
    );
    expect(layout(defaults(1600), 1600, { middle: true, right: false }).columns).toBe(
      "220px minmax(0px, 1fr)",
    );
  });

  it("keeps the middle at its minimum even on a very small total", () => {
    expect(clampMiddle(500, 220, 400)).toBe(LIMITS.minMiddle);
  });
});

describe("readState", () => {
  const fallback = defaults(1600);
  it("falls back on nothing or broken data", () => {
    expect(readState(null, fallback)).toEqual(fallback);
    expect(readState("{", fallback)).toEqual(fallback);
    expect(readState('{"left":"wide"}', fallback)).toEqual(fallback);
  });
  it("keeps what was stored", () => {
    expect(readState('{"left":300,"rightFolded":true}', fallback)).toEqual({
      ...fallback,
      left: 300,
      rightFolded: true,
    });
  });
});
