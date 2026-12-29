import { createHash, randomInt } from "node:crypto";
import { matchStep } from "./totp.js";

/**
 * The rules of the second factor without accounts, sessions and log (#569), so that an app can use them on its
 * own tables; `SecondFactor` is built on them.
 */

const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const RECOVERY_COUNT = 10;
const RECOVERY_MIN_LENGTH = 8;

/** Only the letters and digits count, in capitals: people type the codes with or without dashes. */
const cleanRecovery = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Ten one-time codes like `K7PX-3MNA-Q9`, without characters that are easy to mix up. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_COUNT }, () => {
    const s = Array.from(
      { length: 10 },
      () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)],
    ).join("");
    return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 10)}`;
  });
}

/** The hash under which a recovery code is stored (SHA-256, hex). */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(cleanRecovery(code)).digest("hex");
}

/** What is stored for one account. */
export interface SecondFactorRecord {
  /** The secret of the authenticator app; null when it cannot be read (then only recovery codes work). */
  secret: Buffer | null;
  /** The last time step that was used; null = none yet. */
  lastStep: number | null;
  /** Stores the used step, only if `lastStep` is still the stored one. False: another request was faster. */
  useStep(step: number): Promise<boolean>;
  /** Uses a recovery code up by its hash (`hashRecoveryCode`); false when it is unknown or already used. */
  useRecoveryCode(hash: string): Promise<boolean>;
}

/**
 * A code from the app, or a recovery code. Returns how it fitted, or null. Each time step and each recovery code
 * counts once, also when two requests arrive together, as long as the record stores by compare-and-set.
 */
export async function checkSecondFactor(
  record: SecondFactorRecord,
  input: string,
  now: number,
): Promise<"totp" | "recovery" | null> {
  const step = record.secret ? matchStep(record.secret, input, now, record.lastStep) : null;
  if (step !== null) return (await record.useStep(step)) ? "totp" : null;
  const clean = cleanRecovery(input);
  if (clean.length < RECOVERY_MIN_LENGTH) return null;
  return (await record.useRecoveryCode(hashRecoveryCode(clean))) ? "recovery" : null;
}
