import type { Clock } from "../clock.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";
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
 * The whole sign-in: password, then the second factor if one is set up, then the session. Taken over from
 * Ablago's sign-in route, without the HTTP part.
 */
export class SignInFlow {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly password: PasswordSignIn,
    private readonly secondFactor: SecondFactor,
    private readonly sessions: Sessions,
  ) {}

  async withPassword(
    email: string,
    password: string,
    context: RequestContext,
  ): Promise<SignInStep> {
    const result = await this.password.check(email, password, context);
    if (!result.ok) return { status: "refused" };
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
    const how =
      account && !account.locked ? await this.secondFactor.verify(found.accountId, code) : null;
    await this.log.record({
      actor: found.accountId,
      via: "session",
      viaId: null,
      action: "signin.second-factor",
      target: found.accountId,
      result: how ? "ok" : "refused",
      details: { address: shortenAddress(context.address), ...(how ? { how } : {}) },
    });
    if (!how || !account) {
      if ((await this.store.pending.fail(tokenHash)) >= MAX_FAILURES)
        await this.store.pending.delete(tokenHash);
      return { status: "refused" };
    }
    // Used once: a second request with the same pending sign-in finds nothing.
    if (!(await this.store.pending.delete(tokenHash))) return { status: "refused" };
    return this.finish(account, context);
  }

  private async finish(account: Account, context: RequestContext): Promise<SignInStep> {
    const { token, session } = await this.sessions.start(account, context);
    return { status: "signed-in", token, session, account };
  }
}
