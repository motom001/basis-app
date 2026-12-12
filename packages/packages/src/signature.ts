/**
 * Signed catalogues: Ed25519 over the exact bytes of the catalogue, checked with `crypto.verify` of Node, no other
 * dependency. From Ablago (motom001/dms), paths server/src/pakete/katalogsignatur.ts and projektschluessel.ts.
 *
 * Files next to `catalogue.json` (Ablago: `katalog.json`, `katalog.sig`, `katalog.schluessel`,
 * `katalog.schluessel.sig`):
 *
 *     catalogue.sig       {"format":1,"algorithm":"ed25519","key":"<key id>","signature":"<base64>","created":"<ISO>"}
 *     catalogue.key       public key (PEM) - only for own catalogues, never for the official one
 *     catalogue.key.sig   like catalogue.sig, over the bytes of catalogue.key, signed with the PREVIOUS key:
 *                         an ordered key change
 *
 * Key id and fingerprint: SHA-256 over the 32 bytes of the public key, hex; the id is the first 16 characters, the
 * fingerprint all 64 in groups of four. The registry tools compute the same.
 */
import { createHash, createPublicKey, verify, type KeyObject } from "node:crypto";
import type { ProjectKey } from "./ports.js";

/** A signature or key file is small; anything larger is refused unread. */
export const SIGNATURE_MAX = 8 * 1024;

export interface SignatureFiles {
  signature: string;
  key: string;
  keyChange: string;
}

/** File names next to a catalogue: English, or Ablago's German ones next to `katalog.json`. */
export function signatureFiles(catalogueUrl: string): SignatureFiles {
  const german = /(^|\/)katalog\.json$/.test(new URL(catalogueUrl).pathname);
  return german
    ? { signature: "katalog.sig", key: "katalog.schluessel", keyChange: "katalog.schluessel.sig" }
    : { signature: "catalogue.sig", key: "catalogue.key", keyChange: "catalogue.key.sig" };
}

/** A file next to a catalogue, e.g. catalogue.sig next to catalogue.json. */
export const besides = (url: string, file: string): string => new URL(file, url).href;

export interface PublicKey {
  key: KeyObject;
  id: string;
  fingerprint: string;
  pem: string;
}

/** Reasons a key or signature is refused. The catalogue service translates them. */
export class SignatureError extends Error {
  constructor(
    readonly key: string,
    readonly values: Record<string, string> = {},
  ) {
    super(key);
  }
}

/** Reads an Ed25519 public key (PEM, SPKI); throws for anything else. */
export function readPublicKey(pem: string): PublicKey {
  let key: KeyObject;
  try {
    key = createPublicKey({ key: pem, format: "pem" });
  } catch {
    throw new SignatureError("signature.notPem");
  }
  if (key.asymmetricKeyType !== "ed25519")
    throw new SignatureError("signature.notEd25519", { type: key.asymmetricKeyType ?? "?" });
  const raw = (key.export({ format: "der", type: "spki" }) as Buffer).subarray(-32);
  const hex = createHash("sha256").update(raw).digest("hex");
  return {
    key,
    id: hex.slice(0, 16),
    fingerprint: hex.match(/.{4}/g)!.join(" "),
    pem: key.export({ format: "pem", type: "spki" }).toString(),
  };
}

/** The app's project keys (signing and reserve). */
export const projectKeys = (list: readonly ProjectKey[]): PublicKey[] =>
  list.map((k) => readPublicKey(k.pem));

/** Are the project keys still test keys? */
export const onlyTestKeys = (list: readonly ProjectKey[]): boolean => list.some((k) => k.test);

export interface Signature {
  keyId: string;
  signature: Buffer;
  created: string;
}

/** Reads a signature file (English or Ablago's German field names); throws with a reason. */
export function readSignature(raw: Uint8Array): Signature {
  if (raw.length > SIGNATURE_MAX) throw new SignatureError("signature.tooLarge");
  let j: unknown;
  try {
    j = JSON.parse(Buffer.from(raw).toString("utf8"));
  } catch {
    throw new SignatureError("signature.notJson");
  }
  if (!j || typeof j !== "object" || Array.isArray(j))
    throw new SignatureError("signature.notJson");
  const o = j as Record<string, unknown>;
  const algorithm = o.algorithm ?? o.verfahren;
  const sig = o.signature ?? o.signatur;
  const keyId = o.key ?? o.schluessel;
  const created = o.created ?? o.erstellt;
  if (o.format !== undefined && o.format !== 1)
    throw new SignatureError("signature.unknownFormat", { format: String(o.format) });
  if (algorithm !== undefined && algorithm !== "ed25519")
    throw new SignatureError("signature.unknownAlgorithm", { algorithm: String(algorithm) });
  if (typeof sig !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(sig))
    throw new SignatureError("signature.notBase64");
  const signature = Buffer.from(sig, "base64");
  if (signature.length !== 64) throw new SignatureError("signature.wrongLength");
  return {
    keyId: typeof keyId === "string" ? keyId : "",
    signature,
    created: typeof created === "string" ? created : "",
  };
}

export type VerifyResult =
  { ok: true; key: PublicKey } | { ok: false; reason: string; values?: Record<string, string> };

/** Checks data against a signature file and a list of allowed keys. */
export function verifySignature(
  data: Uint8Array,
  signatureFile: Uint8Array,
  allowed: readonly PublicKey[],
): VerifyResult {
  let s: Signature;
  try {
    s = readSignature(signatureFile);
  } catch (e) {
    const err = e as SignatureError;
    return { ok: false, reason: err.key, values: err.values };
  }
  // The key id only picks the order; every allowed key is tried.
  const order = [...allowed].sort((a, b) => Number(b.id === s.keyId) - Number(a.id === s.keyId));
  for (const k of order) if (verify(null, data, k.key, s.signature)) return { ok: true, key: k };
  return s.keyId && !allowed.some((k) => k.id === s.keyId)
    ? { ok: false, reason: "signature.unknownKey", values: { key: s.keyId } }
    : { ok: false, reason: "signature.mismatch" };
}

/** Time from `created` (ISO); NaN if none. */
export const timeOf = (iso: unknown): number =>
  typeof iso === "string" && iso ? Date.parse(iso) : Number.NaN;
