import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { rolldown } from "rolldown";
import { imageParts, ownReasons, report } from "./image.ts";
import {
  BASE_REASONS,
  checkParts,
  groupOf,
  installedNotices,
  kindOf,
  writeNotices,
} from "./index.ts";
import { licenceNotices } from "./vite.ts";

const folder = mkdtempSync(join(tmpdir(), "licenses-test-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const files = (list: Record<string, string | object>) => {
  for (const [path, content] of Object.entries(list)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(
      join(folder, path),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
};

describe("the rule", () => {
  it.each([
    ["MIT", "allowed"],
    ["Bitstream-Vera", "allowed"],
    ["blessing", "allowed"],
    ["BSD-3-Clause-Attribution AND BSD-4-Clause", "beside"],
    ["(MIT OR GPL-3.0-or-later)", "allowed"],
    ["MIT AND GPL-2.0-only", "beside"],
    ["GPL-2.0+", "beside"],
    ["GPL-2.0-or-later WITH GCC-exception-3.1", "beside"],
    ["(MIT AND (GPL-2.0-only OR ISC))", "allowed"],
    ["AGPL-3.0-or-later", "never"],
    ["MIT AND SSPL-1.0", "never"],
    ["CC-BY-NC-4.0", "never"],
    ["SEE LICENSE IN LICENSE.md", "unknown"],
    ["MIT AND", "unknown"],
    ["(MIT", "unknown"],
    ["", "none"],
  ])("puts %s into %s", (expression, group) => {
    expect(groupOf(expression)).toBe(group);
  });

  it.each([
    ["Apache-2.0", "permissive"],
    ["BSD-4-Clause", "permissive"],
    ["MPL-2.0 AND MIT", "weak"],
    ["LGPL-2.1-or-later OR MPL-1.1", "weak"],
    ["GPL-2.0-only", "strong"],
    ["GPL-2.0-or-later AND LGPL-2.1-or-later", "strong"],
    ["MIT OR GPL-2.0-only", "permissive"],
    ["AGPL-3.0-only", "never"],
    ["SEE LICENSE IN LICENSE.md", "unknown"],
    ["", "none"],
  ])("calls %s %s", (expression, kind) => {
    expect(kindOf(expression)).toBe(kind);
  });
});

describe("the check", () => {
  const apk = (name: string, licence: string) => ({ kind: "apk", name, version: "1", licence });

  it("knows the common base", () => {
    const base = Object.entries(BASE_REASONS).map(([name, { licence }]) => apk(name, licence));
    expect(checkParts(base)).toEqual([]);
  });

  it("asks for a reason for what an app adds, and again when the licence changes", () => {
    const poppler = apk("poppler", "GPL-2.0-or-later");
    const own = { poppler: { licence: "GPL-2.0-or-later", reason: "Pictures of PDF pages." } };
    expect(checkParts([poppler])).toEqual([{ ...poppler, problem: "reason" }]);
    expect(checkParts([poppler], own)).toEqual([]);
    expect(checkParts([apk("poppler", "GPL-3.0-only")], own)[0]?.problem).toBe("changed");
  });

  it("refuses GPL inside the app, AGPL everywhere, and what names no licence", () => {
    const npm = (name: string, licence: string) => ({ ...apk(name, licence), kind: "npm" });
    const own = { a: { licence: "AGPL-3.0-only", reason: "No." } };
    const found = checkParts(
      [npm("g", "GPL-3.0-only"), npm("m", "MPL-2.0"), apk("a", "AGPL-3.0-only"), npm("n", "")],
      own,
    );
    expect(found.map((one) => `${one.name} ${one.problem}`)).toEqual([
      "g inside",
      "a never",
      "n none",
    ]);
  });
});

describe("the notices", () => {
  beforeAll(() => {
    files({
      "package.json": { name: "app", version: "1.0.0" },
      "main.js": 'import { a } from "a"; import { shape } from "./parts/index.js"; use(a, shape);',
      "parts/package.json": { name: "parts" },
      "parts/index.js": "export const shape = 1;",
      "parts/THIRD-PARTY-NOTICES.txt": "Shapes by Example Icons",
      "node_modules/a/package.json": {
        name: "a",
        version: "1.2.3",
        license: "ISC",
        main: "dist/a.js",
        repository: { url: "git+https://example.com/a.git" },
      },
      "node_modules/a/LICENSE.md": "ISC, Copyright Example A",
      "node_modules/a/license.js": "never a text",
      "node_modules/a/dist/package.json": { type: "module" },
      "node_modules/a/dist/a.js": 'export { b as a } from "@s/b";',
      "node_modules/a/node_modules/@s/b/package.json": {
        name: "@s/b",
        version: "2.0.0",
        licenses: [{ type: "MIT" }],
        author: { name: "Example B" },
      },
      "node_modules/a/node_modules/@s/b/index.js": "export const b = 2;",
      "node_modules/unused/package.json": { name: "unused", version: "1.0.0" },
    });
  });

  it("reads what is installed, also inside other packages", () => {
    const notices = installedNotices(folder);
    expect(notices.map((one) => one.name)).toEqual(["a", "@s/b", "unused"]);
    const text = writeNotices([...notices, ...notices], "Pantry");
    expect(text.match(/^a 1\.2\.3$/gmu)).toHaveLength(1);
    expect(text).toContain("Source: https://example.com/a\n");
    expect(text).toContain("ISC, Copyright Example A");
    expect(text).not.toContain("never a text");
    expect(text).toContain("Copyright (c) Example B\n\nPermission is hereby granted");
    expect(text).toContain("unused 1.0.0\nLicence: not named");
  });

  it("writes beside the page what went into it, and nothing else", async () => {
    const plugin = licenceNotices({ app: "Pantry" });
    const build = await rolldown({ input: join(folder, "main.js"), plugins: [plugin] });
    const { output } = await build.generate({ minify: true });
    const file = output.find((one) => one.fileName === "third-party-notices.txt");
    const text = String(file?.type === "asset" && file.source);
    for (const word of ["Example A", "Example B", "Shapes by Example Icons"])
      expect(text).toContain(word);
    expect(text).not.toContain("unused");
    expect(text).not.toMatch(/^app 1/mu);
  });
});

describe("the check of an image", () => {
  it("reads Alpine and npm packages and takes the app's reasons", () => {
    files({
      "image/usr/lib/apk/db/installed":
        "P:busybox\nV:1.38.0-r13\nL:GPL-2.0-only\n\nP:poppler\nV:26.1\nL:GPL-2.0-or-later\n\n",
      "image/app/node_modules/@s/c/package.json": { name: "@s/c", version: "1.0.0" },
      "image/app/node_modules/d/package.json": { name: "d", version: "1.0.0", license: "MIT" },
      "image/app/node_modules/d/node_modules/e/package.json": { name: "e", license: "ISC" },
      "image/app/package.json": { name: "own" },
      "reasons.json": [
        { package: "poppler", license: "GPL-2.0-or-later", reason: "Pictures of PDF pages." },
      ],
    });
    const parts = imageParts(join(folder, "image"));
    expect(parts.map((part) => part.name)).toEqual(["busybox", "poppler", "@s/c", "d", "e"]);
    expect(checkParts(parts).map((one) => one.name)).toEqual(["poppler", "@s/c"]);
    const left = checkParts(parts, ownReasons(join(folder, "reasons.json")));
    expect(report(parts, left)).toContain("2 packages of Alpine, 3 npm packages, 1 to look at");
    expect(report(parts, left)).toContain("| @s/c 1.0.0 | none | names no licence |");
  });
});
