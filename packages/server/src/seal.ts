import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { closeSync, fchmodSync, openSync, readFileSync, writeFileSync } from "node:fs";

/**
 * The server key: 32 random bytes that encrypt secrets the server must read back (TOTP secrets, later client
 * secrets of a sign-in provider). Backups that hold the database must hold the key too, or those secrets are
 * lost; whoever has both has everything, as with Ablago's key file.
 */
export type ServerKey = Buffer;

/** Reads the key file, or creates it (mode 0600) on first start. The file holds the key in base64. */
export function loadServerKey(path: string): ServerKey {
  // Read first and create only when it is missing, with "wx" so a key written in between is never overwritten:
  // no gap between a check and the use of the file (CodeQL js/file-system-race).
  let text: string | null = null;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (text !== null) {
    const key = Buffer.from(text.trim(), "base64");
    if (key.length !== 32) throw new Error(`The server key in ${path} is not 32 bytes`);
    return key;
  }
  const key = randomBytes(32);
  const fd = openSync(path, "wx", 0o600);
  try {
    fchmodSync(fd, 0o600);
    writeFileSync(fd, `${key.toString("base64")}\n`);
  } finally {
    closeSync(fd);
  }
  return key;
}

/** AES-256-GCM with a random IV; `purpose` is bound as additional data so a value cannot be moved elsewhere. */
export function seal(key: ServerKey, purpose: string, plain: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(purpose, "utf8"));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}

/** Opens a sealed value; throws when the key, the purpose or the value does not fit. */
export function unseal(key: ServerKey, purpose: string, sealed: string): Buffer {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || body === undefined) throw new Error("Not a sealed value");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(purpose, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]);
}
