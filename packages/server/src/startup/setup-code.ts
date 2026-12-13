import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The setup code of the first start (from Ablago, motom001/dms, server/src/einrichtung/einrichtungscode.ts). As long
 * as an app has no admin, its setup page asks for this code, so that nobody else in the network takes over the
 * setup. The code stands in the log of the container and in a file in the data folder, so the admin opens the
 * app's usual address (behind the reverse proxy, too) and types it in: no link to copy and adjust.
 *
 * The code stays the same over restarts until the setup is done (`remove`). Ten wrong codes lock it for ten minutes.
 */
export const SETUP_CODE_FILE = "SETUP_CODE";

/** Without characters that are easy to mix up (0/O, 1/I/L). */
const CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MAX_WRONG = 10;
const LOCK_MS = 10 * 60_000;

/** A new code like `K7QM-3XRA-PZ9F`. */
export function newSetupCode(): string {
  const four = () => Array.from({ length: 4 }, () => CHARS[randomInt(CHARS.length)]).join("");
  return `${four()}-${four()}-${four()}`;
}

const normal = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/gu, "");
const digest = (s: string) => createHash("sha256").update(normal(s)).digest();

/** What a check of a typed code found. */
export type SetupCodeCheck = "ok" | "wrong" | "missing" | "locked" | "done";

export interface SetupCodeOptions {
  /** The data folder; the code goes into `<folder>/SETUP_CODE` (mode 0600). */
  folder: string;
  /** Another file name. */
  file?: string;
  now?: () => number;
}

export class SetupCode {
  private code: string | null = null;
  private wrong = 0;
  private lockedUntil = 0;
  private readonly now: () => number;
  readonly file: string;

  constructor(options: SetupCodeOptions) {
    this.file = join(options.folder, options.file ?? SETUP_CODE_FILE);
    this.now = options.now ?? Date.now;
  }

  /** Is a code waiting to be used? */
  get active(): boolean {
    return this.code !== null;
  }

  /** Takes the code from the file (the same over restarts) or makes a new one and writes it there. */
  async provide(): Promise<string> {
    if (this.code) return this.code;
    let old: string | null = null;
    try {
      old = (await readFile(this.file, "utf8")).trim();
    } catch {
      // no code yet
    }
    this.code = old && normal(old).length === 12 ? old : newSetupCode();
    if (this.code !== old) await writeFile(this.file, `${this.code}\n`, { mode: 0o600 });
    return this.code;
  }

  /** Checks a typed code; spaces, dashes and lower case do not matter. Counts wrong codes. */
  check(input: unknown): SetupCodeCheck {
    if (!this.code) return "done";
    if (this.lockedUntil > this.now()) return "locked";
    if (typeof input !== "string" || !input.trim()) return "missing";
    const ok = normal(input).length === 12 && timingSafeEqual(digest(input), digest(this.code));
    if (ok) {
      this.wrong = 0;
      return "ok";
    }
    if (++this.wrong >= MAX_WRONG) {
      this.lockedUntil = this.now() + LOCK_MS;
      this.wrong = 0;
    }
    return "wrong";
  }

  /** After the setup: the code is worthless and its file goes. */
  async remove(): Promise<void> {
    this.code = null;
    await rm(this.file, { force: true });
  }

  /** Lines for the log of the container, set apart so that the code is easy to find. */
  logLines(app: string): string[] {
    const line = "=".repeat(64);
    return [
      line,
      `  Setup code for ${app}:  ${this.code ?? "(none)"}`,
      `  Open ${app} in the browser and type the code there.`,
      `  (Also in the file ${this.file})`,
      line,
    ];
  }
}
