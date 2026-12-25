import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { BundleError } from "./bundle.js";
import { isBundle, readBundle } from "./bundle.js";
import { readCatalogue } from "./catalogue.js";
import { bytes, demoCatalogue, signatureFile, testKey } from "./test-support.js";
import { PACKAGE_ZIP_LIMITS, writeZip, readZip, ZipError } from "./zip.js";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const key = testKey();
const keys = [{ role: "signing" as const, pem: key.pem, test: true }];
const garden = bytes("made-up archive of garden 1.1.0");
const herbs = bytes("made-up archive of herbs 1.0.0");

/** The demo catalogue with the real checksums and sizes of the made-up archives. */
function catalogue(created = "2026-12-01T00:00:00Z") {
  const k = demoCatalogue(created);
  k.packages[0]!.versions[1]!.sha256 = sha(garden);
  k.packages[0]!.versions[1]!.size = garden.length;
  k.packages[1]!.versions[0]!.sha256 = sha(herbs);
  k.packages[1]!.versions[0]!.size = herbs.length;
  return k;
}

const entry = (id: string, version: string, data: Uint8Array, chosen = true) => ({
  id,
  version,
  name: id,
  archive: `packages/${id}-${version}.zip`,
  sha256: sha(data),
  size: data.length,
  chosen,
});

function bundle(
  o: {
    signed?: boolean;
    extra?: Array<[string, Uint8Array]>;
    index?: object;
    garden?: Uint8Array;
    signKey?: typeof key;
  } = {},
) {
  const k = bytes(catalogue());
  const index = {
    format: 1,
    kind: "basis-bundle",
    created: "2026-12-10T00:00:00Z",
    source: "https://example.org/registry",
    catalogue: "https://catalogue.example.org/catalogue.json",
    app: "0.3.0",
    // herbs first on purpose: the order follows the dependencies.
    packages: [entry("garden.herbs", "1.0.0", herbs), entry("garden", "1.1.0", garden, false)],
    ...o.index,
  };
  return writeZip([
    ["bundle.json", bytes(index)],
    ["packages/garden.herbs-1.0.0.zip", herbs],
    ["packages/garden-1.1.0.zip", o.garden ?? garden],
    ...(o.signed === false
      ? []
      : ([
          ["catalogue.json", k],
          ["catalogue.sig", signatureFile(k, o.signKey ?? key)],
        ] as Array<[string, Uint8Array]>)),
    ...(o.extra ?? []),
  ]);
}

const reasons = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as BundleError).reasons.map((r) => r.key);
  }
  throw new Error("did not fail");
};

describe("bundle", () => {
  it("is told apart from a single package", () => {
    expect(isBundle(bundle())).toBe(true);
    expect(isBundle(writeZip([["manifest.yaml", bytes("id: garden")]]))).toBe(false);
  });

  it("needs no confirmation with a valid signature, and orders by dependencies", () => {
    const b = readBundle(bundle(), { keys, now: Date.parse("2026-12-12T00:00:00Z") });
    expect(b.check).toMatchObject({ kind: "project", official: true, confirm: false, test: true });
    expect(b.check.old).toBeUndefined();
    expect(b.packages.map((p) => p.entry.id)).toEqual(["garden", "garden.herbs"]);
    expect(b.packages.every((p) => p.catalogue === "same" && !p.check.confirm)).toBe(true);
    expect(Buffer.from(b.packages[0]!.archive).equals(Buffer.from(garden))).toBe(true);
  });

  it("marks an old signed catalogue", () => {
    const b = readBundle(bundle(), { keys, now: Date.parse("2027-06-01T00:00:00Z") });
    expect(b.check.old).toBe(true);
  });

  it("asks for confirmation without a signature or with a wrong one", () => {
    expect(readBundle(bundle({ signed: false }), { keys }).check).toMatchObject({
      kind: "unsigned",
      confirm: true,
    });
    expect(readBundle(bundle({ signKey: testKey() }), { keys }).check).toMatchObject({
      kind: "invalid",
      confirm: true,
    });
  });

  it("refuses foreign files", () => {
    expect(
      reasons(() => readBundle(bundle({ extra: [["run-me.sh", bytes("echo")]] }), { keys })),
    ).toEqual(["bundle.foreignFile"]);
  });

  it("refuses an archive that does not match the index", () => {
    const changed = bytes("made-up archive of garden 1.1.X");
    expect(reasons(() => readBundle(bundle({ garden: changed }), { keys }))).toContain(
      "bundle.checksumDiffers",
    );
    expect(reasons(() => readBundle(bundle({ garden: bytes("short") }), { keys }))).toContain(
      "bundle.sizeDiffers",
    );
  });

  it("refuses an archive whose index entry differs from the signed catalogue", () => {
    const evil = bytes("made-up archive of garden 1.1.0 but evil");
    const index = {
      packages: [entry("garden.herbs", "1.0.0", herbs), entry("garden", "1.1.0", evil)],
    };
    expect(reasons(() => readBundle(bundle({ garden: evil, index }), { keys }))).toEqual([
      "bundle.signedDiffers",
    ]);
  });

  it("checks against the official catalogue when it was fetched", () => {
    const official = readCatalogue({
      ...catalogue(),
      packages: [
        {
          ...catalogue().packages[0],
          versions: [{ ...catalogue().packages[0]!.versions[1]!, sha256: "c".repeat(64) }],
        },
      ],
    });
    expect(reasons(() => readBundle(bundle({ signed: false }), { keys, official }))).toEqual([
      "bundle.officialDiffers",
    ]);
  });

  it("names every problem of the index at once", () => {
    const index = {
      kind: "other",
      format: 2,
      packages: [
        { id: "Bad" },
        { ...entry("garden", "1.1.0", garden), archive: "elsewhere.zip", sha256: "x" },
      ],
    };
    expect(reasons(() => readBundle(bundle({ index }), { keys }))).toEqual([
      "bundle.kind",
      "bundle.format",
      "bundle.entryId",
      "bundle.archiveName",
      "bundle.sha256",
    ]);
  });

  it("reads Ablago's sammeldatei", () => {
    const k = bytes(catalogue());
    const z = writeZip([
      [
        "sammeldatei.json",
        bytes({
          format: 1,
          art: "dms-sammeldatei",
          erstellt: "2026-12-10T00:00:00Z",
          quelle: "q",
          katalog: "k",
          dms: null,
          pakete: [
            {
              id: "garden",
              version: "1.1.0",
              name: "Garden",
              archiv: "pakete/garden-1.1.0.zip",
              sha256: sha(garden),
              groesse: garden.length,
              gewaehlt: true,
            },
          ],
        }),
      ],
      ["pakete/garden-1.1.0.zip", garden],
      ["katalog.json", k],
      ["katalog.sig", signatureFile(k, key)],
    ]);
    const b = readBundle(z, { keys });
    expect(b.check.kind).toBe("project");
    expect(b.packages.map((p) => p.entry.id)).toEqual(["garden"]);
  });
});

describe("zip", () => {
  it("reads what it writes", () => {
    const z = writeZip([["a/b.txt", bytes("hello")]]);
    expect(Buffer.from(readZip(z).get("a/b.txt")!).toString()).toBe("hello");
  });

  it("refuses paths out of the archive and too much content", () => {
    expect(() => readZip(writeZip([["../evil", bytes("x")]]))).toThrow(ZipError);
    expect(() => readZip(writeZip([["/etc/x", bytes("x")]]))).toThrow(ZipError);
    expect(() =>
      readZip(writeZip([["big", new Uint8Array(2000)]]), { files: 5, unpacked: 1000 }),
    ).toThrow("zip.tooLarge");
    expect(() =>
      readZip(
        writeZip([
          ["a", bytes("1")],
          ["b", bytes("2")],
        ]),
        { files: 1, unpacked: 1000 },
      ),
    ).toThrow("zip.tooManyFiles");
    expect(() => readZip(bytes("not a zip"))).toThrow("zip.broken");
  });

  it("counts code on its own, other parts as the app names them", () => {
    const z = writeZip([
      ["code/model.bin", new Uint8Array(30 * 1048576)],
      ["contents/a.yaml", bytes("a")],
    ]);
    expect(readZip(z).get("code/model.bin")!.length).toBe(30 * 1048576);
    // Only the folder at the top is the package's code.
    expect(() => readZip(writeZip([["x/code/a", new Uint8Array(21 * 1048576)]]))).toThrow(
      "zip.tooLarge",
    );
    const parts = [
      { path: /^code\//, max: 100, key: "zip.codeTooLarge" },
      { path: /^samples\//, max: 200, key: "samples" },
    ];
    const read = (files: Array<[string, number]>) =>
      readZip(writeZip(files.map(([n, size]) => [n, new Uint8Array(size)])), {
        files: 5,
        unpacked: 50,
        parts,
      });
    expect(
      read([
        ["code/a", 100],
        ["samples/a", 200],
        ["b", 50],
      ]).size,
    ).toBe(3);
    expect(() =>
      read([
        ["code/a", 60],
        ["code/b", 60],
      ]),
    ).toThrow("zip.codeTooLarge");
    expect(() => read([["samples/a", 201]])).toThrow("samples");
    expect(() => read([["b", 51]])).toThrow("zip.tooLarge");
  });

  it("counts every file of a part, whatever flags its pattern has", () => {
    const z = writeZip(
      ["a", "b", "c", "d"].map((n) => [`samples/${n}`, new Uint8Array(10)] as [string, Uint8Array]),
    );
    for (const path of [/^samples\//g, /^samples\//y])
      expect(() =>
        readZip(z, { files: 5, unpacked: 1000, parts: [{ path, max: 30, key: "samples" }] }),
      ).toThrow("samples");
  });

  it("a shared budget counts every part", () => {
    const z = writeZip([["code/a", new Uint8Array(100)]]);
    expect(() => readZip(z, { ...PACKAGE_ZIP_LIMITS, budget: { rest: 99 } })).toThrow("zip.budget");
  });

  it("notices a damaged archive", () => {
    const z = writeZip([["a.txt", bytes("hello hello hello")]]);
    z[40] = z[40]! ^ 0xff;
    expect(() => readZip(z)).toThrow(ZipError);
  });
});
