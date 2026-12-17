import type { Clock } from "../clock.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { newId } from "../secrets.js";
import {
  type Account,
  type AccountPatch,
  type Role,
  type Store,
  StoreConflict,
  type Via,
} from "../store/types.js";

/**
 * Who asks: a signed-in account (through a session, an AI connection or an API key) or the app itself
 * (`system`, for example setup and tests) or the local emergency access (`rescue`). Only `system` and
 * `rescue` act without an account. `fresh` says whether a session's sign-in is recent enough for sensitive
 * actions (#42); `sessionOf` sets it, and anything else counts as not fresh.
 */
export type Actor =
  | {
      account: Account;
      via: Exclude<Via, "system" | "rescue">;
      viaId: string | null;
      fresh?: boolean;
      /**
       * Set when an admin is signed in as this person (#347, glossary: reproduce a problem): who it is. Such a
       * session never has admin rights, is never fresh, and nothing sensitive works (`refuseSignedInAs`).
       */
      signedInBy?: SignedInBy;
    }
  | { account: null; via: "system" | "rescue"; viaId: null; signedInBy?: undefined };

/** The admin behind a session that signs in as another person (#347). */
export interface SignedInBy {
  readonly id: string;
  readonly name: string;
}

/**
 * Refused while an admin is signed in as another person (#347): password, e-mail address, second factor,
 * passkeys, API keys, connected apps, the emergency sheet, admin rights and admin mode belong to the person.
 */
export class SignedInAs extends Forbidden {
  constructor() {
    super("signed-in-as");
    this.name = "SignedInAs";
  }
}

/** Throws `SignedInAs` when an admin is signed in as this person (#347). */
export function refuseSignedInAs(actor: Actor): void {
  if (actor.account !== null && actor.signedInBy) throw new SignedInAs();
}

export interface NewAccountInput {
  email: string;
  name: string;
  role?: Role;
  locale?: string | null;
}

export type AccountChange = Partial<Pick<Account, "email" | "name" | "role" | "locale">>;

/** Called when an account loses access (locked or deleted), so that sessions and connections end at once. */
export type AccessEnded = (accountId: string) => Promise<void>;

/** The check of an e-mail address; addresses ending in `.invalid` (accounts without mail) pass. */
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Is this an e-mail address in the simple form `local@domain.tld` (no spaces, one `@`, a dot inside the domain),
 * at most 254 characters? Same rule as `EMAIL`, without a regular expression, so a long input cannot make it slow.
 */
export function isEmail(email: string): boolean {
  if (email.length > 254 || /\s/.test(email)) return false;
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return false;
  // A dot with at least one character before and after it.
  return email.slice(at + 2, -1).includes(".");
}

/**
 * Accounts and roles (#14). Admins manage every account; a person changes only their own name and language.
 * Rules taken over from Ablago: the last active admin can never be locked, deleted or demoted; nobody locks
 * or deletes themselves; an account that has signed in is locked, not deleted, unless the app forces it.
 * Every change goes to the log.
 */
export class Accounts {
  private readonly ended: AccessEnded[] = [];
  private readonly newActive: Array<(actor: Actor) => Promise<void>> = [];

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
  ) {}

  /** Registers a listener for accounts that lose access (sessions, OAuth connections). */
  onAccessEnded(listener: AccessEnded): void {
    this.ended.push(listener);
  }

  /**
   * Registers a check that runs before an account becomes active (created or unlocked) and may refuse it by
   * throwing, for example `PasswordOff.refuseWhileOff` (#348).
   */
  beforeNewActive(check: (actor: Actor) => Promise<void>): void {
    this.newActive.push(check);
  }

  async get(actor: Actor, id: string): Promise<Account> {
    if (!isAdmin(actor) && actor.account?.id !== id) throw new Forbidden();
    const account = await this.store.accounts.get(id);
    if (!account) throw new Refused("not-found");
    return account;
  }

  async list(actor: Actor): Promise<Account[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    return this.store.accounts.list();
  }

  async create(actor: Actor, input: NewAccountInput): Promise<Account> {
    if (!isAdmin(actor)) throw new Forbidden();
    if (input.role === "admin") requireFresh(actor);
    const email = input.email.trim();
    const name = input.name.trim();
    if (!isEmail(email)) throw new Refused("invalid", "email");
    if (!name || name.length > 200) throw new Refused("invalid", "name");
    for (const check of this.newActive) await check(actor);
    try {
      const account = await this.store.accounts.create(
        {
          id: newId(),
          email,
          name,
          role: input.role ?? "person",
          locked: false,
          locale: input.locale ?? null,
        },
        this.clock(),
      );
      await this.record(actor, "account.create", account.id, { role: account.role });
      return account;
    } catch (error) {
      if (error instanceof StoreConflict) throw new Refused("conflict", "email");
      throw error;
    }
  }

  /**
   * Admins change everything except their own role; a person changes their own name and language. E-mail
   * changes of one's own address need the password and come with sign-in (#15).
   */
  async update(actor: Actor, id: string, change: AccountChange): Promise<Account> {
    const current = await this.store.accounts.get(id);
    if (!current) throw new Refused("not-found");
    const self = actor.account?.id === id;
    if (!isAdmin(actor)) {
      if (!self || change.email !== undefined || change.role !== undefined) throw new Forbidden();
    }
    const patch: AccountPatch = {};
    if (change.name !== undefined) {
      const name = change.name.trim();
      if (!name || name.length > 200) throw new Refused("invalid", "name");
      patch.name = name;
    }
    if (change.email !== undefined) {
      const email = change.email.trim();
      if (!isEmail(email)) throw new Refused("invalid", "email");
      patch.email = email;
    }
    if (change.locale !== undefined) patch.locale = change.locale;
    if (change.role !== undefined && change.role !== current.role) {
      if (self) throw new Refused("self");
      if (current.role === "admin" || change.role === "admin") requireFresh(actor);
      if (current.role === "admin") await this.keepOneAdmin(id);
      patch.role = change.role;
    }
    try {
      const updated = (await this.store.accounts.update(id, patch, this.clock()))!;
      if (patch.role && (current.role === "admin" || patch.role === "admin"))
        await endFreshness(this.store, id);
      await this.record(actor, "account.update", id, {
        fields: Object.keys(patch).sort(),
        ...(patch.role ? { role: { before: current.role, after: patch.role } } : {}),
      });
      return updated;
    } catch (error) {
      if (error instanceof StoreConflict) throw new Refused("conflict", "email");
      throw error;
    }
  }

  /** Locks an account: no sign-in, and all its sessions and connections end at once. */
  async lock(actor: Actor, id: string): Promise<Account> {
    const current = await this.manageable(actor, id);
    if (current.locked) return current;
    if (current.role === "admin") await this.keepOneAdmin(id);
    const updated = (await this.store.accounts.update(id, { locked: true }, this.clock()))!;
    await this.endAccess(id);
    await this.record(actor, "account.lock", id, {});
    return updated;
  }

  async unlock(actor: Actor, id: string): Promise<Account> {
    const current = await this.manageable(actor, id);
    if (!current.locked) return current;
    for (const check of this.newActive) await check(actor);
    const updated = (await this.store.accounts.update(id, { locked: false }, this.clock()))!;
    await this.record(actor, "account.unlock", id, {});
    return updated;
  }

  /**
   * Deletes an account. One that has signed in before is refused with `in-use` (lock it instead, so that
   * references stay valid) unless `force` is set, for example when the app deletes personal data on request.
   */
  async delete(actor: Actor, id: string, options: { force?: boolean } = {}): Promise<void> {
    const current = await this.manageable(actor, id);
    if (current.lastSignInAt !== null && !options.force) throw new Refused("in-use");
    if (current.role === "admin") await this.keepOneAdmin(id);
    await this.endAccess(id);
    await this.store.accounts.delete(id);
    await this.record(actor, "account.delete", id, {
      forced: Boolean(options.force && current.lastSignInAt),
    });
  }

  /** The account, if the actor may lock, unlock or delete it: admins only, never their own. */
  private async manageable(actor: Actor, id: string): Promise<Account> {
    if (!isAdmin(actor)) throw new Forbidden();
    if (actor.account?.id === id) throw new Refused("self");
    const current = await this.store.accounts.get(id);
    if (!current) throw new Refused("not-found");
    return current;
  }

  /** Refuses when `leaving` is the last active admin. */
  private async keepOneAdmin(leaving: string): Promise<void> {
    const others = (await this.store.accounts.list()).filter(
      (a) => a.role === "admin" && !a.locked && a.id !== leaving,
    );
    if (others.length === 0) throw new Refused("last-admin");
  }

  private async endAccess(id: string): Promise<void> {
    for (const listener of this.ended) await listener(id);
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

/** Admins act through a session or the console; AI connections and API keys never carry admin rights. */
export function isAdmin(actor: Actor): boolean {
  if (actor.account === null) return true;
  if (actor.signedInBy) return false;
  return actor.account.role === "admin" && !actor.account.locked && actor.via === "session";
}

/**
 * Throws `NotFresh` unless the actor may do a sensitive action now (#42): a session must have signed in within
 * the last minutes. The app itself and the emergency access need no fresh sign-in; AI connections and API keys
 * never do sensitive actions, so they are refused like a session that is not fresh. A session of an admin signed
 * in as another person (#347) is refused with `SignedInAs`.
 */
export function requireFresh(actor: Actor): void {
  if (actor.account === null) return;
  refuseSignedInAs(actor);
  if (actor.via === "session" && actor.fresh === true) return;
  throw new NotFresh();
}

/**
 * After a change of password, second factor or admin rights, no other session of the account counts as fresh
 * any more (#42). `exceptId` keeps the session that made the change.
 */
export async function endFreshness(store: Store, accountId: string, exceptId?: string | null) {
  for (const s of await store.sessions.listByAccount(accountId)) {
    if (s.id !== exceptId && s.freshUntil !== null)
      await store.sessions.touch(s.id, s.lastUsedAt, null);
  }
}
