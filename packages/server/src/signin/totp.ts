import { createHmac } from "node:crypto";
import { sameSecret } from "../secrets.js";

/**
 * TOTP (RFC 6238) as authenticator apps use it: HMAC-SHA1, 6 digits, 30-second steps (ADR 0001, decision 4).
 */
export const STEP_SECONDS = 30;
export const DIGITS = 6;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Base32 without padding (RFC 4648), the form apps expect in `otpauth://` links. */
export function base32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(text: string): Buffer {
  const clean = text.replace(/[\s=]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Not base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The time step for a moment in milliseconds. */
export function stepAt(ms: number): number {
  return Math.floor(ms / 1000 / STEP_SECONDS);
}

/** The code for one time step (RFC 4226 dynamic truncation). `digits` and `algorithm` only for the RFC vectors. */
export function totp(secret: Buffer, step: number, digits = DIGITS, algorithm = "sha1"): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac(algorithm, secret).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  const binary = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return binary.toString().padStart(digits, "0");
}

/**
 * The step a code belongs to, within ±1 step of `now` and after `lastUsed` (each step counts only once), or
 * null when it does not fit.
 */
export function matchStep(
  secret: Buffer,
  code: string,
  now: number,
  lastUsed: number | null,
): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const current = stepAt(now);
  for (const step of [current - 1, current, current + 1]) {
    if (lastUsed !== null && step <= lastUsed) continue;
    if (sameSecret(totp(secret, step), clean)) return step;
  }
  return null;
}

/** The `otpauth://` link an authenticator app reads from the QR code. */
export function otpauthUri(secret: Buffer, issuer: string, accountName: string): string {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  // Spaces as %20: some apps show the "+" of a form encoding as it is.
  const by = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${base32(secret)}&issuer=${by}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}
