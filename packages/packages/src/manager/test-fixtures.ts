/** Made-up packages, catalogue and app for the tests of the package manager. */
import { createHash } from "node:crypto";
import { Catalogues } from "../catalogues.js";
import { memoryBlobs, memoryLogger, memoryStore } from "../memory.js";
import type { AppInfo, ContentKind } from "../ports.js";
import { buildModule, I, memoryImport, op } from "../runner/wasm-builder.js";
import { bytes, fakeWeb, signatureFile, testKey } from "../test-support.js";
import { packageTexts } from "../texts.js";
import { writeZip } from "../zip.js";
import { PackageManager, type ManagerOptions } from "./manager.js";

export const OFFICIAL = "https://catalogue.example.org/catalogue.json";
export const admin = { id: "admin-1", name: "admin@example.org" };
export const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
export const APP: AppInfo = {
  name: "Demo",
  version: "0.3.0",
  catalogueUrl: OFFICIAL,
  publisher: "app.example",
  catalogueKeys: [],
};
export const enc = (s: string) => new Uint8Array(Buffer.from(s));

export interface Made {
  id: string;
  version: string;
  deps?: Record<string, string>;
  plants?: string[];
  app?: string;
  code?: string;
  /** Further manifest lines, e.g. top-level `settings` of a package without code. */
  extra?: string;
  publisher?: string;
  /** Further files, e.g. large ones for the size limits. */
  files?: Array<[string, Uint8Array]>;
}

/** A made-up package archive. */
export function archive(p: Made): Uint8Array {
  const files: Array<[string, Uint8Array]> = [];
  const manifest = [
    "schema: 1",
    `id: ${p.id}`,
    `name: ${p.id[0]!.toUpperCase()}${p.id.slice(1)}`,
    "description: Made-up package for the demo house.",
    `de: { name: ${p.id}, description: Ausgedachtes Paket für das Demohaus. }`,
    `version: ${p.version}`,
    "author: { name: Demo Author, github: demo }",
    "licence: MIT",
    `app: "${p.app ?? ">=0.1.0"}"`,
    `dependencies: ${JSON.stringify(p.deps ?? {})}`,
    ...(p.publisher ? [`publisher: ${p.publisher}`] : []),
    "contents:",
    ...(p.plants ? ["  plants: contents/plants.yaml"] : []),
    "  tips: contents/tips.yaml",
    ...(p.code ? [p.code] : []),
    ...(p.extra ? [p.extra] : []),
  ];
  if (!p.plants) manifest.splice(manifest.indexOf("contents:") + 1, 0);
  files.push(["manifest.yaml", enc(manifest.join("\n") + "\n")]);
  files.push(["README.md", enc(`# ${p.id}\n`)]);
  files.push([
    "contents/tips.yaml",
    enc(
      `- key: water\n  text: { en: Water in the morning., de: Morgens gießen. }\n  manual: /help/\n`,
    ),
  ]);
  if (p.plants)
    files.push([
      "contents/plants.yaml",
      enc(p.plants.map((k) => `- key: ${k}\n  name: ${k}\n`).join("")),
    ]);
  if (p.code)
    files.push([
      "code/package.wasm",
      buildModule({
        imports: [memoryImport()],
        funcs: [
          { type: I(1), body: op.i32(1024), export: "buffer" },
          { type: I(2), body: op.i32(0), export: "event" },
        ],
      }),
    ]);
  return writeZip([...files, ...(p.files ?? [])]);
}

export function setup(
  o: {
    appVersion?: string;
    failKind?: string;
    secrets?: { seal(plain: string): string; unseal(sealed: string): string };
    runner?: ManagerOptions["runner"];
    probe?: ManagerOptions["probe"];
    networks?: ManagerOptions["networks"];
    /** The manager uses its own texts, in the language of each request (`speaking`). */
    ownTexts?: true;
  } = {},
) {
  const key = testKey();
  const web = fakeWeb();
  const store = memoryStore();
  const blobs = memoryBlobs();
  const logger = memoryLogger();
  const app: AppInfo = {
    ...APP,
    version: o.appVersion ?? "0.3.0",
    catalogueKeys: [{ role: "signing", pem: key.pem, test: true }],
  };
  const texts = packageTexts("en");
  const catalogues = new Catalogues({
    store,
    logger,
    app,
    fetch: web.fetch,
    texts,
    now: () => Date.parse("2026-12-12T10:00:00Z"),
  });
  const applied: string[] = [];
  const plants: ContentKind = {
    kind: "plants",
    label: "Plants",
    check: (c) => (Array.isArray(c) ? [] : ["a list of plants is expected"]),
    async apply(pkg, content, before, opts) {
      const names = (x: unknown) =>
        Array.isArray(x) ? x.map((p) => (p as { key: string }).key).join(",") : "-";
      applied.push(`${pkg.id}:${names(before)}>${names(content)}${opts.keepData ? "" : " drop"}`);
      if (o.failKind && pkg.id === o.failKind && content)
        throw new Error("the made-up database is full");
    },
    kept: (before) => [`${(before as unknown[]).length} plants planted`],
  };
  const manager = new PackageManager({
    store,
    blobs,
    logger,
    app,
    catalogues,
    ...(o.ownTexts ? {} : { texts }),
    contents: { kinds: () => [plants] },
    runnerApp: { events: {}, rights: { "devices.read": "Read devices" } },
    fetch: web.fetch,
    now: () => Date.parse("2026-12-12T10:00:00Z"),
    ...(o.secrets ? { secrets: o.secrets } : {}),
    ...(o.runner ? { runner: o.runner } : {}),
    ...(o.probe ? { probe: o.probe } : {}),
    ...(o.networks ? { networks: o.networks } : {}),
  });
  const packages: Made[] = [];
  const publish = (list: Made[]) => {
    packages.push(...list);
    const byId = new Map<string, Made[]>();
    for (const p of packages) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    const catalogue = {
      format: 1,
      created: new Date(Date.parse("2026-12-01T00:00:00Z") + packages.length * 1000).toISOString(),
      source: "https://example.org/registry",
      packages: [...byId].map(([id, vs]) => ({
        id,
        name: id[0]!.toUpperCase() + id.slice(1),
        description: "Made-up package for the demo house.",
        author: { name: "Demo Author", github: "demo" },
        licence: "MIT",
        current: vs[vs.length - 1]!.version,
        versions: vs.map((p) => {
          const a = archive(p);
          web.files[`https://catalogue.example.org/archives/${id}-${p.version}.zip`] = a;
          return {
            version: p.version,
            app: p.app ?? ">=0.1.0",
            dependencies: p.deps ?? {},
            contents: {},
            samples: 0,
            code: !!p.code,
            archive: `archives/${id}-${p.version}.zip`,
            sha256: sha(a),
            size: a.length,
            published: "2026-12-01T00:00:00Z",
            source: "",
            readme: "",
            changelog: "",
          };
        }),
      })),
    };
    republish(catalogue);
  };
  const republish = (catalogue: unknown) => {
    const data = bytes(catalogue);
    web.files[OFFICIAL] = data;
    web.files["https://catalogue.example.org/catalogue.sig"] = signatureFile(data, key);
  };
  return { manager, store, blobs, logger, web, applied, publish, republish, catalogues };
}
