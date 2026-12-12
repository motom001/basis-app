/**
 * Signing a catalogue and changing its key, as the app checks it (`signature.ts`).
 * From Ablago's registry (motom001/dms-registry), path werkzeuge/signieren.py.
 */
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readPublicKey, readSignature } from "../signature.js";

/** Key id and fingerprint of a public or private key (PEM). */
export function keyInfo(pem: string): { id: string; fingerprint: string; publicPem: string } {
  const pub = pem.includes("PRIVATE KEY")
    ? createPublicKey(createPrivateKey(pem)).export({ format: "pem", type: "spki" }).toString()
    : pem;
  const k = readPublicKey(pub);
  return { id: k.id, fingerprint: k.fingerprint, publicPem: k.pem };
}

/** A signature file over `data`, signed with a private Ed25519 key (PEM). */
export function signatureFor(
  data: Uint8Array,
  privatePem: string,
  created = new Date().toISOString(),
): Uint8Array {
  const key = createPrivateKey(privatePem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("the signing key must be Ed25519");
  const { id } = keyInfo(privatePem);
  const signature = sign(null, data, key).toString("base64");
  const file = Buffer.from(
    `${JSON.stringify({ format: 1, algorithm: "ed25519", key: id, signature, created })}\n`,
  );
  readSignature(file);
  return new Uint8Array(file);
}

/**
 * An ordered key change: the new public key signed with the previous private key. Published as
 * `catalogue.key.sig` next to the new `catalogue.key`.
 */
export const keyChangeFor = (newPublicPem: string, previousPrivatePem: string): Uint8Array =>
  signatureFor(Buffer.from(readPublicKey(newPublicPem).pem), previousPrivatePem);
