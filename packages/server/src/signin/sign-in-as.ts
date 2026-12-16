// After Ablago (motom001/dms): server/src/konten/sitzungen.ts (`vertrete`, `vertretungBeenden`) and
// konto-repo-schnittstelle.ts (`legeVertretungAn`, `ungeseheneVertretungen`).
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { AdminAreas } from "../accounts/admin-areas.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newId, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";
import {
  type RequestContext,
  SIGN_IN_AS_KIND,
  SIGN_IN_AS_PREFIX,
  type SignInAsRecord,
  type Sessions,
  shortenAddress,
} from "./sessions.js";

/** How long an admin may stay signed in as another person (#347); then the session ends by itself. */
export const SIGN_IN_AS_MS = 60 * 60 * 1000;
const NOTICES = (id: string) => `sign-in-as.notices.${id}`;
const NOTICES_MAX = 10;

/** "‹admin› was signed in as you on ‹date›", until the person has seen it. */
export interface SignInAsNotice {
  /** When the admin signed in as the person. */
  at: number;
  /** The admin's name at that time. */
  by: string;
  seen: boolean;
}

export interface SignInAsOptions {
  store: Store;
  log: AuditLog;
  clock: Clock;
  sessions: Sessions;
  /** Admin rights per area (#174): only full administration may sign in as another person. */
  adminAreas?: AdminAreas;
  /** How long it may last; default one hour (`SIGN_IN_AS_MS`). */
  maxMs?: number;
}

/**
 * Sign in as another person (#347, glossary: reproduce a problem): an admin with full administration sees and fixes
 * what one person sees, without ever asking for their password.
 *
 * - Only from an admin's own session with a fresh sign-in, never for another admin, a locked account or oneself.
 *   AI connections and API keys can never start it (`isAdmin` is true only for sessions).
 * - A new session of the person starts beside the admin's own, which stays as it is; "Back to my own account"
 *   ends the new one and brings the admin's back (`back`). It lasts at most an hour, and ends as soon as the admin
 *   loses full administration, is locked or deleted, or the admin's own session ends.
 * - In it nothing sensitive works (`refuseSignedInAs`), it has no admin rights, and every log entry names the
 *   admin too (`details.signedInBy`). The person sees a notice at the next sign-in until they have seen it.
 */
export class SignInAs {
  private readonly maxMs: number;

  constructor(private readonly options: SignInAsOptions) {
    this.maxMs = options.maxMs ?? SIGN_IN_AS_MS;
  }

  /**
   * Starts a session of `accountId` for the admin behind `actor` (a session). Returns the cookie value of the new
   * session; the admin's own cookie value is kept by the caller (`pageRoutes` keeps it in a second cookie).
   */
  async start(
    actor: Actor,
    accountId: string,
    context: RequestContext,
    back = "/",
  ): Promise<{ token: string; session: Session; account: Account }> {
    const { store, clock, adminAreas } = this.options;
    if (!isAdmin(actor) || actor.account === null || actor.via !== "session" || !actor.viaId)
      throw new Forbidden();
    if (adminAreas) await adminAreas.requireFull(actor);
    requireFresh(actor);
    const admin = actor.account;
    if (admin.id === accountId) throw new Refused("self");
    const account = await store.accounts.get(accountId);
    if (!account) throw new Refused("not-found");
    if (account.role === "admin") throw new Forbidden("sign-in-as-admin");
    if (account.locked) throw new Refused("invalid", "locked");
    const own = await store.sessions.get(actor.viaId);
    if (!own || own.accountId !== admin.id) throw new Forbidden();

    const now = clock();
    const token = newToken(SIGN_IN_AS_PREFIX);
    const session: Session = {
      id: newId(),
      tokenHash: hashToken(token),
      accountId: account.id,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: Math.min(now + this.maxMs, own.expiresAt),
      userAgent: context.userAgent.slice(0, 200),
      address: shortenAddress(context.address),
      freshUntil: null,
    };
    const record: SignInAsRecord = {
      adminId: admin.id,
      adminName: admin.name,
      adminSessionId: own.id,
      accountId: account.id,
      startedAt: now,
      back,
    };
    // The record first: a session with the prefix and without its record is refused (fails closed).
    await store.short.set(SIGN_IN_AS_KIND, session.id, record, session.expiresAt);
    await store.sessions.create(session);
    await this.addNotice(account.id, admin.name, now);
    await this.options.log.record({
      actor: admin.id,
      via: "session",
      viaId: own.id,
      action: "signin.as",
      target: account.id,
      result: "ok",
      details: { session: session.id, until: session.expiresAt },
    });
    return { token, session, account };
  }

  /** The record of a running session that signs in as another person, or null for an ordinary session. */
  async of(session: Session): Promise<SignInAsRecord | null> {
    const entry = await this.options.store.short.get(SIGN_IN_AS_KIND, session.id);
    return (entry?.value as SignInAsRecord | undefined) ?? null;
  }

  /**
   * "Back to my own account": ends the session that signs in as another person. Returns the admin's own session
   * when it still runs, so that the caller restores its cookie, and where to go.
   */
  async back(session: Session): Promise<{ adminSession: Session | null; back: string } | null> {
    const { store } = this.options;
    const record = await this.of(session);
    if (!record) return null;
    await store.sessions.delete(session.id);
    await store.short.delete(SIGN_IN_AS_KIND, session.id);
    const own = await store.sessions.get(record.adminSessionId);
    const admin = await store.accounts.get(record.adminId);
    const adminSession = own && admin && !admin.locked && own.accountId === admin.id ? own : null;
    await this.options.log.record({
      actor: record.adminId,
      via: "session",
      viaId: record.adminSessionId,
      action: "signin.as.end",
      target: record.accountId,
      result: "ok",
      details: {
        session: session.id,
        minutes: Math.round((this.options.clock() - record.startedAt) / 60_000),
      },
    });
    return { adminSession, back: record.back };
  }

  /** The person's notices, newest last. */
  async notices(accountId: string): Promise<SignInAsNotice[]> {
    return (await this.options.store.settings.get<SignInAsNotice[]>(NOTICES(accountId))) ?? [];
  }

  /** Notices the person has not confirmed yet: shown after their next sign-in. */
  async unseen(accountId: string): Promise<SignInAsNotice[]> {
    return (await this.notices(accountId)).filter((n) => !n.seen);
  }

  /** The person confirms the notices; never from a session in which an admin is signed in as them. */
  async markSeen(actor: Actor, accountId: string): Promise<void> {
    if (actor.account === null || actor.signedInBy || actor.account.id !== accountId) return;
    const list = await this.notices(accountId);
    if (!list.some((n) => !n.seen)) return;
    await this.options.store.settings.set(
      NOTICES(accountId),
      list.map((n) => ({ ...n, seen: true })),
    );
  }

  private async addNotice(accountId: string, by: string, at: number): Promise<void> {
    const list = await this.notices(accountId);
    list.push({ at, by, seen: false });
    await this.options.store.settings.set(NOTICES(accountId), list.slice(-NOTICES_MAX));
  }
}
