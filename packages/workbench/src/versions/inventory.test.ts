import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  apkFromDatabase,
  apkFromList,
  bundledComponents,
  componentsFromFile,
  installedComponents,
  licenceOf,
  sourceOf,
} from "./inventory.js";
import { componentsToCsv } from "./versions.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const pkg = (dir: string, manifest: Record<string, unknown>) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
};

/** A made-up workspace: root/node_modules holds the hoisted packages, app/node_modules one other version. */
function workspace() {
  const root = mkdtempSync(join(tmpdir(), "components-"));
  dirs.push(root);
  pkg(join(root, "app"), {
    name: "demo-house",
    version: "1.2.0",
    license: "Apache-2.0",
    repository: "github:demo/demo-house",
    dependencies: { "demo-router": "^2", "demo-shared": "^1" },
    devDependencies: { "demo-test": "^1" },
  });
  pkg(join(root, "node_modules/demo-router"), {
    name: "demo-router",
    version: "2.0.1",
    license: "MIT",
    repository: { type: "git", url: "git+https://github.com/demo/router.git" },
    dependencies: { "demo-shared": "^2", "demo-old": "^1" },
  });
  pkg(join(root, "node_modules/demo-shared"), {
    name: "demo-shared",
    version: "2.0.0",
    license: "ISC",
  });
  pkg(join(root, "app/node_modules/demo-shared"), {
    name: "demo-shared",
    version: "1.5.0",
    license: "ISC",
  });
  pkg(join(root, "node_modules/demo-old"), {
    name: "demo-old",
    version: "0.1.0",
    licenses: [{ type: "MIT" }, { type: "Apache-2.0" }],
  });
  pkg(join(root, "node_modules/demo-test"), {
    name: "demo-test",
    version: "1.0.0",
    license: "MIT",
  });
  return root;
}

describe("installedComponents", () => {
  it("lists what the app reaches, with levels, resolved like Node", () => {
    const root = workspace();
    const list = installedComponents({ app: join(root, "app"), root });
    expect(list.map((c) => [c.kind, c.name, c.version, c.licence, c.level])).toEqual([
      ["app", "demo-house", "1.2.0", "Apache-2.0", 0],
      ["npm", "demo-router", "2.0.1", "MIT", 1],
      ["npm", "demo-shared", "1.5.0", "ISC", 1],
      ["npm", "demo-shared", "2.0.0", "ISC", 2],
      ["npm", "demo-old", "0.1.0", "(MIT OR Apache-2.0)", 2],
    ]);
    expect(list[0]!.source).toBe("https://github.com/demo/demo-house");
    expect(list[1]!.source).toBe("https://github.com/demo/router");
    expect(list.map((c) => c.requiredBy)).toEqual([
      undefined,
      ["app"],
      ["app"],
      ["npm:demo-router@2.0.1"],
      ["npm:demo-router@2.0.1"],
    ]);
    // devDependencies are not part of the image
    expect(list.some((c) => c.name === "demo-test")).toBe(false);
  });

  it("adds bundled code below its carrier, only for the installed version", () => {
    const root = workspace();
    const installed = installedComponents({ app: join(root, "app"), root });
    const bundled = bundledComponents(installed, [
      { in: "demo-router@2.0.1", package: "tiny-uri", version: "3.0.0", license: "BSD-3-Clause" },
      { in: "demo-router@1.0.0", package: "gone", version: "1.0.0", license: "MIT" },
    ]);
    expect(bundled).toEqual([
      {
        kind: "bundled",
        name: "tiny-uri",
        version: "3.0.0",
        licence: "BSD-3-Clause",
        level: 2,
        source: "in demo-router@2.0.1",
        requiredBy: ["npm:demo-router@2.0.1"],
      },
    ]);
  });
});

describe("the same version in two folders", () => {
  it("is listed once, with everything that needs it", () => {
    const root = workspace();
    pkg(join(root, "node_modules/demo-old/node_modules/demo-router"), {
      name: "demo-router",
      version: "2.0.1",
      license: "MIT",
    });
    pkg(join(root, "node_modules/demo-old"), {
      name: "demo-old",
      version: "0.1.0",
      license: "MIT",
      dependencies: { "demo-router": "^2" },
    });
    const routers = installedComponents({ app: join(root, "app"), root }).filter(
      (c) => c.name === "demo-router",
    );
    expect(routers).toHaveLength(1);
    expect(routers[0]!.requiredBy).toEqual(["app", "npm:demo-old@0.1.0"]);
  });
});

describe("apk's database", () => {
  // The shape of /lib/apk/db/installed: checksum, package, version, …, then its files.
  const database = `C:Q1demo=
P:musl
V:1.2.5-r9
A:x86_64
L:MIT
o:musl
U:https://musl.libc.org/
c:1111111111111111111111111111111111111111
p:so:libc.musl-x86_64.so.1=1
F:lib
R:libc.musl-x86_64.so.1
a:0:0:777

P:busybox
V:1.37.0-r12
L:GPL-2.0-only
o:busybox
c:2222222222222222222222222222222222222222
D:so:libc.musl-x86_64.so.1
p:cmd:busybox=1.37.0-r12

P:busybox-binsh
V:1.37.0-r12
L:GPL-2.0-only
o:busybox
D:busybox=1.37.0-r12
i:busybox=1.37.0-r12
p:/bin/sh cmd:sh=1.37.0-r12

P:alpine-baselayout
V:3.6.8-r1
L:GPL-2.0-only
D:alpine-baselayout-data=3.6.8-r1 /bin/sh !old-layout

P:alpine-baselayout-data
V:3.6.8-r1
L:GPL-2.0-only

P:leftover
V:1-r0
L:MIT
`;

  it("names origin, commit and what needs each package, by name, by what it provides and on its own", () => {
    const list = apkFromDatabase(database, "alpine-baselayout\nbusybox>1.36\n");
    expect(Object.fromEntries(list.map((c) => [c.name, c.requiredBy]))).toEqual({
      musl: ["apk:busybox@1.37.0-r12"],
      busybox: ["image", "apk:busybox-binsh@1.37.0-r12"],
      "busybox-binsh": ["apk:busybox@1.37.0-r12", "apk:alpine-baselayout@3.6.8-r1"],
      "alpine-baselayout": ["image"],
      "alpine-baselayout-data": ["apk:alpine-baselayout@3.6.8-r1"],
      leftover: undefined,
    });
    expect(list[0]).toEqual({
      kind: "apk",
      name: "musl",
      version: "1.2.5-r9",
      licence: "MIT",
      level: 2,
      source: "https://musl.libc.org/",
      origin: "musl",
      commit: "1111111111111111111111111111111111111111",
      requiredBy: ["apk:busybox@1.37.0-r12"],
    });
    expect(list.find((c) => c.name === "busybox")?.level).toBe(1);
  });

  it("finds nothing in something else", () => {
    expect(apkFromDatabase("not a database")).toEqual([]);
  });
});

describe("helpers", () => {
  it("reads apk list --installed", () => {
    const list = apkFromList(
      [
        "musl-1.2.5-r9 x86_64 {musl} (MIT) [installed]",
        "libssl3-3.3.2-r1 aarch64 {openssl} (Apache-2.0) [installed]",
        "ca-certificates-bundle-20240705-r0 x86_64 {ca-certificates} (MPL-2.0 AND MIT) [installed]",
        "WARNING: something else",
      ].join("\n"),
    );
    expect(list.map((c) => [c.name, c.version, c.licence])).toEqual([
      ["musl", "1.2.5-r9", "MIT"],
      ["libssl3", "3.3.2-r1", "Apache-2.0"],
      ["ca-certificates-bundle", "20240705-r0", "MPL-2.0 AND MIT"],
    ]);
  });

  it("turns old licence and repository forms into plain ones", () => {
    expect(licenceOf({ license: { type: "BSD-2-Clause" } })).toBe("BSD-2-Clause");
    expect(licenceOf({ licenses: [{ type: "MIT" }] })).toBe("MIT");
    expect(licenceOf({})).toBe("");
    expect(sourceOf("git@github.com:demo/x.git")).toBe("https://github.com/demo/x");
    expect(sourceOf("git://github.com/demo/x.git")).toBe("https://github.com/demo/x");
    expect(sourceOf(undefined)).toBe("");
  });

  it("componentsFromFile reads the CSV of the build, null without it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "components-"));
    dirs.push(dir);
    expect(await componentsFromFile(join(dir, "none.csv"))()).toBeNull();
    const now = join(dir, "components.csv");
    const before = join(dir, "before.csv");
    writeFileSync(
      now,
      componentsToCsv([{ kind: "npm", name: "a", version: "2", licence: "MIT", level: 1 }]),
    );
    writeFileSync(
      before,
      componentsToCsv([{ kind: "npm", name: "a", version: "1", licence: "MIT", level: 1 }]),
    );
    expect(await componentsFromFile(now, { version: "1.1.0", path: before })()).toEqual({
      current: [{ kind: "npm", name: "a", version: "2", licence: "MIT", level: 1 }],
      previous: {
        version: "1.1.0",
        components: [{ kind: "npm", name: "a", version: "1", licence: "MIT", level: 1 }],
      },
    });
  });
});
