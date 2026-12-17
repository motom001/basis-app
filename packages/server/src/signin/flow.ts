import type { Clock } from "../clock.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";
import type { SignInGuard } from "./guard.js";
import { HashBusy } from "./password-hash.js";
import type { SecondFactor } from "./second-factor.js";
import type { RequestContext, Sessions } from "./sessions.js";
import { shortenAddress } from "./sessions.js";
import type { PasswordOff } from "./password-off.js";
import type { PasswordSignIn } from "./signin.js";

export const PENDING_PREFIX = "bas_p_";
/** How long the second step may take after the password. */
const PENDING_MS = 5 * 60 * 1000;
/** Wrong codes before the pending sign-in is dropped and the password must be entered again. */
const MAX_FAILURES = 5;

export type SignInStep =
  | { status: "signed-in"; token: string; session: Session; account: Account }
  /** The password fitted; send `pending` back with the code from the app or a recovery code. */
  | { status: "second-factor"; pending: string }
  /**
   * `reason: "provider-only"`: the password was right, but this account may sign in only through the sign-in
   * provider (#39). Given only after a right password, so it says no more than a sign-in would.
   */
  | { status: "refused"; reason?: "provider-only" };

/** Options of `SignInFlow.withPassword`. */
export interface PasswordStepOptions {
  /**
   * May this account sign in with its password (for example `Oidc.passwordAllowed`, #39)? Asked after a right
   * password; false refuses with `reason: "provider-only"` and starts no session.
   */
  passwordAllowed?(account: Account): Promise<boolean>;
}

/**
 * The whole sign-in: sign-in protection, password, then the second factor if one is set up, then the session.
 * Taken over from Ablago's sign-in route, without the HTTP part. Throws `Blocked` (429) and `HashBusy` (503).
 */
/** What the sign-in form asks for besides the password (#184). */
export type SignInIdentifier = "email" | "username" | "none";

export class SignInFlow {
  /** Passkeys (#44): second step after the password and fresh sign-in. Set by the app; null = none. */
  passkeys: PasskeyStep | null = null;
  /**
   * The password switched off on purpose and the password hint (#348). Set by the app; null = the password always
   * holds and no hint is shown.
   */
  passwordOff: PasswordOff | null = null;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly password: PasswordSignIn,
    private readonly secondFactor: SecondFactor,
    private readonly sessions: Sessions,
    private readonly guard: SignInGuard,
  ) {}

  /**
   * The e-mail address a sign-in form means (#184). `email`: what was typed. `username`: an e-mail address, or a
   * name exactly one active account has (case does not matter). `none` (password only): `account` when given,
   * else the one active account there is. Anything unknown comes back as typed, so the password step refuses it
   * the same way and as slowly as a wrong password.
   */
  async identify(
    input: string,
    mode: SignInIdentifier = "email",
    account?: string,
  ): Promise<string> {
    const typed = input.trim();
    if (mode === "email") return typed;
    if (mode === "username") {
      if (typed.includes("@")) return typed;
      const wanted = typed.toLocaleLowerCase();
      const fits = (await this.store.accounts.list()).filter(
        (a) => !a.locked && a.name.trim().toLocaleLowerCase() === wanted,
      );
      return fits.length === 1 ? fits[0]!.email : typed;
    }
    if (account) return account;
    const active = (await this.store.accounts.list()).filter((a) => !a.locked);
    return active.length === 1 ? active[0]!.email : "";
  }

  async withPassword(
    email: string,
    password: string,
    context: RequestContext,
    options: PasswordStepOptions = {},
  ): Promise<SignInStep> {
    const attempt = await this.guard.attempt(email, context.address);
    let result: Awaited<ReturnType<PasswordSignIn["check"]>>;
    try {
      result = await this.password.check(email, password, context);
    } catch (error) {
      if (error instanceof HashBusy) await this.guard.undo(email, context.address, attempt);
      throw error;
    }
    if (!result.ok) {
      const known = (await this.store.accounts.findByEmail(email)) !== null;
      await this.guard.failure(email, context.address, known, attempt);
      return { status: "refused" };
    }
    await this.guard.success(email, context.address, attempt);
    if (options.passwordAllowed && !(await options.passwordAllowed(result.account))) {
      await this.log.record({
        actor: result.account.id,
        via: "session",
        viaId: null,
        action: "signin.provider-only",
        target: result.account.id,
        result: "refused",
        details: { address: shortenAddress(context.address) },
      });
      return { status: "refused", reason: "provider-only" };
    }
    return this.afterFirstStep(result.account, context);
  }

  /**
   * Sign-in while the password is switched off (#348): the one active account, without a password. Sign-in
   * protection still counts and waits, a second factor or passkey set up still comes next. Refused while the
   * password is on.
   */
  async withoutPassword(context: RequestContext): Promise<SignInStep> {
    const account = this.passwordOff ? await this.passwordOff.soleAccount() : null;
    if (!account) return { status: "refused" };
    const attempt = await this.guard.attempt(account.email, context.address);
    await this.guard.success(account.email, context.address, attempt);
    await this.log.record({
      actor: account.id,
      via: "session",
      viaId: null,
      action: "signin.password",
      target: account.id,
      result: "ok",
      details: { address: shortenAddress(context.address), how: "password-off" },
    });
    return this.afterFirstStep(account, context);
  }

  /**
   * Confirm it is you while the password is switched off (#348): one click marks the session fresh, logged as
   * `signin.fresh` with `how: "password-off"`. False while the password is on or for another account.
   */
  async confirmWithoutPassword(session: Session, context: RequestContext): Promise<boolean> {
    const account = this.passwordOff ? await this.passwordOff.soleAccount() : null;
    if (!account || account.id !== session.accountId) return false;
    await this.log.record({
      actor: account.id,
      via: "session",
      viaId: session.id,
      action: "signin.fresh",
      target: account.id,
      result: "ok",
      details: { address: shortenAddress(context.address), how: "password-off" },
    });
    await this.sessions.markFresh(session);
    return true;
  }

  /** The hint of the account an e-mail address names (#348); empty without one or without `passwordOff`. */
  async passwordHint(email: string): Promise<string> {
    if (!this.passwordOff || !email) return "";
    const account = await this.store.accounts.findByEmail(email);
    return account && !account.locked ? this.passwordOff.hint(account.id) : "";
  }

  /** After the password (or without one): the second factor if one is set up, else the session. */
  private async afterFirstStep(account: Account, context: RequestContext): Promise<SignInStep> {
    if (
      (await this.secondFactor.enabled(account.id)) ||
      (this.passkeys && (await this.passkeys.secondStep(account)))
    ) {
      const pending = newToken(PENDING_PREFIX);
      await this.store.pending.create({
        tokenHash: hashToken(pending),
        accountId: account.id,
        expiresAt: this.clock() + PENDING_MS,
        failures: 0,
      });
      return { status: "second-factor", pending };
    }
    return this.finish(account, context);
  }

  async withSecondFactor(
    pending: string,
    code: string,
    context: RequestContext,
  ): Promise<SignInStep> {
    const tokenHash = hashToken(pending);
    const found = await this.store.pending.find(tokenHash);
    if (!found || found.expiresAt <= this.clock()) {
      if (found) await this.store.pending.delete(tokenHash);
      return { status: "refused" };
    }
    const account = await this.store.accounts.get(found.accountId);
    if (!account) return { status: "refused" };
    // Wrong codes count like wrong passwords (Ablago).
    const attempt = await this.guard.attempt(account.email, context.address);
    const how = account.locked ? null : await this.secondFactor.verify(found.accountId, code);
    if (how) await this.guard.success(account.email, context.address, attempt);
    else await this.guard.failure(account.email, context.address, true, attempt);
    await this.log.record({
      actor: found.accountId,
      via: "session",
      viaId: null,
      action: "signin.second-factor",
      target: found.accountId,
      result: how ? "ok" : "refused",
      details: { address: shortenAddress(context.address), ...(how ? { how } : {}) },
    });
    if (!how) {
      if ((await this.store.pending.fail(tokenHash)) >= MAX_FAILURES)
        await this.store.pending.delete(tokenHash);
      return { status: "refused" };
    }
    // Used once: a second request with the same pending sign-in finds nothing.
    if (!(await this.store.pending.delete(tokenHash))) return { status: "refused" };
    return this.finish(account, context);
  }

  /**
   * A fresh sign-in for a running session (#42): the password again and, if one is set up, a code from the
   * authenticator app or a recovery code. Wrong answers count for sign-in protection like at sign-in. On
   * success the session counts as fresh for the next minutes (`Sessions.freshMs`). Throws `Blocked` and
   * `HashBusy` like `withPassword`. Instead of password and code a passkey answer counts too (#44): it always
   * asks for the device's PIN or biometrics, so it confirms all factors at once.
   */
  async confirmFresh(
    session: Session,
    password: string,
    code: string,
    context: RequestContext,
    passkey?: PasskeyAnswer,
  ): Promise<boolean> {
    const account = await this.store.accounts.get(session.accountId);
    if (!account || account.locked) return false;
    const attempt = await this.guard.attempt(account.email, context.address);
    let ok: boolean;
    let how: "totp" | "recovery" | "passkey" | null = null;
    try {
      ok = passkey
        ? this.passkeys !== null &&
          (await this.passkeys.verify(account.id, "fresh", passkey, session.id))
        : (await this.password.check(account.email, password, context)).ok;
    } catch (error) {
      if (error instanceof HashBusy || passkey)
        await this.guard.undo(account.email, context.address, attempt);
      throw error;
    }
    if (ok && passkey) how = "passkey";
    else if (ok && (await this.secondFactor.enabled(account.id))) {
      how = await this.secondFactor.verify(account.id, code.trim());
      ok = how !== null;
    }
    if (ok) await this.guard.success(account.email, context.address, attempt);
    else await this.guard.failure(account.email, context.address, true, attempt);
    await this.log.record({
      actor: account.id,
      via: "session",
      viaId: session.id,
      action: "signin.fresh",
      target: account.id,
      result: ok ? "ok" : "refused",
      details: { address: shortenAddress(context.address), ...(how ? { how } : {}) },
    });
    if (ok) await this.sessions.markFresh(session);
    return ok;
  }

  /** Does this account have a password at all (not only a provider or passkeys)? For the confirm page. */
  async hasPassword(accountId: string): Promise<boolean> {
    return (await this.store.passwords.get(accountId)) !== null;
  }

  /** Does this account need a code for `confirmFresh`? For the confirm page. */
  needsCode(accountId: string): Promise<boolean> {
    return this.secondFactor.enabled(accountId);
  }

  /**
   * The second step with a passkey (#44) instead of the code: `answer` must fit a challenge issued for this
   * pending sign-in (`Passkeys.beginSecondStep`). Counts like a wrong code when it does not fit.
   */
  async withPasskey(
    pending: string,
    answer: PasskeyAnswer,
    context: RequestContext,
  ): Promise<SignInStep> {
    const tokenHash = hashToken(pending);
    const found = await this.store.pending.find(tokenHash);
    if (!found || found.expiresAt <= this.clock() || !this.passkeys) {
      if (found && found.expiresAt <= this.clock()) await this.store.pending.delete(tokenHash);
      return { status: "refused" };
    }
    const account = await this.store.accounts.get(found.accountId);
    if (!account) return { status: "refused" };
    const attempt = await this.guard.attempt(account.email, context.address);
    let ok = false;
    try {
      ok =
        !account.locked &&
        (await this.passkeys.verify(found.accountId, "second-step", answer, tokenHash));
    } catch (error) {
      await this.guard.undo(account.email, context.address, attempt);
      throw error;
    }
    if (ok) await this.guard.success(account.email, context.address, attempt);
    else await this.guard.failure(account.email, context.address, true, attempt);
    await this.log.record({
      actor: found.accountId,
      via: "session",
      viaId: null,
      action: "signin.second-factor",
      target: found.accountId,
      result: ok ? "ok" : "refused",
      details: { address: shortenAddress(context.address), ...(ok ? { how: "passkey" } : {}) },
    });
    if (!ok) {
      if ((await this.store.pending.fail(tokenHash)) >= MAX_FAILURES)
        await this.store.pending.delete(tokenHash);
      return { status: "refused" };
    }
    if (!(await this.store.pending.delete(tokenHash))) return { status: "refused" };
    return this.finish(account, context);
  }

  private async finish(account: Account, context: RequestContext): Promise<SignInStep> {
    const { token, session } = await this.sessions.start(account, context);
    return { status: "signed-in", token, session, account };
  }
}

/** What a passkey answer carries (#44): the challenge id from `Passkeys` and the device's response. */
export interface PasskeyAnswer {
  challenge: string;
  response: unknown;
}

/** What a passkey challenge was issued for. */
export type PasskeyPurpose = "signin" | "second-step" | "fresh";

/** Passkeys as the sign-in flow sees them (#44); `Passkeys` in `passkeys/passkeys.ts` implements it. */
export interface PasskeyStep {
  /** After the password: is a passkey a second step for this account? */
  secondStep(account: Account): Promise<boolean>;
  /** Does `answer` fit a challenge for this account, purpose and binding? Uses the challenge up; counts nothing. */
  verify(
    accountId: string,
    purpose: PasskeyPurpose,
    answer: PasskeyAnswer,
    bound?: string | null,
  ): Promise<boolean>;
}
