import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { brandLogo } from "../../../server/src/pages/html.js";
import { contrast, onDark, inkOn } from "./colours.js";
import { glyphsOf } from "./glyphs.js";
import { initials, logoFiles, logoPng, logoSvg } from "./index.js";

const pantry = { name: "Demo pantry", colour: "#2F6F4F" };

/** Size and pixels of a PNG written by `png()` (one IDAT, no row filters). */
function read(file: Uint8Array) {
  const data = Buffer.from(file);
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  const length = data.readUInt32BE(33);
  const rows = inflateSync(data.subarray(41, 41 + length));
  const at = (x: number, y: number) => {
    const start = y * (width * 4 + 1) + 1 + x * 4;
    return [...rows.subarray(start, start + 4)];
  };
  return { width, height, at };
}

describe("initials", () => {
  it.each([
    ["Pantry", "P"],
    ["Demo pantry", "DP"],
    ["GardenBook", "GB"],
    ["basis-app", "BA"],
    ["Öl & Zoll", "OZ"],
    ["One two three", "OT"],
    ["42 things", "4T"],
    ["Κήπος", ""],
  ])("%s gives %s", (name, expected) => expect(initials(name)).toBe(expected));
});

describe("placeholder logo", () => {
  it("is an SVG the server's pages accept, with a rule for dark mode", () => {
    const svg = logoSvg(pantry);
    expect(brandLogo({ logo: svg })).toBe(svg.trim());
    expect(svg).toContain("prefers-color-scheme: dark");
    expect(svg).toContain("fill: #2f6f4f");
    expect(svg).toContain("<title>Demo pantry</title>");
    expect(svg).not.toMatch(/NaN|undefined/u);
  });

  it("escapes the name", () => {
    expect(logoSvg({ ...pantry, name: "<b> & co" })).toContain("<title>&lt;b&gt; &amp; co</title>");
  });

  it("refuses a colour that is not #rrggbb, and an empty name", () => {
    expect(() => logoSvg({ ...pantry, colour: "green" })).toThrow(/#2f6f4f/u);
    expect(() => logoSvg({ ...pantry, name: " " })).toThrow(/name/u);
  });

  it("stays readable with any colour, light and dark", () => {
    for (const colour of ["#000000", "#ffffff", "#f2c230", "#1f4e79", "#808080", "#ff0000"]) {
      expect(contrast(colour, inkOn(colour))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(onDark(colour), "#1a2029")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("draws the tile in the colour, with round or square corners", () => {
    const round = read(logoPng(pantry, 64));
    expect([round.width, round.height]).toEqual([64, 64]);
    expect(round.at(0, 0)[3]).toBe(0);
    expect(round.at(32, 3)).toEqual([0x2f, 0x6f, 0x4f, 255]);
    expect(read(logoPng(pantry, 64, { square: true })).at(0, 0)).toEqual([0x2f, 0x6f, 0x4f, 255]);
  });

  it("draws a sign even when the alphabet has no letter of the name", () => {
    expect(logoSvg({ ...pantry, name: "Κήπος" })).toMatch(/<path class="ink" d="M\d/u);
    expect(logoFiles({ ...pantry, name: "Κήπος" }).size).toBe(7);
  });

  it("keeps umlauts in the name and one space between words", () => {
    expect(glyphsOf("Öl & Zoll").filter((g) => g === null)).toHaveLength(1);
    expect(glyphsOf("Ö")[0]?.path).toContain("-2.8");
  });

  it("brings every file in its size", () => {
    const files = logoFiles(pantry);
    const size = (path: string) => {
      const { width, height } = read(files.get(path) as Buffer);
      return `${width}x${height}`;
    };
    expect(size("icons/icon-192.png")).toBe("192x192");
    expect(size("icons/icon-512.png")).toBe("512x512");
    expect(size("icons/maskable-512.png")).toBe("512x512");
    expect(size("icons/apple-touch-icon.png")).toBe("180x180");
    expect(size("social-preview.png")).toBe("1280x640");
    const icon = files.get("favicon.ico") as Buffer;
    expect([...icon.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
    const offset = icon.readUInt32LE(6 + 12);
    expect(icon.subarray(offset + 1, offset + 4).toString()).toBe("PNG");
  });
});

describe("basis-logo", () => {
  const run = async (...args: string[]) => {
    const argv = process.argv;
    const out: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line) => void out.push(String(line)));
    vi.spyOn(console, "error").mockImplementation((line) => void out.push(String(line)));
    process.argv = ["node", "basis-logo", ...args];
    try {
      vi.resetModules();
      await import("./cli.js");
      return { out: out.join("\n"), code: process.exitCode ?? 0 };
    } finally {
      process.argv = argv;
      process.exitCode = 0;
      vi.restoreAllMocks();
    }
  };

  it("writes the files, and replaces none without --force", async () => {
    const folder = mkdtempSync(join(tmpdir(), "logo-"));
    const args = ["--name", "Pantry", "--colour", "#2f6f4f", "--out", folder];
    expect((await run(...args)).code).toBe(0);
    expect(readdirSync(folder).sort()).toEqual([
      "favicon.ico",
      "icons",
      "logo.svg",
      "social-preview.png",
    ]);
    const again = await run(...args.with(3, "#7a1f5c"));
    expect(again).toMatchObject({ code: 1, out: expect.stringContaining("--force") });
    expect(readFileSync(join(folder, "logo.svg"), "utf8")).toContain("#2f6f4f");
    expect((await run(...args.with(3, "#7a1f5c"), "--force")).code).toBe(0);
    expect(readFileSync(join(folder, "logo.svg"), "utf8")).toContain("#7a1f5c");
  });

  it("says what is missing", async () => {
    expect(await run("--name", "Pantry")).toMatchObject({
      code: 1,
      out: expect.stringContaining("basis-logo --name"),
    });
  });
});
