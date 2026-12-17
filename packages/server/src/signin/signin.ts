import { type Actor, endFreshness, refuseSignedInAs } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { Account, Store, Via } from "../store/types.js";
import { normalizeEmail } from "../store/types.js";
import { hashPassword, verifyPassword } from "./password-hash.js";
import { type PasswordProblem, passwordProblem } from "./password-policy.js";
import { type RequestContext, shortenAddress } from "./sessions.js";

/** A new password does not meet the policy; `problem` says why, for a fixed sentence on the page. */
export class WeakPassword extends Refused {
  constructor(public readonly problem: PasswordProblem) {
    super("invalid", `password ${problem}`);
    this.name = "WeakPassword";
  }
}

/**
 * The outcome of the password step. `ok` means the password fits and the account may sign in; the caller
 * then asks for the second factor if one is set up (#16) and starts the session. Every refusal looks the
 * same to the person, whatever the reason; the reason is only in the log.
 */
export type PasswordResult = { ok: true; account: Account } | { ok: false };

/**
 * Sign-in with e-mail and password (#15). Unknown addresses, locked accounts, accounts without a password and
 * wrong passwords all take one hash run and give the same answer.
 */
export class PasswordSignIn {
  private readonly newPassword: Array<(accountId: string, password: string) => Promise<void>> = [];

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
  ) {}

  async check(email: string, password: string, context: RequestContext): Promise<PasswordResult> {
    const account = await this.store.accounts.findByEmail(email);
    const stored = account ? await this.store.passwords.get(account.id) : null;
    const { ok, stale } = await verifyPassword(password.slice(0, 1024), stored?.hash ?? null);
    const reason = !account
      ? "unknown"
      : !stored
        ? "no-password"
        : !ok
          ? "wrong"
          : account.locked
            ? "locked"
            : null;
    await this.log.record({
      actor: account?.id ?? null,
      via: "session",
      viaId: null,
      action: "signin.password",
      target: account?.id ?? null,
      result: reason ? "refused" : "ok",
      details: {
        address: shortenAddress(context.address),
        ...(reason ? { reason } : {}),
        ...(account ? {} : { email: normalizeEmail(email).slice(0, 254) }),
      },
    });
    if (reason || !account) return { ok: false };
    if (stale)
      await this.store.passwords.set(account.id, await hashPassword(password), this.clock());
    return { ok: true, account };
  }

  /**
   * Registers a listener for every new password set through `setPassword`, for example
   * `PasswordOff.afterNewPassword`, which drops a hint that gives the new password away (#348).
   */
  onNewPassword(listener: (accountId: string, password: string) => Promise<void>): void {
    this.newPassword.push(listener);
  }

  /** Is `password` the account's current password? Logs nothing and counts nothing: for a check inside a signed-in action. */
  async isCurrent(accountId: string, password: string): Promise<boolean> {
    const stored = await this.store.passwords.get(accountId);
    return stored !== null && (await verifyPassword(password.slice(0, 1024), stored.hash)).ok;
  }

  /** Does the account have a password at all (or only sign-in through a provider, later)? */
  async hasPassword(accountId: string): Promise<boolean> {
    return (await this.store.passwords.get(accountId)) !== null;
  }

  /**
   * Sets a password. A person changes their own with the current one; the app itself (`system`), the
   * emergency access (`rescue`) and one-time links (#41, as `system`) set it without. Admins never set
   * someone else's password: they send a password link, so that nobody knows another person's password.
   */
  async setPassword(
    actor: Actor,
    accountId: string,
    password: string,
    current?: string,
  ): Promise<void> {
    // The password belongs to the person, never to an admin signed in as them (#347).
    refuseSignedInAs(actor);
    const account = await this.store.accounts.get(accountId);
    if (!account) throw new Refused("not-found");
    const self = actor.account?.id === accountId;
    if (actor.account !== null) {
      if (!self || actor.via !== "session") throw new Forbidden();
      const stored = await this.store.passwords.get(accountId);
      if (stored && !(await verifyPassword(current ?? "", stored.hash)).ok)
        throw new Refused("forbidden", "current");
    }
    const problem = passwordProblem(password, account.email);
    if (problem) throw new WeakPassword(problem);
    await this.store.passwords.set(accountId, await hashPassword(password), this.clock());
    await endFreshness(this.store, accountId, self ? actor.viaId : null);
    for (const listener of this.newPassword) await listener(accountId, password);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "password.set",
      target: accountId,
      result: "ok",
      details: {},
    });
  }

  /** A person changes their own e-mail address, with their password (from Ablago). */
  async changeOwnEmail(actor: Actor, email: string, password: string): Promise<Account> {
    if (actor.account === null || actor.via !== "session") throw new Forbidden();
    refuseSignedInAs(actor);
    const stored = await this.store.passwords.get(actor.account.id);
    if (!stored || !(await verifyPassword(password, stored.hash)).ok)
      throw new Refused("forbidden", "current");
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 254)
      throw new Refused("invalid", "email");
    if (await this.store.accounts.findByEmail(trimmed)) throw new Refused("conflict", "email");
    const updated = await this.store.accounts.update(
      actor.account.id,
      { email: trimmed },
      this.clock(),
    );
    if (!updated) throw new Refused("not-found");
    await this.log.record({
      actor: actor.account.id,
      via: actor.via as Via,
      viaId: actor.viaId,
      action: "account.email",
      target: actor.account.id,
      result: "ok",
      details: {},
    });
    return updated;
  }
}
