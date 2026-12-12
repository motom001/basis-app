/**
 * Helpers for the tests of this package: keys generated per test run (never real keys), signing like the registry
 * tools, a made-up catalogue and a fake web.
 */
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { FetchError } from "./fetch.js";
import { readPublicKey } from "./signature.js";

export interface TestKey {
  privateKey: KeyObject;
  pem: string;
  id: string;
  fingerprint: string;
}

export function testKey(): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ format: "pem", type: "spki" }).toString();
  const k = readPublicKey(pem);
  return { privateKey, pem, id: k.id, fingerprint: k.fingerprint };
}

/** A signature file as the registry tools write it. */
export function signatureFile(
  data: Uint8Array,
  key: TestKey,
  created = "2026-12-01T00:00:00Z",
): Uint8Array {
  const signature = sign(null, data, key.privateKey).toString("base64");
  return Buffer.from(
    JSON.stringify({ format: 1, algorithm: "ed25519", key: key.id, signature, created }),
  );
}

export const bytes = (v: unknown): Uint8Array =>
  Buffer.from(typeof v === "string" ? v : JSON.stringify(v));

const SHA = "a".repeat(64);

/** A made-up catalogue with two packages of the demo house. */
export function demoCatalogue(created = "2026-12-01T00:00:00Z", publisher = "app.example") {
  return {
    format: 1,
    created,
    source: "https://example.org/registry",
    packages: [
      {
        id: "garden",
        name: "Garden",
        description: "Watering plans for the demo house",
        author: { name: "Demo Author", github: "demo" },
        licence: "Apache-2.0",
        current: "1.1.0",
        publisher,
        categories: ["outdoor"],
        versions: [
          {
            version: "1.0.0",
            app: ">=0.1.0",
            dependencies: {},
            contents: { rooms: [{ key: "shed", name: "Shed" }] },
            samples: 1,
            code: false,
            archive: "archive/garden-1.0.0.zip",
            sha256: SHA,
            size: 1000,
            published: "2026-11-01T00:00:00Z",
            source: "https://example.org/garden",
            readme: "https://example.org/garden/readme",
            changelog: "https://example.org/garden/changelog",
          },
          {
            version: "1.1.0",
            app: ">=0.2.0",
            dependencies: {},
            contents: { rooms: [{ key: "shed", name: "Shed" }] },
            samples: 1,
            code: true,
            archive: "archive/garden-1.1.0.zip",
            sha256: SHA,
            size: 1200,
            published: "2026-12-01T00:00:00Z",
            source: "https://example.org/garden",
            readme: "https://example.org/garden/readme",
            changelog: "https://example.org/garden/changelog",
          },
        ],
      },
      {
        id: "garden.herbs",
        name: "Herbs",
        description: "Herb bed for Garden",
        author: { name: "Demo Author", github: "demo" },
        licence: "Apache-2.0",
        current: "1.0.0",
        publisher,
        categories: ["outdoor", "kitchen"],
        versions: [
          {
            version: "1.0.0",
            app: ">=0.1.0",
            dependencies: { garden: "^1.0.0" },
            contents: {},
            samples: 0,
            code: false,
            archive: "archive/garden.herbs-1.0.0.zip",
            sha256: SHA,
            size: 300,
            published: "2026-12-01T00:00:00Z",
            source: "https://example.org/herbs",
            readme: "https://example.org/herbs/readme",
            changelog: "https://example.org/herbs/changelog",
            extends: { package: "garden", group: "Beds" },
          },
        ],
      },
    ],
  };
}

/** A fake web: address → bytes, or a status for a missing file. Counts the requests. */
export function fakeWeb(files: Record<string, Uint8Array | number> = {}) {
  const asked: string[] = [];
  const fetch = async (url: string, max: number): Promise<Uint8Array> => {
    asked.push(url);
    const f = files[url];
    if (f === undefined) throw new FetchError("fetch.status", { url, status: "404" }, 404);
    if (typeof f === "number") throw new FetchError("fetch.status", { url, status: String(f) }, f);
    if (f.length > max) throw new FetchError("fetch.tooLarge", { url, max: String(max) });
    return f;
  };
  return { files, asked, fetch };
}
