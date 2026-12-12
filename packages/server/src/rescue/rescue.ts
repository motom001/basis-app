import { chmod, readFile, rm, stat, writeFile } from "node:fs/promises";
import { type Accounts, type Actor, isAdmin } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { SecondFactor } from "../signin/second-factor.js";
import { WeakPassword, type PasswordSignIn } from "../signin/signin.js";
import { passwordProblem } from "../signin/password-policy.js";
import { hashToken, newToken } from "../secrets.js";
import type { Account, Store } from "../store/types.js";

/** The word that asks for emergency access, alone on the first line of the `RESCUE` file. */
export const RESCUE_KEYWORD = "EMERGENCY_ACCESS";
/** How long a link and the file with it stay valid. */
export const RESCUE_MINUTES = 15;
/** The first line of a file this class wrote itself. */
export const RESCUE_HEADER = "# basis-app emergency access";

const KIND = "rescue";
const TICK = "rescue.tick";
const HISTORY = "rescue.history";
const HISTORY_MAX = 20;
const PREFIX = "bas_rs_";
const ACTOR: Actor = { account: null, via: "rescue", viaId: null };

/** What a check of the `RESCUE` file did. */
export type RescueCheck = "nothing" | "created" | "refused" | "deleted" | "reported" | "waiting";

/** A one-time link to set the password of an admin account. */
export interface RescueLink {
  account: Account;
  /** True when the emergency access created this admin; false for an existing admin. */
  created: boolean;
  link: string;
  expiresAt: number;
}

/** Told to the app so that it can tell the other admins, for example by e-mail. */
export interface RescueEvent {
  kind: "link" | "used";
  account: Account;
  created: boolean;
  at: number;
}

export interface RescueOptions {
  store: Store;
  log: AuditLog;
  clock: Clock;
  accounts: Accounts;
  passwords: PasswordSignIn;
  secondFactor: SecondFactor;
  /** Full path of the `RESCUE` file, usually in the data folder next to the server key. */
  file: string;
  /** The public address of the app, such as `https://dms.example.org`; links lead to `<url>/rescue/<token>`. */
  publicUrl: string;
  /**
   * Called when a link is made and when it is used, with the admins to tell (the account itself left out).
   * A failure here is logged and does not stop the emergency access.
   */
  notify?: (event: RescueEvent, admins: Account[]) => Promise<void>;
  /** Name of a new emergency admin; default "Emergency admin 2026-12-12 09:30". */
  name?: (
    at: number,
  ) => string; /** Passkeys (#44): the emergency access removes them together with the second factor. */
  passkeys?: { reset(actor: Actor, accountId: string): Promise<number> };
}

interface Pending {
  accountId: string;
  created: boolean;
}

interface HistoryEntry {
  accountId: string;
  name: string;
  created: boolean;
  at: number;
}

/**
 * Local emergency access when no admin can sign in any more (#18, taken over from Ablago's `Notfallzugang`).
 *
 * Whoever can write into the data folder (the host, `docker exec`) puts a file `RESCUE` there with the word
 * `EMERGENCY_ACCESS`, optionally followed by the e-mail address of an existing admin. Within the next check
 * the server writes a one-time link into the same file (mode 0600) and deletes the file after
 * {@link RESCUE_MINUTES} minutes. The link leads to a page that sets a new password:
 *
 * - without an address a new admin "Emergency admin <date>" is created, without a password;
 * - with an address the existing admin gets a new password, all their sessions end and their second factor
 *   is reset.
 *
 * No password is ever written to disk, nothing is reachable over HTTP without the link, every step goes to the
 * log (`via: "rescue"`) and the other admins are told through `notify`. An app without file access (or with a
 * console of its own) can call {@link Rescue.issue} and print the link instead.
 */
export class Rescue {
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastReported = "";

  constructor(private readonly options: RescueOptions) {}

  /** Makes a one-time link: for the active admin with this address, or for a new emergency admin. */
  async issue(email?: string): Promise<RescueLink> {
    const { store, accounts, clock } = this.options;
    const now = clock();
    let account: Account;
    let created = false;
    if (email) {
      const found = await store.accounts.findByEmail(email);
      if (!found || found.role !== "admin" || found.locked) {
        await this.record("rescue.link", null, "refused", { reason: "no-admin" });
        throw new Refused("not-found", "admin");
      }
      account = found;
    } else {
      account = await accounts.create(ACTOR, {
        email: `rescue-${stamp(now)}@rescue.invalid`,
        name: (this.options.name ?? defaultName)(now),
        role: "admin",
      });
      created = true;
    }
    const token = newToken(PREFIX);
    const expiresAt = now + RESCUE_MINUTES * 60_000;
    await store.short.set(
      KIND,
      hashToken(token),
      { accountId: account.id, created } satisfies Pending,
      expiresAt,
    );
    const history = (await store.settings.get<HistoryEntry[]>(HISTORY)) ?? [];
    history.push({ accountId: account.id, name: account.name, created, at: now });
    await store.settings.set(HISTORY, history.slice(-HISTORY_MAX));
    await this.record("rescue.link", account.id, "ok", { created, expiresAt });
    await this.tell({ kind: "link", account, created, at: now });
    const base = this.options.publicUrl.replace(/\/+$/u, "");
    return { account, created, link: `${base}/rescue/${token}`, expiresAt };
  }

  /** The account a link belongs to, while it is valid (for the page); null otherwise. */
  async peek(token: string): Promise<Account | null> {
    if (!token.startsWith(PREFIX)) return null;
    const entry = await this.options.store.short.get(KIND, hashToken(token));
    if (!entry) return null;
    return this.options.store.accounts.get((entry.value as Pending).accountId);
  }

  /**
   * Uses a link once: sets the password, ends all sessions, resets the second factor and tells the admins.
   * A weak password is refused before the link is used up (`WeakPassword`). Returns the account, or null when
   * the link is unknown, expired or already used.
   */
  async use(token: string, password: string): Promise<Account | null> {
    const { store, passwords, secondFactor, clock } = this.options;
    const account = await this.peek(token);
    if (!account) return null;
    const problem = passwordProblem(password, account.email);
    if (problem) throw new WeakPassword(problem);
    const taken = await store.short.take(KIND, hashToken(token));
    if (!taken) return null;
    const { created } = taken.value as Pending;
    await passwords.setPassword(ACTOR, account.id, password);
    const ended = await store.sessions.deleteByAccount(account.id);
    await secondFactor.remove(ACTOR, account.id);
    await this.options.passkeys?.reset(ACTOR, account.id);
    const current = (await store.accounts.get(account.id)) ?? account;
    await this.record("rescue.used", account.id, "ok", { created, sessionsEnded: ended });
    await this.tell({ kind: "used", account: current, created, at: clock() });
    return current;
  }

  /**
   * Emergency admins that still exist, are active and still carry the name they were given: the app shows them
   * to admins as a red notice until someone renames, locks or deletes them.
   */
  async open(viewer: Actor): Promise<Account[]> {
    if (!isAdmin(viewer)) return [];
    const history = (await this.options.store.settings.get<HistoryEntry[]>(HISTORY)) ?? [];
    const result: Account[] = [];
    for (const h of history) {
      if (!h.created || result.some((a) => a.id === h.accountId)) continue;
      const account = await this.options.store.accounts.get(h.accountId);
      if (account && !account.locked && account.role === "admin" && account.name === h.name)
        result.push(account);
    }
    return result;
  }

  /**
   * Looks at the `RESCUE` file once. With the keyword: a link goes into the file (`created`, or `refused` with
   * a reason when the address is no active admin). A file this class wrote: deleted after
   * {@link RESCUE_MINUTES} minutes (`deleted`), else `waiting`. Any other file is logged once (`reported`).
   */
  async check(): Promise<RescueCheck> {
    const { file, clock } = this.options;
    let content: string;
    let info: Awaited<ReturnType<typeof stat>>;
    try {
      info = await stat(file);
      if (!info.isFile() || info.size > 4096) return this.report(info);
      content = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "nothing";
      throw error;
    }
    const lines = content.split(/\r?\n/u);
    if (lines[0]?.trim() === RESCUE_HEADER) {
      if (clock() - info.mtimeMs < RESCUE_MINUTES * 60_000) return "waiting";
      await rm(file, { force: true });
      return "deleted";
    }
    const [word, email, ...rest] = (lines[0] ?? "").trim().split(/\s+/u);
    if (word?.toUpperCase() !== RESCUE_KEYWORD || rest.length > 0) return this.report(info);
    const at = new Date(clock()).toISOString();
    try {
      const made = await this.issue(email);
      await this.write([
        RESCUE_HEADER,
        `Created: ${at}`,
        `Valid until: ${new Date(made.expiresAt).toISOString()}`,
        `Account: ${made.account.name} <${made.account.email}>`,
        "",
        "Open this link once and set a new password:",
        made.link,
        "",
        "This file deletes itself after the time above.",
      ]);
      return "created";
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      await this.write([
        RESCUE_HEADER,
        `Created: ${at}`,
        "",
        `There is no active admin with the address ${email}.`,
        `Write ${RESCUE_KEYWORD} alone to create a new admin instead.`,
      ]);
      return "refused";
    }
  }

  /** Checks the file every `intervalMs` (default 30 s); with several processes on one store only one runs. */
  start(intervalMs = 30_000): void {
    if (this.timer) return;
    const tick = async () => {
      if (!(await this.options.store.short.claim(TICK, "run", Math.max(intervalMs - 1000, 1000))))
        return;
      await this.check();
    };
    this.timer = setInterval(() => {
      tick().catch((error: unknown) =>
        this.record("rescue.check", null, "failed", { error: String(error).slice(0, 300) }),
      );
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private async report(info: { mtimeMs: number; size: number }): Promise<RescueCheck> {
    const key = `${info.mtimeMs}:${info.size}`;
    if (key === this.lastReported) return "waiting";
    this.lastReported = key;
    await this.record("rescue.file", null, "refused", { reason: "no-keyword" });
    return "reported";
  }

  private async write(lines: string[]): Promise<void> {
    await writeFile(this.options.file, `${lines.join("\n")}\n`, { mode: 0o600 });
    await chmod(this.options.file, 0o600);
  }

  private async tell(event: RescueEvent): Promise<void> {
    if (!this.options.notify) return;
    const admins = (await this.options.store.accounts.list()).filter(
      (a) => a.role === "admin" && !a.locked && a.id !== event.account.id,
    );
    try {
      await this.options.notify(event, admins);
    } catch (error) {
      await this.record("rescue.notify", event.account.id, "failed", {
        error: String(error).slice(0, 300),
      });
    }
  }

  private async record(
    action: string,
    target: string | null,
    result: "ok" | "refused" | "failed",
    details: Record<string, unknown>,
  ) {
    await this.options.log.record({
      actor: null,
      via: "rescue",
      viaId: null,
      action,
      target,
      result,
      details,
    });
  }
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** UTC time as `20261212-093000`, unique enough for the address of an emergency admin. */
function stamp(at: number): string {
  const d = new Date(at);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

function defaultName(at: number): string {
  return `Emergency admin ${new Date(at).toISOString().slice(0, 16).replace("T", " ")}`;
}
