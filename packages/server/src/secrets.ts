import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

/** A new stable id for an account, a session or a client: a random UUID. */
export function newId(): string {
  return randomUUID();
}

/**
 * A new secret token: a readable prefix and 256 random bits in base64url, for example `bas_at_…`.
 * Only its hash is stored (`hashToken`); the token itself is shown once.
 */
export function newToken(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

/** The SHA-256 hash under which a token is stored and looked up (hex). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Compares two strings in constant time for equal lengths. */
export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}
