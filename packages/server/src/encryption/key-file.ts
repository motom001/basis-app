// From Ablago (motom001/dms), server/src/geheimnisse/tresor.ts.
import { hkdfSync } from "node:crypto";
import { statSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fingerprint, keyFromText } from "../backup/format.js";

export { fingerprint, keyFromText };

/** The key in its text form, as on the emergency sheet and in the key file: base64url, 43 characters. */
export const keyToText = (key: Buffer): string => key.toString("base64url");

/** A key derived for one purpose from the server key (HKDF-SHA256), for example for a cookie or a token. */
export const deriveKey = (key: Buffer, purpose: string): Buffer =>
  Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), purpose, 32));

/**
 * Reads a key file. It holds 32 bytes in base64url (written here) or base64 (written by `loadServerKey`), so an
 * existing key file of an app carries on. null = no file; throws when the file is there but holds no key.
 */
export async function readKeyFile(path: string): Promise<Buffer | null> {
  let raw: string;
  try {
    raw = (await readFile(path, "utf8")).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  // Node's base64 decoder reads both alphabets.
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error(`The key file ${path} holds no valid key`);
  return key;
}

/** Writes a key file with mode 0600; the folder is created with 0700. `exclusive`: never overwrite one. */
export async function writeKeyFile(path: string, key: Buffer, exclusive: boolean): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${keyToText(key)}\n`, { mode: 0o600, flag: exclusive ? "wx" : "w" });
  await chmod(path, 0o600);
}

/**
 * Is the secrets folder on a volume (device) of its own, apart from the data folder? Compares `stat().dev`.
 * true = own volume, false = same device as the data (a warning: a stolen or copied data volume would hold the
 * key too, and in a container the key could be lost when it is recreated), null = cannot tell (no data folder
 * given, or a folder is missing).
 */
export function ownVolume(secretsFolder: string, dataFolder: string | undefined): boolean | null {
  if (!dataFolder) return null;
  try {
    return statSync(secretsFolder).dev !== statSync(dataFolder).dev;
  } catch {
    return null;
  }
}
