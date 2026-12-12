import { createHash } from "node:crypto";
import { sameSecret } from "../secrets.js";

/** A code challenge as S256 makes it: 43 characters of base64url. */
export const CHALLENGE = /^[A-Za-z0-9_-]{43}$/u;

/** PKCE S256 (RFC 7636): the hash of the verifier must be the challenge. */
export function pkceMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/u.test(verifier)) return false;
  return sameSecret(createHash("sha256").update(verifier).digest("base64url"), challenge);
}
