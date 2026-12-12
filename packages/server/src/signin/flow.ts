import type { Clock } from "../clock.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";
import type { SignInGuard } from "./guard.js";
import { HashBusy } from "./password-hash.js";
import type { SecondFactor } from "./second-factor.js";
import type { RequestContext, Sessions } from "./sessions.js";
import { shortenAddress } from "./sessions.js";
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
  | { status: "refused" };

/**
 * The whole sign-in: sign-in protection, password, then the second factor if one is set up, then the session.
 * Taken over from Ablago's sign-in route, without the HTTP part. Throws `Blocked` (429) and `HashBusy` (503).
 */
export class SignInFlow {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly password: PasswordSignIn,
    private readonly secondFactor: SecondFactor,
    private readonly sessions: Sessions,
    private readonly guard: SignInGuard,
  ) {}

  async withPassword(
    email: string,
    password: string,
    context: RequestContext,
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
    if (await this.secondFactor.enabled(result.account.id)) {
      const pending = newToken(PENDING_PREFIX);
      await this.store.pending.create({
        tokenHash: hashToken(pending),
        accountId: result.account.id,
        expiresAt: this.clock() + PENDING_MS,
        failures: 0,
      });
      return { status: "second-factor", pending };
    }
    return this.finish(result.account, context);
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
   * `HashBusy` like `withPassword`.
   */
  async confirmFresh(
    session: Session,
    password: string,
    code: string,
    context: RequestContext,
  ): Promise<boolean> {
    const account = await this.store.accounts.get(session.accountId);
    if (!account || account.locked) return false;
    const attempt = await this.guard.attempt(account.email, context.address);
    let ok: boolean;
    try {
      ok = (await this.password.check(account.email, password, context)).ok;
    } catch (error) {
      if (error instanceof HashBusy) await this.guard.undo(account.email, context.address, attempt);
      throw error;
    }
    let how: "totp" | "recovery" | null = null;
    if (ok && (await this.secondFactor.enabled(account.id))) {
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

  /** Does this account need a code for `confirmFresh`? For the confirm page. */
  needsCode(accountId: string): Promise<boolean> {
    return this.secondFactor.enabled(accountId);
  }

  private async finish(account: Account, context: RequestContext): Promise<SignInStep> {
    const { token, session } = await this.sessions.start(account, context);
    return { status: "signed-in", token, session, account };
  }
}
