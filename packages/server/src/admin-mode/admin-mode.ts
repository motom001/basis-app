// From Ablago (motom001/dms), server/src/konten/verwaltungsmodus.ts.
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden } from "../errors.js";
import type { Account, LogInput, ShortState } from "../store/types.js";

/** Minutes without activity after which the mode ends (Ablago: `MODUS_MINUTEN`). */
export const ADMIN_MODE_MINUTES = 15;
const MINUTE = 60 * 1000;
/** Activity is written at most this often; that is enough for a window of minutes (Ablago: 30 s). */
const TOUCH_EVERY_MS = 30 * 1000;
/** Repeated reads of the same path in the mode are logged once in this time. */
const TRAIL_ONCE_MS = 60 * 1000;

/** Short-state kinds; every entry is keyed by session id, so no migration is needed. */
const MODE = "admin-mode";
const ACTIVE = "admin-mode.active";
const DAY = "admin-mode.day";
const TRAIL = "admin-mode.trail";

/** Where the mode writes its trail: the package's `AuditLog` fits. */
export interface AdminModeLog {
  record(entry: Omit<LogInput, "at">): Promise<unknown> | unknown;
}

export interface AdminModeOptions {
  /** Short-lived state shared by all processes (`store.short`). */
  short: ShortState;
  /** Looks up an account, for the list of who else is administering (`store.accounts`). */
  accounts: { get(id: string): Promise<Account | null> };
  /** Every switch on and off, every expiry and every request in the mode goes here. */
  log: AdminModeLog;
  clock?: Clock;
  /** Minutes without activity until the mode ends; default 15. */
  minutes?: number;
  /**
   * Hook for "sign in as" (Ablago: Vertretung): true when the session works on behalf of another person. Then
   * there is never an admin mode. The package's own `SignInAs` (#347) counts always; an app with its own passes
   * it here.
   */
  actingFor?(actor: Actor): boolean | Promise<boolean>;
  /**
   * End of the day for the one-click re-entry; default local midnight of the server. Return `now` to turn
   * re-entry off, so that every switch-on needs a fresh sign-in.
   */
  endOfDay?(now: number): number;
  /**
   * The password switched off on purpose (#348, `PasswordOff`): while it is off, the mode starts with one click,
   * without a fresh sign-in (as in Ablago). It still ends after the idle time and is logged.
   */
  passwordOff?: { isOff(): Promise<boolean> };
}

/** What the mode remembers per session. */
interface ModeEntry {
  accountId: string;
  since: number;
}

/** Why a switch-on was refused when it was not `Forbidden` or `NotFresh`. */
export class AdminModeRefused extends Forbidden {
  constructor(public readonly reason: "acting-for") {
    super("No admin mode while acting for another person");
    this.name = "AdminModeRefused";
  }
}

export interface AdminModeStatus {
  /** May this actor switch the mode on at all (admin in a session, not acting for someone)? */
  may: boolean;
  on: boolean;
  /** When the mode began; null when off. */
  since: number | null;
  /** When it ends without further activity; null when off. */
  until: number | null;
  /** Whole minutes left, rounded up, for the quiet line; null when off. */
  minutesLeft: number | null;
  /** Would a switch-on work with one click (fresh sign-in, or already confirmed today in this session)? */
  oneClick: boolean;
  /** Minutes of the idle window. */
  minutes: number;
}

export interface OtherAdmin {
  accountId: string;
  name: string;
  /** Earliest start of a running mode of this person (several sessions count once). */
  since: number;
}

export type SwitchOnHow = "fresh" | "again" | "password-off";

/**
 * Admin mode (#43): admins work day to day with the rights of a person and switch admin rights on only when
 * they administer. Switching on needs a fresh sign-in (`requireFresh`), or – the same day in the same session –
 * one click. The mode ends with "End administration" or after `minutes` without activity (sliding). It is state
 * on the server, keyed by session id in the short state; the browser never sets it.
 *
 * The app wraps its `authenticate` with `effective(actor)`: an admin outside the mode comes back as a person,
 * so `isAdmin`, `Rights` and every check of the package see everyday rights without knowing about the mode.
 * The app itself (`system`) and the emergency access (`rescue`) are never downgraded.
 */
export class AdminMode {
  private readonly short: ShortState;
  private readonly accounts: AdminModeOptions["accounts"];
  private readonly log: AdminModeLog;
  private readonly clock: Clock;
  readonly minutes: number;
  private readonly idleMs: number;
  private readonly actingForHook: AdminModeOptions["actingFor"];
  private readonly endOfDay: (now: number) => number;
  private readonly passwordOff: AdminModeOptions["passwordOff"];

  constructor(options: AdminModeOptions) {
    this.short = options.short;
    this.accounts = options.accounts;
    this.log = options.log;
    this.clock = options.clock ?? systemClock;
    this.minutes = options.minutes ?? ADMIN_MODE_MINUTES;
    this.idleMs = this.minutes * MINUTE;
    this.actingForHook = options.actingFor;
    this.endOfDay = options.endOfDay ?? localMidnight;
    this.passwordOff = options.passwordOff;
  }

  /**
   * The actor with the rights that hold right now: an admin outside the mode becomes a person (a copy with role
   * `person`). Counts as activity unless `activity` is false (background polling); with a `request`, the
   * request goes to the trail when the mode is on.
   */
  async effective(
    actor: Actor,
    options: { activity?: boolean; request?: Request } = {},
  ): Promise<Actor> {
    if (actor.account === null || actor.via !== "session" || !actor.viaId) return actor;
    // Also for a person: a mode left over from before the admin right was taken ends here, logged.
    const on = await this.check(actor);
    if (actor.account.role !== "admin") return actor;
    if (!on) return { ...actor, account: { ...actor.account, role: "person" } };
    if (options.activity !== false) await this.touch(actor.viaId);
    if (options.request) await this.trail(actor, options.request);
    return actor;
  }

  /** Is the mode on for this actor's session? Ends it here (with a log entry) when it expired. */
  async isOn(actor: Actor): Promise<boolean> {
    return this.check(actor);
  }

  /** State for the quiet line ("Administration · 14 min left") and the switch. Never counts as activity. */
  async status(actor: Actor): Promise<AdminModeStatus> {
    const may = await this.may(actor);
    const on = may && (await this.check(actor));
    const sessionId = actor.viaId ?? "";
    const entry = on ? await this.modeEntry(sessionId) : null;
    const active = on ? await this.short.get(ACTIVE, sessionId) : null;
    const until = active?.until ?? null;
    const now = this.clock();
    return {
      may,
      on,
      since: entry?.since ?? null,
      until,
      minutesLeft: until === null ? null : Math.max(Math.ceil((until - now) / MINUTE), 0),
      oneClick:
        may &&
        ((actor.account !== null && actor.fresh === true) ||
          (await this.today(actor)) ||
          (await this.withoutPassword())),
      minutes: this.minutes,
    };
  }

  /**
   * Switches the mode on for the actor's session. Needs admin rights through a session, never while acting for
   * someone else, and a fresh sign-in – or a switch-on with a fresh sign-in earlier today in this session.
   * Throws `Forbidden`, `AdminModeRefused` or `NotFresh` (then send the person to `freshSignIn(next)`).
   */
  async switchOn(actor: Actor): Promise<AdminModeStatus> {
    if (actor.account === null || !isAdmin(actor) || !actor.viaId) throw new Forbidden();
    if (await this.actingFor(actor)) throw new AdminModeRefused("acting-for");
    const sessionId = actor.viaId;
    if (await this.check(actor)) {
      await this.touch(sessionId, true);
      return this.status(actor);
    }
    let how: SwitchOnHow;
    if (actor.fresh === true) how = "fresh";
    else if (await this.today(actor)) how = "again";
    else if (await this.withoutPassword()) how = "password-off";
    else {
      requireFresh(actor);
      how = "fresh";
    }
    const now = this.clock();
    const entry: ModeEntry = { accountId: actor.account.id, since: now };
    await this.short.set(MODE, sessionId, entry, null);
    await this.short.set(ACTIVE, sessionId, null, now + this.idleMs);
    // The fresh sign-in counts for the rest of the day; re-entry does not extend it.
    if (how === "fresh") {
      const end = this.endOfDay(now);
      if (end > now) await this.short.set(DAY, sessionId, actor.account.id, end);
    }
    await this.record(actor.account.id, sessionId, "admin-mode.on", { how });
    return this.status(actor);
  }

  /** "End administration". The day marker stays, so getting back in today is one click. */
  async switchOff(actor: Actor): Promise<AdminModeStatus> {
    if (actor.account !== null && actor.viaId) await this.end(actor.viaId, "off");
    return this.status(actor);
  }

  /**
   * Who else is administering right now (Ablago #921): per person the name and the earliest start of a running
   * mode; never the actor themselves. Meant to let admins talk before they change the same thing – it is no
   * protection. Nothing is kept beyond the mode itself.
   */
  async others(actor: Actor): Promise<OtherAdmin[]> {
    await this.sweep();
    const me = actor.account?.id ?? null;
    const byAccount = new Map<string, OtherAdmin>();
    for (const row of await this.short.list(MODE)) {
      const entry = row.value as ModeEntry | null;
      if (!entry || entry.accountId === me) continue;
      const account = await this.accounts.get(entry.accountId);
      if (!account || account.locked || account.role !== "admin") continue;
      const known = byAccount.get(account.id);
      if (!known || entry.since < known.since)
        byAccount.set(account.id, {
          accountId: account.id,
          name: account.name || account.email,
          since: entry.since,
        });
    }
    return [...byAccount.values()].sort(
      (a, b) => a.since - b.since || a.name.localeCompare(b.name),
    );
  }

  /**
   * Ends the mode and the day marker in every session of an account, for example after a change of password,
   * second factor or admin rights, or when the account is locked. Fits `Accounts.onAccessEnded`.
   */
  async forget(accountId: string): Promise<void> {
    for (const row of await this.short.list(MODE)) {
      if ((row.value as ModeEntry | null)?.accountId === accountId)
        await this.end(row.key, "access-changed");
    }
    for (const row of await this.short.list(DAY)) {
      if (row.value === accountId) await this.short.delete(DAY, row.key);
    }
  }

  /**
   * Ends and logs every mode whose idle time ran out. Runs on its own with `others`; an app may also call it
   * from its regular clean-up, so that an expiry is logged even when nobody asks. Returns how many ended.
   */
  async sweep(): Promise<number> {
    let ended = 0;
    for (const row of await this.short.list(MODE)) {
      if (!(await this.short.get(ACTIVE, row.key)) && (await this.expire(row.key))) ended++;
    }
    return ended;
  }

  /** Is the mode on? Ends it (logged) when it expired or the person is no longer an admin. */
  private async check(actor: Actor): Promise<boolean> {
    if (actor.account === null || actor.via !== "session" || !actor.viaId) return false;
    const sessionId = actor.viaId;
    const entry = await this.modeEntry(sessionId);
    if (!entry) return false;
    if (entry.accountId !== actor.account.id) return false;
    if (!(await this.short.get(ACTIVE, sessionId))) {
      await this.expire(sessionId);
      return false;
    }
    if (!isAdmin(actor)) {
      await this.end(sessionId, "no-right");
      return false;
    }
    if (await this.actingFor(actor)) {
      await this.end(sessionId, "acting-for");
      return false;
    }
    return true;
  }

  private async may(actor: Actor): Promise<boolean> {
    return (
      actor.account !== null &&
      isAdmin(actor) &&
      Boolean(actor.viaId) &&
      !(await this.actingFor(actor))
    );
  }

  /** Is the password switched off (#348)? Then switching on needs no fresh sign-in. */
  private async withoutPassword(): Promise<boolean> {
    return Boolean(this.passwordOff && (await this.passwordOff.isOff()));
  }

  private async actingFor(actor: Actor): Promise<boolean> {
    // Signed in as another person (#347): never an admin mode.
    if (actor.account !== null && actor.signedInBy) return true;
    return Boolean(this.actingForHook && (await this.actingForHook(actor)));
  }

  /** Confirmed with a fresh sign-in earlier today in this session? */
  private async today(actor: Actor): Promise<boolean> {
    if (actor.account === null || !actor.viaId) return false;
    const marker = await this.short.get(DAY, actor.viaId);
    return marker?.value === actor.account.id;
  }

  private async modeEntry(sessionId: string): Promise<ModeEntry | null> {
    const row = await this.short.get(MODE, sessionId);
    return (row?.value as ModeEntry | null) ?? null;
  }

  /** Moves the end of the idle window; writes at most every 30 seconds unless `force`. */
  private async touch(sessionId: string, force = false): Promise<void> {
    const now = this.clock();
    const active = await this.short.get(ACTIVE, sessionId);
    if (!force && active?.until != null && active.until - now > this.idleMs - TOUCH_EVERY_MS)
      return;
    await this.short.count(ACTIVE, sessionId, this.idleMs, { sliding: true });
  }

  /** One entry per request in the mode; repeated reads of the same path only once a minute. */
  private async trail(actor: Actor, request: Request): Promise<void> {
    const method = request.method.toUpperCase();
    const path = new URL(request.url).pathname;
    const read = method === "GET" || method === "HEAD";
    if (read && !(await this.short.claim(TRAIL, `${actor.viaId} ${method} ${path}`, TRAIL_ONCE_MS)))
      return;
    await this.record(actor.account!.id, actor.viaId!, "admin-mode.request", { method, path });
  }

  /** Expiry, logged once even with several processes (`take` succeeds only once). */
  private async expire(sessionId: string): Promise<boolean> {
    const row = await this.short.take(MODE, sessionId);
    const entry = row?.value as ModeEntry | null | undefined;
    if (!entry) return false;
    await this.record(entry.accountId, sessionId, "admin-mode.expired", {
      minutes: this.minutes,
      since: entry.since,
    });
    return true;
  }

  private async end(
    sessionId: string,
    reason: "off" | "no-right" | "acting-for" | "access-changed",
  ) {
    const row = await this.short.take(MODE, sessionId);
    await this.short.delete(ACTIVE, sessionId);
    const entry = row?.value as ModeEntry | null | undefined;
    if (!entry) return;
    await this.record(entry.accountId, sessionId, "admin-mode.off", {
      reason,
      since: entry.since,
    });
  }

  private async record(
    accountId: string,
    sessionId: string,
    action: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.log.record({
      actor: accountId,
      via: "session",
      viaId: sessionId,
      action,
      target: accountId,
      result: "ok",
      details,
    });
  }
}

/** Local midnight after `now` on the server. */
function localMidnight(now: number): number {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}
