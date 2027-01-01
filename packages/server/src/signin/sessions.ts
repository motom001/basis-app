import { type Actor, type SignedInBy, SignedInAs, isAdmin } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newId, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";
import type { RequirementState } from "./role-requirement.js";

export interface SessionOptions {
  /** A session ends this long after it started, whatever the activity. Default 30 days. */
  maxAgeMs?: number;
  /** A session ends after this long without use. Default 7 days. */
  idleMs?: number;
  /** A sign-in counts as fresh for sensitive actions this long (#42). Default 10 minutes. */
  freshMs?: number;
}

/** Where a request came from, as far as the app can tell. */
export interface RequestContext {
  /** The real client address (behind a trusted proxy: from `X-Forwarded-For`). */
  address: string;
  userAgent: string;
}

/** What a person still has to set up because a requirement covers them. */
export interface SetUp {
  /** `missing`: nothing but setting it up is open; `pending`: the session ran before, a notice is enough. */
  state: RequirementState;
  /** `passkey` also fulfils a required second factor, so it is named first when both are required. */
  needs: "passkey" | "second-factor" | null;
}

/** What `SignInFlow` knows and every session obeys: it enters itself as `Sessions.rules`. */
export interface SessionRules {
  toSetUp(account: Account, sessionStartedAt: number): Promise<SetUp>;
  /** After a first step other than the password (a provider): the token of the pending second step, or null. */
  secondStep(account: Account): Promise<string | null>;
}

export const SESSION_PREFIX = "bas_s_";
/**
 * Sessions of an admin signed in as another person (#347) carry their own prefix, so that such a session whose
 * record is gone fails closed instead of turning into an ordinary session of the person. It differs from
 * `SESSION_PREFIX` before the random part, so no ordinary token can look like one.
 */
export const SIGN_IN_AS_PREFIX = "bas_as_";
/** Short-state kind of the records of such sessions, keyed by the session id. */
export const SIGN_IN_AS_KIND = "sign-in-as";

/** What the server keeps about a session that signs in as another person (#347). */
export interface SignInAsRecord {
  /** The admin. */
  adminId: string;
  adminName: string;
  /** The admin's own session, which stays and comes back with "Back to my own account". */
  adminSessionId: string;
  /** The person. */
  accountId: string;
  startedAt: number;
  /** Where the admin goes back to (a path on this site). */
  back: string;
}
/** A sign-in counts as fresh this long by default (#42). */
export const DEFAULT_FRESH_MS = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
/** `lastUsedAt` is written at most this often, so that every request does not write. */
const TOUCH_EVERY_MS = 60 * 1000;

/**
 * Sessions (#19): started after all sign-in steps, kept as a hash of the cookie value, ended by the person,
 * by an admin, by locking the account or after the idle or maximum time.
 */
export class Sessions {
  private readonly maxAgeMs: number;
  private readonly idleMs: number;
  readonly freshMs: number;
  /** Requirements and second steps; `SignInFlow` sets it. Without a flow there are none. */
  rules: SessionRules | null = null;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    options: SessionOptions = {},
  ) {
    this.maxAgeMs = options.maxAgeMs ?? 30 * DAY;
    this.idleMs = options.idleMs ?? 7 * DAY;
    this.freshMs = options.freshMs ?? DEFAULT_FRESH_MS;
  }

  /** Starts a session after a complete sign-in. Returns the cookie value; it is shown nowhere else. */
  async start(
    account: Account,
    context: RequestContext,
  ): Promise<{ token: string; session: Session }> {
    const now = this.clock();
    const token = newToken(SESSION_PREFIX);
    const session: Session = {
      id: newId(),
      tokenHash: hashToken(token),
      accountId: account.id,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: now + this.maxAgeMs,
      userAgent: context.userAgent.slice(0, 200),
      address: shortenAddress(context.address),
      freshUntil: now + this.freshMs,
    };
    await this.store.sessions.create(session);
    await this.store.accounts.update(account.id, { lastSignInAt: now }, now);
    return { token, session };
  }

  /** The session and account behind a cookie value, or null when it is unknown, ended or the account locked. */
  async authenticate(
    token: string | undefined,
  ): Promise<{ session: Session; account: Account; signedInBy?: SignedInBy } | null> {
    if (!token?.startsWith(SESSION_PREFIX) && !token?.startsWith(SIGN_IN_AS_PREFIX)) return null;
    const session = await this.store.sessions.findByTokenHash(hashToken(token));
    if (!session) return null;
    const now = this.clock();
    if (session.expiresAt <= now || session.lastUsedAt + this.idleMs <= now) {
      await this.store.sessions.delete(session.id);
      return null;
    }
    const account = await this.store.accounts.get(session.accountId);
    if (!account || account.locked) return null;
    let signedInBy: SignedInBy | undefined;
    if (token.startsWith(SIGN_IN_AS_PREFIX)) {
      const as = await this.signedInAs(session, account);
      if (!as) {
        await this.store.sessions.delete(session.id);
        return null;
      }
      signedInBy = { id: as.adminId, name: as.adminName };
    }
    if (now - session.lastUsedAt >= TOUCH_EVERY_MS) {
      await this.store.sessions.touch(session.id, now);
      session.lastUsedAt = now;
    }
    return signedInBy ? { session, account, signedInBy } : { session, account };
  }

  /**
   * What the person behind a session still has to set up (second factor, passkey). An admin signed in as another
   * person is not asked: the requirement is the person's own.
   */
  async toSetUp(found: {
    session: Session;
    account: Account;
    signedInBy?: SignedInBy | undefined;
  }): Promise<SetUp> {
    if (!this.rules || found.signedInBy) return { state: "ok", needs: null };
    return this.rules.toSetUp(found.account, found.session.createdAt);
  }

  /**
   * The record of a session that signs in as another person (#347), while it still holds: the person is no admin,
   * and the admin is still an active admin with full administration whose own session still runs. Null otherwise.
   */
  async signedInAs(session: Session, account: Account): Promise<SignInAsRecord | null> {
    const entry = await this.store.short.get(SIGN_IN_AS_KIND, session.id);
    const record = entry?.value as SignInAsRecord | undefined;
    if (!record || record.accountId !== session.accountId || account.role === "admin") return null;
    const admin = await this.store.accounts.get(record.adminId);
    if (!admin || admin.locked || admin.role !== "admin") return null;
    // Full administration (#174): no list of areas stored for the admin.
    if ((await this.store.settings.get(`account.admin-areas.${admin.id}`)) !== null) return null;
    const own = await this.store.sessions.get(record.adminSessionId);
    if (!own || own.accountId !== admin.id || own.expiresAt <= this.clock()) return null;
    return record;
  }

  /** Is this session's sign-in recent enough for a sensitive action (#42)? */
  isFresh(session: Session): boolean {
    return session.freshUntil !== null && session.freshUntil > this.clock();
  }

  /**
   * Marks the session fresh again after the person confirmed with all factors. Never for a session that signs in
   * as another person (#347).
   */
  async markFresh(session: Session): Promise<void> {
    if (await this.store.short.get(SIGN_IN_AS_KIND, session.id)) throw new SignedInAs();
    const now = this.clock();
    session.freshUntil = now + this.freshMs;
    await this.store.sessions.touch(session.id, now, session.freshUntil);
  }

  /** Sessions of an account: the person's own, or any for an admin. Newest use first. */
  async list(actor: Actor, accountId: string): Promise<Session[]> {
    if (!isAdmin(actor) && actor.account?.id !== accountId) throw new Forbidden();
    return this.store.sessions.listByAccount(accountId);
  }

  /** Ends one session: one's own, or any for an admin. */
  async end(actor: Actor, sessionId: string): Promise<void> {
    const session = await this.store.sessions.get(sessionId);
    if (!session) throw new Refused("not-found");
    if (!isAdmin(actor) && actor.account?.id !== session.accountId) throw new Forbidden();
    await this.store.sessions.delete(sessionId);
    await this.record(actor, "session.end", session.accountId, { session: sessionId });
  }

  /** Signs out: ends the session the request came with. */
  async signOut(session: Session): Promise<void> {
    await this.store.sessions.delete(session.id);
    await this.log.record({
      actor: session.accountId,
      via: "session",
      viaId: session.id,
      action: "signout",
      target: session.accountId,
      result: "ok",
      details: {},
    });
  }

  /**
   * Ends every session of an account except `exceptId` (for example "sign out everywhere else", or after a
   * password change). Returns how many ended.
   */
  async endAll(actor: Actor, accountId: string, exceptId?: string): Promise<number> {
    if (!isAdmin(actor) && actor.account?.id !== accountId) throw new Forbidden();
    const ended = await this.store.sessions.deleteByAccount(accountId, exceptId);
    await this.record(actor, "session.end-all", accountId, {
      ended,
      keptCurrent: Boolean(exceptId),
    });
    return ended;
  }

  /**
   * For `Accounts.onAccessEnded`: no log entry of its own, the lock or delete is logged already. Sessions in which
   * this account was signed in as another person end too (#347).
   */
  async endAccount(accountId: string): Promise<void> {
    await this.store.sessions.deleteByAccount(accountId);
    for (const entry of await this.store.short.list(SIGN_IN_AS_KIND)) {
      if ((entry.value as SignInAsRecord).adminId !== accountId) continue;
      await this.store.sessions.delete(entry.key);
      await this.store.short.delete(SIGN_IN_AS_KIND, entry.key);
    }
  }

  /** Removes ended sessions; an app may call this now and then. */
  cleanUp(): Promise<number> {
    const now = this.clock();
    return this.store.sessions.deleteStale(now, now - this.idleMs);
  }

  private async record(
    actor: Actor,
    action: string,
    target: string,
    details: Record<string, unknown>,
  ) {
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target,
      result: "ok",
      details,
    });
  }
}

/** Address for display and the log: IPv4 to /24, IPv6 to /48, so a session can be recognised but not traced. */
export function shortenAddress(address: string): string {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.\d+$/i.exec(address);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (address.includes(":")) {
    const [head = ""] = address.split("::");
    const groups = head.split(":").filter(Boolean);
    const first = [...groups, "0", "0", "0"]
      .slice(0, 3)
      .map((g) => g.replace(/^0+(?=.)/, "").toLowerCase());
    return `${first.join(":")}::/48`;
  }
  return "unknown";
}
