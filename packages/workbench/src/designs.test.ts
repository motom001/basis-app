import { describe, expect, it } from "vitest";
import {
  BUILT_IN_DESIGNS,
  checkLogo,
  cleanDesign,
  contrast,
  designCss,
  isSvg,
  mix,
  palette,
  readable,
} from "./designs.js";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("colours", () => {
  it("computes the WCAG contrast", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#777777")).toBe(1);
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
  });

  it("makes any colour readable on its background", () => {
    for (const colour of ["#FFFF00", "#00FF00", "#1F4E79", "#FF66CC", "#FFFFFF", "#000000"]) {
      expect(contrast(readable(colour, "#FFFFFF"), "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(readable(colour, "#1A2029"), "#1A2029")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(readable(colour, "#FFFFFF", 7), "#FFFFFF")).toBeGreaterThanOrEqual(7);
    }
  });

  it("keeps accent and green readable in every base, also with light colours", () => {
    for (const base of ["light", "dark", "contrast"] as const) {
      const p = palette(base, "#FFEE00", "#AAFFAA");
      const target = base === "contrast" ? 7 : 4.5;
      expect(contrast(p.accent as string, p.surface as string)).toBeGreaterThanOrEqual(target);
      expect(contrast(p.good as string, p.surface as string)).toBeGreaterThanOrEqual(target);
      expect(contrast(p.good as string, p["good-soft"] as string)).toBeGreaterThanOrEqual(target);
      expect(contrast(p["accent-ink"] as string, p.accent as string)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses the brand values on dark instead of a greyish lighter blue", () => {
    expect(palette("dark", "#1F4E79", "#2B7656").accent).toBe("#8DB8E0");
  });
});

describe("design CSS", () => {
  it("maps onto the --ba-* tokens, automatic with a dark block", () => {
    const css = designCss(BUILT_IN_DESIGNS[0]!);
    expect(css).toContain("--ba-accent: #1F4E79;");
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain("color-scheme: dark;");
  });

  it("adds the contrast extras and the own CSS, unless rescued", () => {
    const design = {
      base: "contrast" as const,
      primary: "#0040A0",
      secondary: "#006B3C",
      css: "h1 { color: red; }",
    };
    expect(designCss(design)).toContain("--ba-radius: 4px;");
    expect(designCss(design)).toContain("h1 { color: red; }");
    expect(designCss(design, false)).not.toContain("h1 { color: red; }");
  });

  it("never lets own CSS leave the style element", () => {
    const css = designCss({
      base: "light",
      primary: "#1F4E79",
      secondary: "#2B7656",
      css: "</style><script>",
    });
    expect(css).not.toContain("<");
  });
});

describe("checking a design", () => {
  it("cleans and accepts a good design", () => {
    const { design, problems } = cleanDesign({
      name: "  Forest ",
      base: "dark",
      primary: "#2b7656",
      secondary: "#1f4e79",
      css: "",
      wordmark: "  Demo   house ",
    });
    expect(problems).toEqual([]);
    expect(design).toMatchObject({ name: "Forest", primary: "#2B7656", wordmark: "Demo house" });
  });

  it("names every problem", () => {
    const { problems } = cleanDesign({
      name: "",
      base: "pink",
      primary: "red",
      secondary: "#12345",
      css: "a<b" + "x".repeat(50_000),
      wordmark: "x".repeat(31),
    });
    expect(problems).toEqual([
      "name-missing",
      "base-unknown",
      "primary-invalid",
      "secondary-invalid",
      "css-too-long",
      "css-angle-bracket",
      "wordmark-too-long",
    ]);
    expect(
      cleanDesign(
        { name: "", base: "light", primary: "#000000", secondary: "#000000" },
        { builtIn: true },
      ).problems,
    ).toEqual([]);
  });
});

describe("logos", () => {
  it("recognises the type by content", () => {
    expect(checkLogo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toEqual({
      mime: "image/png",
    });
    expect(checkLogo(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ mime: "image/jpeg" });
    expect(checkLogo(bytes("RIFF0000WEBPVP8 "))).toEqual({ mime: "image/webp" });
    expect(
      checkLogo(
        bytes(
          '<?xml version="1.0"?><!-- a --><svg viewBox="0 0 1 1"><path d="M0 0" fill="url(#g)"/></svg>',
        ),
      ),
    ).toEqual({ mime: "image/svg+xml" });
    expect(checkLogo(bytes("GIF89a"))).toEqual({ problem: "logo-type" });
    expect(checkLogo(new Uint8Array())).toEqual({ problem: "logo-empty" });
    expect(checkLogo(new Uint8Array(1024 * 1024 + 1))).toEqual({ problem: "logo-too-big" });
  });

  it("refuses SVG with scripts, events or outside references", () => {
    for (const svg of [
      "<svg><script>alert(1)</script></svg>",
      '<svg onload="alert(1)"></svg>',
      '<svg><image href="https://demo.invalid/x.png"/></svg>',
      '<svg><rect style="fill:url(https://demo.invalid/x)"/></svg>',
      "<svg><style>@import url(x)</style></svg>",
    ])
      expect(checkLogo(bytes(svg))).toEqual({ problem: "logo-svg-unsafe" });
  });

  it("finds the SVG start without slow patterns", () => {
    expect(isSvg("<!--".repeat(20_000))).toBe(false);
    expect(isSvg("  <svg>")).toBe(true);
    expect(isSvg("<html><svg>")).toBe(false);
  });
});
