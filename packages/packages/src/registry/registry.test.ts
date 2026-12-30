import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { readBundle } from "../bundle.js";
import { readCatalogue, versionTexts } from "../catalogue.js";
import { demoCatalogue } from "../test-support.js";
import { readPublicKey, verifySignature } from "../signature.js";
import { buildBundle, BundleBuildError } from "./bundle-build.js";
import { buildCatalogue, catalogueBytes, packageArchive } from "./build.js";
import { checkPackage, foreignAddresses } from "./check.js";
import { main, readConfig, KEY_VARIABLE } from "./cli.js";
import { keyChangeFor, keyInfo, signatureFor } from "./sign.js";

const TEMPLATE = new URL("../../../../registry/template/", import.meta.url).pathname;
const CREATED = "2026-12-01T00:00:00.000Z";
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A made-up registry: the template package as "garden" and a second package "herbs" it depends on. */
function registry(): string {
  const root = mkdtempSync(join(tmpdir(), "registry-"));
  dirs.push(root);
  cpSync(TEMPLATE, root, { recursive: true });
  const pkg = (id: string, name: string, deps = "{}") => {
    const dir = join(root, "packages", id);
    cpSync(join(root, "packages/my_package"), dir, { recursive: true });
    const m = readFileSync(join(dir, "manifest.yaml"), "utf8")
      .replace("id: my_package", `id: ${id}`)
      .replace("name: My package", `name: ${name}`)
      .replace("dependencies: {}", `dependencies: ${deps}`);
    writeFileSync(join(dir, "manifest.yaml"), m);
    const lic = readFileSync(join(dir, "LICENSE"), "utf8").replace(
      "<year> <name>",
      "2026 Demo Author",
    );
    writeFileSync(join(dir, "LICENSE"), lic);
    return dir;
  };
  pkg("garden", "Garden", '{ herbs: "^1.0.0" }');
  pkg("herbs", "Herbs");
  rmSync(join(root, "packages/my_package"), { recursive: true });
  return root;
}

const keyPair = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    publicPem: publicKey.export({ format: "pem", type: "spki" }).toString(),
  };
};

describe("anchors", () => {
  it("adds up several lists, also one of an installed npm package", () => {
    // Inside the repository, so `@basis-app/ui` resolves through its node_modules.
    const root = mkdtempSync(
      new URL("../../../../node_modules/.registry-anchors-", import.meta.url).pathname,
    );
    dirs.push(root);
    writeFileSync(join(root, "own.yaml"), "- anchor: rooms.list\n  page: /rooms\n");
    writeFileSync(
      join(root, "registry.yaml"),
      "anchors: [own.yaml, '@basis-app/ui/anchors.yaml', '@basis-app/workbench/anchors.yaml']\n",
    );
    const names = readConfig(root).anchors.map((a) => a.anchor);
    expect(names).toContain("rooms.list");
    expect(names).toContain("appbar.search");
    expect(names).toContain("assistant.tips");
    writeFileSync(join(root, "registry.yaml"), "anchors: [{ anchor: menu }]\n");
    expect(readConfig(root).anchors).toEqual([{ anchor: "menu" }]);
  });
});

describe("check", () => {
  it("accepts the template as a template, but not with its placeholders as a package", () => {
    const t = join(TEMPLATE, "packages/my_package");
    const { anchors } = readConfig(TEMPLATE);
    expect(checkPackage(t, { template: true, anchors }).problems).toEqual([]);
    expect(checkPackage(t, { anchors }).problems).toContain("LICENSE: fill in <year> and <name>");
    // Without the app's anchors the tour step points nowhere.
    expect(checkPackage(t, { template: true }).problems).toEqual([
      'contents/tours.yaml: tour "first_steps" step "menu": unknown anchor "menu"',
    ]);
  });

  it("finds missing files, program files, a wrong id, a wrong licence and real addresses", () => {
    const dir = join(registry(), "packages/garden");
    rmSync(join(dir, "CHANGELOG.md"));
    writeFileSync(join(dir, "plugin.wasm"), "x");
    writeFileSync(join(dir, "LICENSE"), "Apache License\n");
    writeFileSync(
      join(dir, "contents/tips.yaml"),
      "- key: a\n  text: { en: Write to someone@gmail.test.invalid.com, de: x }\n  manual: /help/\n",
    );
    const p = checkPackage(dir, { anchors: readConfig(join(dir, "../..")).anchors }).problems.join(
      "\n",
    );
    expect(p).toContain("CHANGELOG.md is missing");
    expect(p).toContain("plugin.wasm: ready-made program files");
    expect(p).toContain('LICENSE: does not match the licence "MIT"');
    expect(p).toContain("contents/tips.yaml: only made-up addresses");
    const moved = join(dir, "..", "other");
    cpSync(dir, moved, { recursive: true });
    expect(checkPackage(moved).problems.join("\n")).toContain(
      'id "garden" must be the folder name "other"',
    );
  });

  it("tells made-up addresses from real ones", () => {
    expect(foreignAddresses("mail a@example.org, https://x.test/a, www.example.com")).toEqual([]);
    expect(
      foreignAddresses("see https://shop.example.de and b@mail.example.net.evil.com"),
    ).toHaveLength(2);
  });

  it("asks for the code to be built from source", () => {
    const dir = join(registry(), "packages/garden");
    const m = readFileSync(join(dir, "manifest.yaml"), "utf8");
    writeFileSync(join(dir, "manifest.yaml"), `${m}code:\n  module: code/package.wasm\n`);
    expect(checkPackage(dir).problems.join("\n")).toContain("code/build.sh is missing");
  });

  it("reports rights of a tool that are not clear (#481)", () => {
    const dir = join(registry(), "packages/garden");
    const m = readFileSync(join(dir, "manifest.yaml"), "utf8");
    const tool =
      "{ name: water, title: Water, de: { title: Giessen }, description: Waters., kind: write, rights: [Z] }";
    writeFileSync(
      join(dir, "manifest.yaml"),
      `${m}code:\n  module: code/package.wasm\n  tools:\n    - ${tool}\n`,
    );
    expect(checkPackage(dir).problems.join("\n")).toContain("rights of water must be a list");
  });
});

describe("catalogue", () => {
  const build = (root: string, more = {}) =>
    buildCatalogue({
      packagesDir: join(root, "packages"),
      archiveBase: "archives/",
      source: "https://example.org/registry",
      publisher: "org.example",
      created: CREATED,
      anchors: readConfig(root).anchors,
      ...more,
    });

  it("builds a catalogue the app reads, with deterministic archives", () => {
    const root = registry();
    const a = build(root);
    expect(a.problems).toEqual([]);
    const k = readCatalogue(JSON.parse(Buffer.from(catalogueBytes(a.catalogue)).toString()));
    expect(k.packages.map((p) => p.id)).toEqual(["garden", "herbs"]);
    const garden = k.packages[0]!;
    expect(garden).toMatchObject({
      publisher: "org.example",
      de: { name: "Mein Paket" },
      current: "1.0.0",
    });
    expect(garden.versions[0]).toMatchObject({
      archive: "archives/garden-1.0.0.zip",
      level: "templates",
      dependencies: { herbs: "^1.0.0" },
    });
    expect(garden.versions[0]!.de).toEqual({
      readme: expect.stringContaining("# Mein Paket") as string,
      changelog: expect.stringContaining("Erste Version") as string,
    });
    expect(versionTexts(garden.versions[0]!, "de").readme).toContain("Mein Paket");
    expect(versionTexts(garden.versions[0]!, "en").readme).toContain("# My package");
    expect(garden.versions[0]!.contents.tours).toEqual([
      { key: "first_steps", name: "First steps", de: "Erste Schritte" },
    ]);
    expect(packageArchive(join(root, "packages/garden"))).toEqual(a.all.get("garden-1.0.0.zip"));
  });

  it("keeps published versions and refuses a changed one", () => {
    const root = registry();
    const first = build(root);
    const previous = readCatalogue(first.catalogue);
    const again = build(root, { previous });
    expect(again.problems).toEqual([]);
    expect(again.archives.size).toBe(0);
    writeFileSync(join(root, "packages/herbs/README.md"), "# Herbs\n\nChanged.\n");
    expect(build(root, { previous }).problems).toEqual([
      "herbs: version 1.0.0 is already published with other content; raise the version",
    ]);
    const m = join(root, "packages/herbs/manifest.yaml");
    writeFileSync(m, readFileSync(m, "utf8").replace("version: 1.0.0", "version: 1.1.0"));
    const next = build(root, { previous });
    expect(next.problems).toEqual([]);
    const herbs = next.catalogue.packages.find((p) => p.id === "herbs")!;
    expect(herbs.versions.map((v) => v.version)).toEqual(["1.1.0", "1.0.0"]);
    expect([...next.archives.keys()]).toEqual(["herbs-1.1.0.zip"]);
  });
});

describe("signing", () => {
  it("signs so that the app's check accepts it, and signs a key change", () => {
    const k = keyPair();
    const data = new Uint8Array(Buffer.from('{"format":1}\n'));
    const sig = signatureFor(data, k.privatePem, CREATED);
    const pub = readPublicKey(k.publicPem);
    expect(keyInfo(k.privatePem).id).toBe(pub.id);
    expect(verifySignature(data, sig, [pub]).ok).toBe(true);
    expect(verifySignature(new Uint8Array(Buffer.from("{}")), sig, [pub]).ok).toBe(false);
    const next = keyPair();
    const change = keyChangeFor(next.publicPem, k.privatePem);
    expect(
      verifySignature(new Uint8Array(Buffer.from(readPublicKey(next.publicPem).pem)), change, [pub])
        .ok,
    ).toBe(true);
  });

  it("refuses keys that are not Ed25519", () => {
    const rsa = generateKeyPairSync("rsa", { modulusLength: 1024 })
      .privateKey.export({ format: "pem", type: "pkcs8" })
      .toString();
    expect(() => signatureFor(new Uint8Array(1), rsa)).toThrow();
  });
});

describe("command line and bundle", () => {
  const run = (cwd: string, args: string[], env: Record<string, string> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = main(args, { cwd, env, out: (l) => out.push(l), err: (l) => err.push(l) });
    return { code, out, err };
  };

  it("puts the app's own head and foot around the website when registry.yaml names a folder", () => {
    const root = registry();
    run(root, ["catalogue", "--out", "site", "--created", CREATED]);
    const before = readFileSync(join(root, "site/catalogue.json"), "utf8");
    const config = parse(readFileSync(join(root, "registry.yaml"), "utf8")) as {
      website: Record<string, unknown>;
    };
    config.website.frame = "frame";
    writeFileSync(join(root, "registry.yaml"), stringify(config));
    mkdirSync(join(root, "frame"));
    for (const f of ["header.de", "header.en", "footer.de"])
      writeFileSync(join(root, `frame/${f}.html`), `<p>${f}</p>`);
    writeFileSync(join(root, "frame/frame.css"), "p { margin: 0 }");
    const missing = run(root, ["website", "--out", "site"]);
    expect(missing.code).toBe(1);
    expect(missing.err.join()).toContain("footer.en.html is missing");
    writeFileSync(join(root, "frame/footer.en.html"), "<p>footer.en</p>");
    expect(run(root, ["website", "--out", "site"]).out).toEqual(["website: 13 files"]);
    const page = readFileSync(join(root, "site/en/index.html"), "utf8");
    expect(page).toContain("<p>header.en</p>");
    expect(page).toContain("<p>footer.en</p>");
    expect(page).toContain('href="../frame/frame.css?v=');
    expect(readFileSync(join(root, "site/frame/frame.css"), "utf8")).toBe("p { margin: 0 }");
    expect(readFileSync(join(root, "site/catalogue.json"), "utf8")).toBe(before);
  });

  it("checks, builds, signs and bundles a registry", () => {
    const root = registry();
    const k = keyPair();
    expect(run(root, ["check"]).out).toEqual(["garden: ok", "herbs: ok"]);
    expect(run(root, ["catalogue", "--out", "site", "--created", CREATED]).code).toBe(0);
    expect(run(root, ["sign", "site/catalogue.json"]).err).toEqual([`${KEY_VARIABLE} is not set`]);
    expect(run(root, ["sign", "site/catalogue.json"], { [KEY_VARIABLE]: k.privatePem }).code).toBe(
      0,
    );
    expect(run(root, ["website", "--out", "site"]).out).toEqual(["website: 12 files"]);
    expect(readFileSync(join(root, "site/package/garden/index.html"), "utf8")).toContain(
      "My App – Paketkatalog",
    );
    const r = run(root, [
      "bundle",
      "--site",
      "site",
      "--out",
      "garden.zip",
      "--created",
      CREATED,
      "garden",
    ]);
    expect(r.err).toEqual([]);
    const keys = [{ role: "signing" as const, pem: k.publicPem, test: true }];
    const b = readBundle(new Uint8Array(readFileSync(join(root, "garden.zip"))), {
      keys,
      now: Date.parse(CREATED),
    });
    expect(b.check.kind).toBe("project");
    expect(b.packages.map((p) => [p.entry.id, p.entry.chosen])).toEqual([
      ["herbs", false],
      ["garden", true],
    ]);
    // A second build with the published catalogue writes nothing new and keeps the bytes.
    const before = readFileSync(join(root, "site/catalogue.json"));
    expect(run(root, ["catalogue", "--out", "site", "--created", CREATED]).out[0]).toContain(
      "0 new archives",
    );
    expect(readFileSync(join(root, "site/catalogue.json"))).toEqual(before);
  });

  it("fails on a problem and names it", () => {
    const root = registry();
    rmSync(join(root, "packages/herbs/LICENSE"));
    const r = run(root, ["check"]);
    expect(r.code).toBe(1);
    expect(r.err).toEqual(["herbs: LICENSE is missing"]);
    expect(run(root, ["catalogue"]).code).toBe(1);
    expect(run(root, ["nothing"]).code).toBe(2);
    const m = join(root, "packages/garden/manifest.yaml");
    writeFileSync(
      m,
      readFileSync(m, "utf8").replace("categories: [examples]", "categories: [other]"),
    );
    expect(run(root, ["check", "packages/garden"]).err).toEqual([
      'garden: manifest.yaml: unknown category "other"; one of examples',
    ]);
  });

  it("refuses a bundle with a missing or changed archive", () => {
    const root = registry();
    run(root, ["catalogue", "--out", "site", "--created", CREATED]);
    const k = keyPair();
    const catalogue = new Uint8Array(readFileSync(join(root, "site/catalogue.json")));
    const signature = signatureFor(catalogue, k.privatePem, CREATED);
    const base = { catalogue, signature, ids: ["garden"] };
    expect(() => buildBundle({ ...base, archive: () => null })).toThrow(BundleBuildError);
    expect(() => buildBundle({ ...base, archive: () => new Uint8Array(3) })).toThrow(
      "differs from the catalogue",
    );
    expect(() => buildBundle({ ...base, ids: ["nothing"], archive: () => null })).toThrow(
      "not in the catalogue",
    );
  });
});

describe("content names", () => {
  it("take the German name of a content and keep it through the catalogue", async () => {
    const { defaultContentNames } = await import("./build.js");
    const names = defaultContentNames("signs", [
      { key: "a", name: "Network card", de: { name: "Netzwerkkarte" } },
      { key: "b", title: { en: "Shed", de: "Schuppen" } },
      { key: "c", name: "Box" },
    ]);
    expect(names).toEqual([
      { key: "a", name: "Network card", de: "Netzwerkkarte" },
      { key: "b", name: "Shed", de: "Schuppen" },
      { key: "c", name: "Box" },
    ]);
    const k = demoCatalogue();
    for (const v of k.packages[0]!.versions) v.contents = { signs: names };
    const read = readCatalogue(k).packages[0]!.versions;
    expect(read.map((v) => v.contents.signs)).toEqual(read.map(() => names));
  });
});
