// After Ablago (motom001/dms), shared/src/schutzart.ts and server/src/konten/schutzart.ts (#1963, #1964).
import {
  type Actor,
  endFreshness,
  isAdmin,
  refuseSignedInAs,
  requireFresh,
} from "../accounts/accounts.js";
import type { AdminAreas } from "../accounts/admin-areas.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { Account, Store } from "../store/types.js";
import { hashPassword } from "./password-hash.js";
import { passwordProblem } from "./password-policy.js";
import { WeakPassword } from "./signin.js";

/** The longest password hint: a short sentence (Ablago: 120 characters). */
export const PASSWORD_HINT_MAX = 120;

const OFF = "signin.password-off";
const HINT = (accountId: string) => `account.password-hint.${accountId}`;

/** Where the switch stands, for the Workbench's setting. */
export interface PasswordOffStatus {
  /** The password is switched off right now. */
  off: boolean;
  /** Active accounts; switching off needs exactly one. */
  accounts: number;
  /** May this actor switch it off now (the only active account, an admin with full administration)? */
  may: boolean;
  /** When it was switched off; null while on. */
  since: number | null;
}

/** What the switch stores while it is off. */
interface OffEntry {
  since: number;
  by: string | null;
}

/**
 * Does the hint give the password away? Compared without case, spaces and punctuation; a password made only of
 * other characters is compared as it is (Ablago `hinweisVerraetPasswort`).
 */
export function hintRevealsPassword(hint: string, password: string): boolean {
  const lower = (s: string) => s.toLocaleLowerCase();
  const plain = (s: string) => lower(s).replace(/[^\p{L}\p{N}]/gu, "");
  if (!password) return false;
  if (!plain(password)) return lower(hint).includes(lower(password));
  return plain(hint).includes(plain(password));
}

/** One line, spaces collapsed; `Refused("invalid", "hint")` when longer than `PASSWORD_HINT_MAX`. */
export function cleanHint(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Refused("invalid", "hint");
  const hint = value.replace(/\s+/gu, " ").trim();
  if (hint.length > PASSWORD_HINT_MAX) throw new Refused("invalid", "hint");
  return hint;
}

export interface PasswordOffOptions {
  store: Store;
  log: AuditLog;
  clock?: Clock;
  /** With admin rights per area (#174), only full administration may switch it off. */
  adminAreas?: AdminAreas;
}

/**
 * The password switched off on purpose (#348), and each person's password hint. For an installation with one
 * person, at home: while it is off, the sign-in page signs in the one account without a password, and anyone
 * who reaches the app is that person. Sign-in protection, the confirmation before big steps and "web interface
 * from the local network only" (#301) still hold; API keys and AI connections are not touched.
 *
 * - Off only while exactly one active account exists, switched by that account (an admin with full
 *   administration, fresh sign-in). A second account (new or unlocked) is refused while it is off
 *   (`refuseWhileOff`, wired by `Accounts.beforeNewActive`); should one come into being anyway (the emergency
 *   access, a provider), the password counts as on again at once, logged.
 * - Switching it on again asks for a new password; every other session of the account ends.
 * - The stored password stays while it is off; it is replaced when the password is switched on.
 * - A password hint (at most a short sentence) is kept per account, never one that gives the password away. The
 *   sign-in page shows it after a wrong password in the variant `none`.
 *
 * Nothing of it can be changed while an admin is signed in as the person (#347, `SignedInAs`).
 *
 * Every switch is logged (`signin.password-off`, `signin.password-on`).
 */
export class PasswordOff {
  private readonly store: Store;
  private readonly log: AuditLog;
  private readonly clock: Clock;
  private readonly adminAreas: AdminAreas | undefined;

  constructor(options: PasswordOffOptions) {
    this.store = options.store;
    this.log = options.log;
    this.clock = options.clock ?? systemClock;
    this.adminAreas = options.adminAreas;
  }

  /**
   * Is the password off right now? Only while exactly one active account exists; otherwise the switch goes back
   * on here (logged with `reason: "accounts"`).
   */
  async isOff(): Promise<boolean> {
    return (await this.soleAccount()) !== null;
  }

  /** The account the sign-in page signs in while the password is off; null while it is on. */
  async soleAccount(): Promise<Account | null> {
    const entry = await this.store.settings.get<OffEntry>(OFF);
    if (!entry) return null;
    const active = await this.active();
    if (active.length === 1) return active[0]!;
    await this.store.settings.set(OFF, null);
    await this.log.record({
      actor: null,
      via: "system",
      viaId: null,
      action: "signin.password-on",
      target: null,
      result: "ok",
      details: { reason: "accounts", accounts: active.length },
    });
    return null;
  }

  async status(actor: Actor): Promise<PasswordOffStatus> {
    if (!isAdmin(actor)) throw new Forbidden();
    const off = await this.isOff();
    const active = await this.active();
    const since = off ? ((await this.store.settings.get<OffEntry>(OFF))?.since ?? null) : null;
    return {
      off,
      accounts: active.length,
      may:
        actor.account !== null &&
        active.length === 1 &&
        active[0]!.id === actor.account.id &&
        (await this.full(actor)),
      since,
    };
  }

  /**
   * Switches the password off. An admin with full administration through a session, with a fresh sign-in, who is
   * the only active account; `understood` must be true (the person read the warning). Refused with
   * `Refused("conflict", "one-account")` while other active accounts exist.
   */
  async switchOff(actor: Actor, input: { understood?: unknown }): Promise<PasswordOffStatus> {
    if (actor.account === null || !isAdmin(actor) || !(await this.full(actor)))
      throw new Forbidden();
    refuseSignedInAs(actor);
    requireFresh(actor);
    if (input.understood !== true) throw new Refused("invalid", "understood");
    const active = await this.active();
    if (active.length !== 1 || active[0]!.id !== actor.account.id)
      throw new Refused("conflict", "one-account");
    if (!(await this.store.settings.get<OffEntry>(OFF))) {
      const entry: OffEntry = { since: this.clock(), by: actor.account.id };
      await this.store.settings.set(OFF, entry);
      await this.record(actor, "signin.password-off", {});
    }
    return this.status(actor);
  }

  /**
   * Switches the password on again with a new one (and, optionally, a new hint). Any admin through a session
   * may; it needs no fresh sign-in, because it only makes the app safer. Every other session of the account
   * ends, so whoever came in while it was off is out.
   */
  async switchOn(
    actor: Actor,
    input: { password?: unknown; hint?: unknown },
  ): Promise<PasswordOffStatus> {
    if (actor.account === null || !isAdmin(actor)) throw new Forbidden();
    refuseSignedInAs(actor);
    if (!(await this.isOff())) return this.status(actor);
    const me = actor.account;
    const password = typeof input.password === "string" ? input.password : "";
    const problem = passwordProblem(password, me.email);
    if (problem) throw new WeakPassword(problem);
    const hint = cleanHint(input.hint);
    if (hint && hintRevealsPassword(hint, password)) throw new Refused("invalid", "hint-reveals");
    await this.store.passwords.set(me.id, await hashPassword(password), this.clock());
    await this.store.settings.set(HINT(me.id), hint || null);
    await this.store.settings.set(OFF, null);
    await endFreshness(this.store, me.id, actor.viaId);
    const ended = await this.store.sessions.deleteByAccount(me.id, actor.viaId ?? undefined);
    await this.record(actor, "signin.password-on", { ended, hint: hint !== "" });
    return this.status(actor);
  }

  /**
   * For `Accounts.beforeNewActive`: no second active account while the password is off. The emergency access
   * (`via: "rescue"`) is never stopped; its new admin switches the password on again (`soleAccount`).
   */
  async refuseWhileOff(actor?: Actor): Promise<void> {
    if (actor?.via === "rescue") return;
    if (await this.isOff()) throw new Refused("conflict", "password-off");
  }

  /** The account's password hint; empty without one. */
  async hint(accountId: string): Promise<string> {
    const hint = await this.store.settings.get<string>(HINT(accountId));
    return typeof hint === "string" ? hint : "";
  }

  /**
   * Sets or removes one's own hint (empty removes it). Needs the current password, so that the hint can be
   * checked not to give it away: `Refused("forbidden", "current")` when it is wrong, `Refused("invalid",
   * "hint-reveals")` when the hint contains it. While the password is off, it is set without one.
   */
  async setHint(
    actor: Actor,
    input: { hint?: unknown; current?: unknown },
    check: (accountId: string, password: string) => Promise<boolean>,
  ): Promise<string> {
    if (actor.account === null || actor.via !== "session") throw new Forbidden();
    // The hint belongs to the person: never set by an admin signed in as them (#347).
    refuseSignedInAs(actor);
    const me = actor.account;
    const hint = cleanHint(input.hint);
    const current = typeof input.current === "string" ? input.current : "";
    if (!(await this.isOff())) {
      if (!(await check(me.id, current))) throw new Refused("forbidden", "current");
      if (hint && hintRevealsPassword(hint, current)) throw new Refused("invalid", "hint-reveals");
    }
    await this.store.settings.set(HINT(me.id), hint || null);
    await this.record(actor, "password.hint", { set: hint !== "" });
    return hint;
  }

  /** After a new password: a hint that gives it away goes (PasswordSignIn calls it). */
  async afterNewPassword(accountId: string, password: string): Promise<void> {
    const hint = await this.hint(accountId);
    if (hint && hintRevealsPassword(hint, password)) {
      await this.store.settings.set(HINT(accountId), null);
      await this.log.record({
        actor: null,
        via: "system",
        viaId: null,
        action: "password.hint",
        target: accountId,
        result: "ok",
        details: { set: false, reason: "reveals-new-password" },
      });
    }
  }

  private async active(): Promise<Account[]> {
    return (await this.store.accounts.list()).filter((a) => !a.locked);
  }

  private async full(actor: Actor): Promise<boolean> {
    return this.adminAreas ? this.adminAreas.isFull(actor) : true;
  }

  private async record(actor: Actor, action: string, details: Record<string, unknown>) {
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target: actor.account?.id ?? null,
      result: "ok",
      details,
    });
  }
}
