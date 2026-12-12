import type { Actor } from "../accounts/accounts.js";
import { isAdmin } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newId, newToken } from "../secrets.js";
import type { Account, Session, Store } from "../store/types.js";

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

export const SESSION_PREFIX = "bas_s_";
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
  ): Promise<{ session: Session; account: Account } | null> {
    if (!token?.startsWith(SESSION_PREFIX)) return null;
    const session = await this.store.sessions.findByTokenHash(hashToken(token));
    if (!session) return null;
    const now = this.clock();
    if (session.expiresAt <= now || session.lastUsedAt + this.idleMs <= now) {
      await this.store.sessions.delete(session.id);
      return null;
    }
    const account = await this.store.accounts.get(session.accountId);
    if (!account || account.locked) return null;
    if (now - session.lastUsedAt >= TOUCH_EVERY_MS) {
      await this.store.sessions.touch(session.id, now);
      session.lastUsedAt = now;
    }
    return { session, account };
  }

  /** Is this session's sign-in recent enough for a sensitive action (#42)? */
  isFresh(session: Session): boolean {
    return session.freshUntil !== null && session.freshUntil > this.clock();
  }

  /** Marks the session fresh again after the person confirmed with all factors. */
  async markFresh(session: Session): Promise<void> {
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

  /** For `Accounts.onAccessEnded`: no log entry of its own, the lock or delete is logged already. */
  async endAccount(accountId: string): Promise<void> {
    await this.store.sessions.deleteByAccount(accountId);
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
