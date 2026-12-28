import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readZip } from "../zip.js";
import { buildModule, I, memoryImport, op } from "../runner/wasm-builder.js";
import { buildCatalogue } from "./build.js";
import { buildCode, builtFiles, codePackages, unpublished } from "./build-code.js";
import { readConfig } from "./cli.js";

const TEMPLATE = new URL("../../../../registry/template/", import.meta.url).pathname;
const CREATED = "2026-12-01T00:00:00.000Z";
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const good = buildModule({
  imports: [memoryImport()],
  funcs: [
    { type: I(1), body: op.i32(1024), export: "buffer" },
    { type: I(2), body: op.i32(0), export: "event" },
  ],
});

/** A made-up registry with one package "garden" whose code "builds" by copying a prepared module. */
function registry(script: string) {
  const root = mkdtempSync(join(tmpdir(), "registry-code-"));
  dirs.push(root);
  cpSync(TEMPLATE, root, { recursive: true });
  const dir = join(root, "packages/garden");
  cpSync(join(root, "packages/my_package"), dir, { recursive: true });
  rmSync(join(root, "packages/my_package"), { recursive: true });
  const m = join(dir, "manifest.yaml");
  writeFileSync(
    m,
    `${readFileSync(m, "utf8").replace("id: my_package", "id: garden")}code:\n  module: code/package.wasm\n  actions: true\n`,
  );
  writeFileSync(
    join(dir, "LICENSE"),
    readFileSync(join(dir, "LICENSE"), "utf8").replace("<year> <name>", "2026 Demo"),
  );
  mkdirSync(join(dir, "code"), { recursive: true });
  writeFileSync(join(dir, "code/build.sh"), script);
  writeFileSync(join(root, "good.wasm"), good);
  return { root, dir, out: join(root, "built"), work: join(root, "work") };
}

const copying =
  'set -e\nmkdir -p code/data "$BUILD"\ncp "$MODULE_SOURCE" code/package.wasm\necho made-up > code/data/words.txt\n';

describe("building code from source", () => {
  it("runs build.sh, moves the module and data out of the folder and checks the module", () => {
    const r = registry(copying);
    process.env.MODULE_SOURCE = join(r.root, "good.wasm");
    expect(codePackages(join(r.root, "packages"))).toEqual([r.dir]);
    const b = buildCode(r.dir, { wasiSdk: "/nowhere", work: r.work, out: r.out, stdio: "ignore" });
    expect(b).toEqual({ id: "garden", size: good.length, problems: [] });
    expect(existsSync(join(r.dir, "code/package.wasm"))).toBe(false);
    expect(existsSync(join(r.dir, "code/data"))).toBe(false);
    const built = builtFiles(r.out);
    expect(built.garden!.map(([p]) => p)).toEqual(["code/data/words.txt", "code/package.wasm"]);

    // The catalogue puts the built files into the archive and needs them for a new version.
    const base = {
      packagesDir: join(r.root, "packages"),
      archiveBase: "archives/",
      source: "https://example.org/registry",
      created: CREATED,
      anchors: readConfig(r.root).anchors,
    };
    expect(buildCatalogue(base).problems).toEqual([
      "garden: code/package.wasm is not built; run basis-registry build first",
    ]);
    const k = buildCatalogue({ ...base, built });
    expect(k.problems).toEqual([]);
    const archive = k.all.get("garden-1.0.0.zip")!;
    expect([...readZip(archive).keys()]).toContain("code/package.wasm");
    expect(k.catalogue.packages[0]!.versions[0]).toMatchObject({ code: true, level: "local" });

    // Published: the module need not be built again; the sources are compared with the published archive.
    const previous = { ...k.catalogue, noUpdate: [] };
    const again = buildCatalogue({ ...base, previous, published: () => archive });
    expect(again.problems).toEqual([]);
    expect(again.all.get("garden-1.0.0.zip")).toBe(archive);
    expect(unpublished([r.dir], k.catalogue)).toEqual([]);
    writeFileSync(join(r.dir, "code/build.sh"), `${copying}# changed\n`);
    expect(buildCatalogue({ ...base, previous, published: () => archive }).problems).toEqual([
      "garden: version 1.0.0 is already published with other content; raise the version",
    ]);
    expect(unpublished([r.dir], null)).toEqual([r.dir]);
  });

  it("tells build.sh where the code kit is", () => {
    const r = registry(`${copying}test -f "$BASIS_KIT/kit.h"\n`);
    process.env.MODULE_SOURCE = join(r.root, "good.wasm");
    const b = buildCode(r.dir, { wasiSdk: "/nowhere", work: r.work, out: r.out, stdio: "ignore" });
    expect(b.problems).toEqual([]);
  });

  it("names a failing script, a missing module and a module outside the ABI", () => {
    const r = registry("exit 3\n");
    const o = { wasiSdk: "/nowhere", work: r.work, out: r.out, stdio: "ignore" as const };
    expect(buildCode(r.dir, o).problems).toEqual(["code/build.sh ended with 3"]);
    writeFileSync(join(r.dir, "code/build.sh"), "true\n");
    expect(buildCode(r.dir, o).problems).toEqual(["code/build.sh did not write code/package.wasm"]);
    writeFileSync(join(r.dir, "code/build.sh"), "printf 'not wasm' > code/package.wasm\n");
    expect(buildCode(r.dir, o).problems[0]).toMatch(/^code\/package\.wasm: module\.notWasm/);
  });
});
