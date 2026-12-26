import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ShortState } from "../store/types.js";

/**
 * The setup code of the first start (from Ablago, motom001/dms, server/src/einrichtung/einrichtungscode.ts). As long
 * as an app has no admin, its setup page asks for this code, so that nobody else in the network takes over the
 * setup. The code stands in the log of the container and in a file in the data folder, so the admin opens the
 * app's usual address (behind the reverse proxy, too) and types it in: no link to copy and adjust.
 *
 * The code stays the same over restarts until the setup is done (`remove`). Ten wrong codes lock it for ten minutes.
 *
 * Whoever sets up an app at home can go without searching the log (#522): `mode` says from where the code is asked for,
 * `windowMinutes` opens a short time after every start, `own` is a code chosen beforehand, for someone who starts the
 * container for another person. "Local" is what the server believes about the client's address (`isLocalClient`, never a
 * gateway); the caller finds that out.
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
const MIN_LENGTH = 12;
const MAX_LENGTH = 64;
/** A random code has 12 letters and digits; one chosen by the person up to 64. */
const fits = (s: string) => normal(s).length >= MIN_LENGTH && normal(s).length <= MAX_LENGTH;

/**
 * From where the code is asked for: `always` (default), `outside` only from outside the home network, `never`. With
 * `never` the setup works only from the home network, also in the first minutes.
 */
export type SetupCodeMode = "always" | "outside" | "never";

/** Why a chosen code is refused. */
export type OwnSetupCodeProblem = "too-short" | "too-long" | "too-simple";
const MIN_DIFFERENT = 6;

/**
 * Checks a code chosen by the person: at least 12 letters and digits, 6 of them different, so that "AAAAAAAAAAAA" does
 * not pass. Null when none is given.
 */
export function ownSetupCode(
  value: string | null | undefined,
): { code: string } | { problem: OwnSetupCodeProblem } | null {
  const code = value?.trim();
  if (!code) return null;
  const n = normal(code);
  if (n.length < MIN_LENGTH) return { problem: "too-short" };
  if (n.length > MAX_LENGTH) return { problem: "too-long" };
  if (new Set(n).size < MIN_DIFFERENT) return { problem: "too-simple" };
  return { code };
}

const WINDOW_DEFAULT = 5;
const WINDOW_MAX = 60;
/** Reads the setting for `windowMinutes`: 0 to 60; without a number 5, with `always` (a shared network) 0. */
export function setupCodeWindow(value: string | null | undefined, mode: SetupCodeMode): number {
  const n = Number.parseInt(value?.trim() ?? "", 10);
  if (Number.isFinite(n) && n >= 0) return Math.min(n, WINDOW_MAX);
  return mode === "always" ? 0 : WINDOW_DEFAULT;
}

/**
 * What a check of a typed code found. `not-local`: the mode is `never` and the request comes from outside the home
 * network.
 */
export type SetupCodeCheck = "ok" | "wrong" | "missing" | "locked" | "done" | "not-local";

export interface SetupCodeOptions {
  /** The data folder; the code goes into `<folder>/SETUP_CODE` (mode 0600). */
  folder: string;
  /** Another file name. */
  file?: string;
  /** From where the code is asked for; without it always. */
  mode?: SetupCodeMode;
  /** A code chosen by the person, already checked with `ownSetupCode`; without it a random one. */
  own?: string | null;
  /** Minutes after the start in which no code is needed, not even from outside; without it none. */
  windowMinutes?: number;
  now?: () => number;
}

/**
 * The pass of a browser that began in the first minutes: whoever begins may finish. The window counts for the
 * beginning, so the browser gets a pass and sends it in place of the code. It holds for two hours at most and only as
 * long as there is a code. It is signed with the code itself: every process knows that from the file, nothing has to be
 * stored, and after the setup every pass is worthless.
 */
const PASS_MS = 2 * 60 * 60_000;
const PASS_PREFIX = "pass.";
const isPass = (input: unknown) => typeof input === "string" && input.startsWith(PASS_PREFIX);
const passSign = (code: string, until: number) =>
  createHmac("sha256", normal(code)).update(`basis-app-setup-pass:${until}`).digest();

/** Where the shared state counts wrong codes. */
const WRONG_KIND = "setup-code-wrong";

export class SetupCode {
  private code: string | null = null;
  private wrong = 0;
  private lockedUntil = 0;
  private short: ShortState | null = null;
  private readonly now: () => number;
  private readonly own: string | null;
  private readonly windowMinutes: number;
  private readonly windowUntil: number;
  readonly mode: SetupCodeMode;
  readonly file: string;

  constructor(options: SetupCodeOptions) {
    this.file = join(options.folder, options.file ?? SETUP_CODE_FILE);
    this.now = options.now ?? Date.now;
    this.mode = options.mode ?? "always";
    this.own = options.own ?? null;
    this.windowMinutes = options.windowMinutes ?? 0;
    this.windowUntil = this.now() + this.windowMinutes * 60_000;
  }

  /** Is a code waiting to be used? */
  get active(): boolean {
    return this.code !== null;
  }

  /** In the first minutes after the start, in which no code is needed. */
  get inWindow(): boolean {
    return this.now() < this.windowUntil;
  }

  /** Does someone from here have to type a code? */
  neededFrom(local: boolean): boolean {
    if (this.mode === "never" || this.inWindow) return false;
    return this.mode === "always" || !local;
  }

  /**
   * Takes the code from the file (the same over restarts) or makes a new one and writes it there. With the mode `never`
   * there is none: the answer is empty.
   */
  async provide(): Promise<string> {
    if (this.mode === "never") return "";
    if (this.code) return this.code;
    const old = await this.stored();
    this.code = this.own ?? (old && fits(old) ? old : newSetupCode());
    if (this.code !== old) await writeFile(this.file, `${this.code}\n`, { mode: 0o600 });
    return this.code;
  }

  /** For further processes: takes the code the first one provided, without making or writing one. */
  async adopt(): Promise<void> {
    if (this.mode === "never" || this.code) return;
    const old = await this.stored();
    if (old && fits(old)) this.code = old;
  }

  private async stored(): Promise<string | null> {
    try {
      return (await readFile(this.file, "utf8")).trim();
    } catch {
      return null; // no code yet
    }
  }

  /** From now on wrong codes count for all processes together (`checkShared`), once the database is there. */
  shareCounter(short: ShortState): void {
    this.short = short;
  }

  /**
   * A pass for this browser (see above): only in the first minutes and only when this place needs a code afterwards;
   * otherwise null.
   */
  issuePass(local: boolean): string | null {
    if (!this.code || !this.inWindow) return null;
    if (this.mode !== "always" && local) return null;
    const until = this.now() + PASS_MS;
    return `${PASS_PREFIX}${until}.${passSign(this.code, until).toString("base64url")}`;
  }

  private passHolds(input: unknown): boolean {
    if (!this.code || typeof input !== "string" || !input.startsWith(PASS_PREFIX)) return false;
    const [end, sign] = input.slice(PASS_PREFIX.length).split(".");
    const until = Number(end);
    const now = this.now();
    if (!Number.isSafeInteger(until) || until <= now || until > now + PASS_MS || !sign)
      return false;
    const expected = passSign(this.code, until);
    const got = Buffer.from(sign, "base64url");
    return got.length === expected.length && timingSafeEqual(got, expected);
  }

  private same(input: string): boolean {
    return this.code !== null && fits(input) && timingSafeEqual(digest(input), digest(this.code));
  }

  /** What is clear without comparing a code; null when the code decides. */
  private before(input: unknown, local: boolean): SetupCodeCheck | null {
    if (this.mode === "never") return local ? "ok" : "not-local";
    if (!this.code) return "done";
    if (!this.neededFrom(local) || this.passHolds(input)) return "ok";
    // An old or changed pass is no attempt at the code.
    return isPass(input) ? "missing" : null;
  }

  /**
   * Checks a typed code or a pass; spaces, dashes and lower case do not matter. Counts wrong codes in this process.
   * `local`: the request comes from the home network; without it from outside.
   */
  check(input: unknown, local = false): SetupCodeCheck {
    const before = this.before(input, local);
    if (before) return before;
    if (this.lockedUntil > this.now()) return "locked";
    if (typeof input !== "string" || !input.trim()) return "missing";
    if (this.same(input)) {
      this.wrong = 0;
      return "ok";
    }
    if (++this.wrong >= MAX_WRONG) {
      this.lockedUntil = this.now() + LOCK_MS;
      this.wrong = 0;
    }
    return "wrong";
  }

  /**
   * Like `check`, but wrong codes count for all processes (`shareCounter`). The attempt is counted first and a right
   * code clears the count, so attempts at the same time cannot get past the limit. Ten wrong codes within ten minutes
   * lock until these ten minutes are over. Without shared state like `check`.
   */
  async checkShared(input: unknown, local = false): Promise<SetupCodeCheck> {
    if (!this.short) return this.check(input, local);
    const before = this.before(input, local);
    if (before) return before;
    if (typeof input !== "string" || !input.trim()) return "missing";
    const { count } = await this.short.count(WRONG_KIND, "code", LOCK_MS);
    if (count > MAX_WRONG) {
      await this.short.add(WRONG_KIND, "code", -1);
      return "locked";
    }
    if (!this.same(input)) return "wrong";
    await this.short.delete(WRONG_KIND, "code");
    return "ok";
  }

  /** Would this get through? Counts nothing; for a status that says more to whoever has the code. */
  matches(input: unknown, local = false): boolean {
    const before = this.before(input, local);
    if (before) return before === "ok";
    return typeof input === "string" && this.lockedUntil <= this.now() && this.same(input);
  }

  /** After the setup: the code is worthless and its file goes. */
  async remove(): Promise<void> {
    this.code = null;
    await rm(this.file, { force: true });
  }

  /**
   * Lines for the log of the container, set apart so that the code is easy to find. A code chosen by the person is not
   * in them: whoever set it knows it.
   */
  logLines(app: string): string[] {
    const line = "=".repeat(64);
    if (this.mode === "never")
      return [
        line,
        `  ${app} is not set up yet. No setup code: it can be set up`,
        "  only from the home network. Open it in the browser now.",
        line,
      ];
    return [
      line,
      `  Setup code for ${app}:  ${this.own ? "(the one you chose)" : (this.code ?? "(none)")}`,
      ...(this.mode === "outside"
        ? ["  From the home network no code is needed;", `  from outside ${app} asks for it.`]
        : [`  Open ${app} in the browser and type the code there.`]),
      ...(this.inWindow
        ? [`  In the first ${this.windowMinutes} minutes after the start nobody needs it.`]
        : []),
      `  (Also in the file ${this.file})`,
      line,
    ];
  }
}
