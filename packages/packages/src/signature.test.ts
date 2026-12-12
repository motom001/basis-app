// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readPublicKey, readSignature, signatureFiles, verifySignature } from "./signature.js";
import { bytes, signatureFile, testKey } from "./test-support.js";

describe("signature", () => {
  const key = testKey();
  const other = testKey();
  const data = bytes({ format: 1, packages: [] });

  it("accepts a valid signature", () => {
    const r = verifySignature(data, signatureFile(data, key), [readPublicKey(key.pem)]);
    expect(r.ok).toBe(true);
  });

  it("refuses tampered data", () => {
    const sig = signatureFile(data, key);
    const tampered = bytes({ format: 1, packages: [{ id: "slipped_in" }] });
    expect(verifySignature(tampered, sig, [readPublicKey(key.pem)])).toEqual({
      ok: false,
      reason: "signature.mismatch",
    });
  });

  it("names an unknown key", () => {
    const r = verifySignature(data, signatureFile(data, other), [readPublicKey(key.pem)]);
    expect(r).toEqual({ ok: false, reason: "signature.unknownKey", values: { key: other.id } });
  });

  it("tries every allowed key, the named one first", () => {
    const r = verifySignature(data, signatureFile(data, other), [
      readPublicKey(key.pem),
      readPublicKey(other.pem),
    ]);
    expect(r.ok && r.key.id).toBe(other.id);
  });

  it("reads Ablago's German signature file", () => {
    const sig = JSON.parse(Buffer.from(signatureFile(data, key)).toString());
    const german = bytes({
      format: 1,
      verfahren: "ed25519",
      schluessel: sig.key,
      signatur: sig.signature,
      erstellt: sig.created,
    });
    expect(verifySignature(data, german, [readPublicKey(key.pem)]).ok).toBe(true);
    expect(readSignature(german).keyId).toBe(key.id);
  });

  it("refuses broken signature files", () => {
    expect(() => readSignature(bytes("no json"))).toThrow("signature.notJson");
    expect(() => readSignature(bytes({ signature: "c2hvcnQ=" }))).toThrow("signature.wrongLength");
    expect(() => readSignature(bytes({ algorithm: "rsa", signature: "x" }))).toThrow(
      "signature.unknownAlgorithm",
    );
    expect(() => readSignature(new Uint8Array(9000))).toThrow("signature.tooLarge");
  });

  it("computes id and fingerprint like the registry tools", () => {
    const k = readPublicKey(key.pem);
    expect(k.id).toMatch(/^[0-9a-f]{16}$/);
    expect(k.fingerprint).toMatch(/^([0-9a-f]{4} ){15}[0-9a-f]{4}$/);
    expect(k.fingerprint.replace(/ /g, "").startsWith(k.id)).toBe(true);
  });

  it("refuses keys that are not Ed25519 public keys", () => {
    expect(() => readPublicKey("nonsense")).toThrow("signature.notPem");
  });

  it("names the files next to English and German catalogues", () => {
    expect(signatureFiles("https://example.org/catalogue.json").signature).toBe("catalogue.sig");
    expect(signatureFiles("https://example.org/katalog.json").key).toBe("katalog.schluessel");
  });
});
