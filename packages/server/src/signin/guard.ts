import { randomUUID } from "node:crypto";
import { BlockList, isIP, isIPv4 } from "node:net";
import type { Clock } from "../clock.js";
import { Refused } from "../errors.js";
import type { LogInput, SettingsRepo, ShortState } from "../store/types.js";
import { normalizeEmail } from "../store/types.js";
import { shortenAddress } from "./sessions.js";

/**
 * Sign-in protection (#17), taken over from Ablago's `anmeldung/anmeldesperre.ts`: three blocks, counted in the
 * shared short-lived state so that they hold across restarts and processes.
 *
 * | Block                                   | Default                       |
 * | --------------------------------------- | ----------------------------- |
 * | per e-mail address and address          | 5 failed attempts → 1 minute  |
 * | per address, across all e-mail addresses | 30 → 60 minutes (0 = until unlocked) |
 * | per account, across all addresses (fixed) | 30 in 60 minutes → end of the hour |
 *
 * IPv6 counts per /64. The per-account block applies to unknown e-mail addresses too, so the answer reveals
 * nothing. Each attempt is counted *before* the password or code is checked (Ablago #956), so that many requests
 * at once cannot all slip past the limit; `success`, `failure` and `undo` settle it afterwards.
 */

export interface Limit {
  attempts: number;
  /** Minutes; 0 = until unlocked (only for the per-address block). */
  minutes: number;
}

export interface GuardSettings {
  account: Limit;
  address: Limit;
  /** Addresses or networks that are never blocked, at most 50. */
  exceptions: string[];
  /** Daily digest of the blocks to admins. Off by default: attacks from the internet are normal. */
  dailyDigest: boolean;
  /** Notice at once when an existing account is blocked, at most once a day per account. */
  notifyAccountBlock: boolean;
}

export const GUARD_DEFAULTS: Readonly<GuardSettings> = {
  account: { attempts: 5, minutes: 1 },
  address: { attempts: 30, minutes: 60 },
  exceptions: [],
  dailyDigest: false,
  notifyAccountBlock: false,
};

/** Per account across all addresses; fixed, as in Ablago. */
export const ACCOUNT_OVERALL: Readonly<Limit> = { attempts: 30, minutes: 60 };

/**
 * Too many failed attempts: answer 429 with the minutes until the block ends (null = until unlocked). `kind` says
 * which block it was and `until` when it ends (ms, null = until unlocked), for an app with its own sentences.
 */
export class Blocked extends Refused {
  constructor(
    public readonly minutes: number | null,
    public readonly kind: BlockKind = "pair",
    public readonly until: number | null = null,
  ) {
    super("blocked", minutes === null ? "blocked until unlocked" : `blocked for ${minutes} min`);
    this.name = "Blocked";
  }
}

/** An attempt counted in advance (see `SignInGuard.attempt`). */
export interface Attempt {
  pair: number;
  address: number;
  overall: number;
  excepted: boolean;
}

export type BlockKind = "account" | "pair" | "address";

export interface ActiveBlock {
  kind: BlockKind;
  email: string | null;
  /** Address or /64 network. */
  address: string | null;
  attempts: number | null;
  since: number | null;
  /** Null = until unlocked. */
  until: number | null;
}

/** What the guard needs of the store; a whole `Store` fits. */
export interface GuardStore {
  settings: Pick<SettingsRepo, "get" | "set">;
  short: ShortState;
  /** Only to name known accounts in the log. */
  accounts: { findByEmail(email: string): Promise<{ id: string } | null> };
}

/** How entries are named and written, for an app that already has running blocks (#569). */
export interface GuardEntries {
  kinds: {
    pair: string;
    overall: string;
    overallSince: string;
    address: string;
    addressBlock: string;
    report: string;
  };
  addressBlock: {
    /** `email`: the one of the last attempt, may be empty. */
    write(block: { since: number; attempts: number; email: string }): unknown;
    read(value: unknown): { since: number | null; attempts: number | null };
  };
  overallSince: { write(since: number): unknown; read(value: unknown): number | null };
  report: { write(report: Report): unknown; read(value: unknown): Report };
}

export interface GuardOptions {
  entries?: Partial<GuardEntries>;
  /**
   * Has the app itself, or a proxy it trusts, seen this address? Exceptions count only then: an address that a
   * request merely claims (`X-Forwarded-For`) must not switch the protection off. Default: always.
   */
  seen?: (address: string) => boolean;
  /** The day (YYYY-MM-DD) of a moment, for the digest and "once a day"; default UTC. */
  day?: (ms: number) => string;
}

/** A block that has just begun. */
export interface BlockEvent {
  kind: BlockKind;
  /** Null for a block per address. */
  email: string | null;
  /** The address (or /64) of the attempt that led to the block, not shortened. */
  address: string;
  attempts: number;
  /** End in milliseconds; null = until unlocked. */
  until: number | null;
  /** The e-mail belongs to an account. */
  known: boolean;
}

/** A block remembered for the daily digest. */
export interface Report {
  day: string;
  kind: "address" | "account";
  who: string;
  attempts: number;
}

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const SETTINGS = "signin-guard";
const DIGEST = "guard-digest";
const NOTIFIED = "guard-notified";
const REPORT_DAYS = 14;
const SETTINGS_TTL_MS = 10_000;

const ENTRIES: GuardEntries = {
  kinds: {
    pair: "guard-pair",
    overall: "guard-overall",
    overallSince: "guard-overall-since",
    address: "guard-address",
    addressBlock: "guard-address-block",
    report: "guard-report",
  },
  addressBlock: {
    write: ({ since, attempts }) => ({ since, attempts }),
    read: (value) => {
      const v = (value ?? {}) as { since?: number; attempts?: number };
      return { since: v.since ?? null, attempts: v.attempts ?? null };
    },
  },
  overallSince: { write: (since) => since, read: (value) => Number(value) },
  report: { write: (report) => report, read: (value) => value as Report },
};

export interface GuardEvents {
  /**
   * Every block, once, when it begins: per account, per pair and per address. The block stands already; an error
   * thrown here reaches whoever signs in, so catch what may fail.
   */
  blocked?(e: BlockEvent): Promise<void>;
  /** An existing account was blocked (at most once a day per account). The app sends a mail or message. */
  accountBlocked?(e: { email: string; address: string; attempts: number }): Promise<void>;
}

export class SignInGuard {
  private loadedAt = 0;
  private settingsCache: GuardSettings = GUARD_DEFAULTS;
  private exceptionList = blockList([]);

  private readonly entries: GuardEntries;
  private readonly kinds: GuardEntries["kinds"];
  private readonly day: (ms: number) => string;

  constructor(
    private readonly store: GuardStore,
    /** An `AuditLog`, or an app's own log. */
    private readonly log: { record(entry: Omit<LogInput, "at">): Promise<unknown> },
    private readonly clock: Clock,
    private readonly events: GuardEvents = {},
    private readonly options: GuardOptions = {},
  ) {
    this.entries = { ...ENTRIES, ...options.entries };
    this.kinds = this.entries.kinds;
    this.day = options.day ?? dayOf;
  }

  /** Reads the settings again next time, for an app that saves them itself. */
  forget(): void {
    this.loadedAt = 0;
  }

  async settings(): Promise<GuardSettings> {
    if (this.loadedAt && this.clock() - this.loadedAt < SETTINGS_TTL_MS) return this.settingsCache;
    const stored = await this.store.settings.get<Partial<GuardSettings>>(SETTINGS);
    this.settingsCache = { ...GUARD_DEFAULTS, ...stored };
    this.exceptionList = blockList(this.settingsCache.exceptions);
    this.loadedAt = this.clock();
    return this.settingsCache;
  }

  /**
   * Saves new settings. When they weaken the protection, `requireFresh` is called first and must throw unless
   * the admin signed in recently (Ablago: whoever sits briefly at someone else's session must not loosen it).
   */
  async saveSettings(
    input: unknown,
    by: string | null,
    requireFresh?: () => void,
  ): Promise<GuardSettings> {
    this.loadedAt = 0;
    const before = await this.settings();
    const after = checkSettings(input, before);
    if (requireFresh && weaker(before, after)) requireFresh();
    await this.store.settings.set(SETTINGS, after);
    this.loadedAt = 0;
    await this.log.record({
      actor: by,
      via: by ? "session" : "system",
      viaId: null,
      action: "guard.settings",
      target: null,
      result: "ok",
      details: { before: summary(before), after: summary(after) },
    });
    return this.settings();
  }

  /**
   * Throws `Blocked` when the address or the account is blocked. Does not count. `account: false` leaves out the
   * block per account across all addresses: for a way in that proves the account by itself.
   */
  async check(email: string, address: string, options: { account?: boolean } = {}): Promise<void> {
    const s = await this.settings();
    const a = addressKey(address);
    if (this.excepted(address)) return;
    const block = await this.store.short.get(this.kinds.addressBlock, a);
    if (block)
      throw new Blocked(
        block.until === null ? null : this.minutesUntil(block.until),
        "address",
        block.until,
      );
    const e = normalizeEmail(email);
    const pair = await this.store.short.get(this.kinds.pair, `${a}|${e}`);
    if (pair && pair.count >= s.account.attempts && pair.until !== null)
      throw new Blocked(this.minutesUntil(pair.until), "pair", pair.until);
    const overall =
      e && options.account !== false ? await this.store.short.get(this.kinds.overall, e) : null;
    if (overall && overall.count >= ACCOUNT_OVERALL.attempts)
      throw new Blocked(this.minutesUntil(overall.until), "account", overall.until);
  }

  /** Before checking a password or code: counts the attempt as failed, atomically. Throws `Blocked`. */
  async attempt(email: string, address: string): Promise<Attempt> {
    await this.check(email, address);
    const s = await this.settings();
    if (this.excepted(address)) return { pair: 0, address: 0, overall: 0, excepted: true };
    const { pair, byAddress } = await this.countAddress(email, address, s);
    if (pair.count > s.account.attempts)
      throw new Blocked(this.minutesUntil(pair.until), "pair", pair.until);
    if (byAddress.count > s.address.attempts) {
      const { minutes } = s.address;
      throw new Blocked(minutes || null, "address", minutes ? this.clock() + minutes * MIN : null);
    }
    const overall = await this.countOverall(email);
    if (overall.count > ACCOUNT_OVERALL.attempts)
      throw new Blocked(this.minutesUntil(overall.until), "account", overall.until);
    return { pair: pair.count, address: byAddress.count, overall: overall.count, excepted: false };
  }

  /**
   * After a correct sign-in: clears the counters of this pair and address. The per-account counter stays
   * (otherwise each own sign-in would reset an attacker's count); only this attempt is taken back. Without
   * `attempt` nothing was counted before the check.
   */
  async success(email: string, address: string, attempt?: Attempt): Promise<void> {
    if (attempt?.excepted) return;
    const a = addressKey(address);
    const e = normalizeEmail(email);
    await this.store.short.delete(this.kinds.pair, `${a}|${e}`);
    await this.store.short.delete(this.kinds.address, a);
    if (e && attempt?.overall) await this.store.short.add(this.kinds.overall, e, -1);
  }

  /** Takes back an attempt that was never checked (for example: the password queue was full, 503). */
  async undo(email: string, address: string, attempt: Attempt): Promise<void> {
    if (attempt.excepted) return;
    const a = addressKey(address);
    const e = normalizeEmail(email);
    await this.store.short.add(this.kinds.pair, `${a}|${e}`, -1);
    await this.store.short.add(this.kinds.address, a, -1);
    if (e && attempt.overall) await this.store.short.add(this.kinds.overall, e, -1);
  }

  /**
   * After a wrong password or code: blocks when a limit is reached. `known`: the e-mail belongs to an account.
   * Without `counted` (nothing was counted before the check) the attempt is counted now.
   */
  async failure(email: string, address: string, known: boolean, counted?: Attempt): Promise<void> {
    const attempt = counted ?? (await this.count(email, address));
    if (attempt.excepted) return;
    const s = await this.settings();
    const a = addressKey(address);
    const e = normalizeEmail(email);
    const now = this.clock();
    if (attempt.pair === s.account.attempts) {
      await this.record("guard.block", e, a, { kind: "pair", attempts: attempt.pair });
      await this.begun({
        kind: "pair",
        email: e,
        address: a,
        attempts: attempt.pair,
        until: now + s.account.minutes * MIN,
        known,
      });
    }
    if (e && attempt.overall === ACCOUNT_OVERALL.attempts) {
      await this.store.short.set(
        this.kinds.overallSince,
        e,
        this.entries.overallSince.write(now),
        now + ACCOUNT_OVERALL.minutes * MIN,
      );
      await this.record("guard.block", e, null, { kind: "account", attempts: attempt.overall });
      const until = (await this.store.short.get(this.kinds.overall, e))?.until;
      await this.begun({
        kind: "account",
        email: e,
        address: a,
        attempts: attempt.overall,
        until: until ?? now + ACCOUNT_OVERALL.minutes * MIN,
        known,
      });
    }
    if (attempt.address < s.address.attempts) return;
    const ttl = s.address.minutes ? s.address.minutes * MIN : null;
    // Only one request creates the block, also when several arrive at once.
    if (
      !(await this.store.short.claim(
        this.kinds.addressBlock,
        a,
        ttl,
        this.entries.addressBlock.write({ since: now, attempts: attempt.address, email: e }),
      ))
    ) {
      return;
    }
    await this.store.short.delete(this.kinds.address, a);
    await this.record("guard.block", null, a, { kind: "address", attempts: attempt.address });
    await this.begun({
      kind: "address",
      email: null,
      address: a,
      attempts: attempt.address,
      until: ttl === null ? null : now + ttl,
      known: false,
    });
  }

  /** Counts a failed attempt that was not counted before its check; never throws `Blocked`. */
  private async count(email: string, address: string): Promise<Attempt> {
    const s = await this.settings();
    if (this.excepted(address)) return { pair: 0, address: 0, overall: 0, excepted: true };
    const { pair, byAddress } = await this.countAddress(email, address, s);
    const overall = await this.countOverall(email);
    return { pair: pair.count, address: byAddress.count, overall: overall.count, excepted: false };
  }

  private async countAddress(email: string, address: string, s: GuardSettings) {
    const a = addressKey(address);
    const pair = await this.store.short.count(
      this.kinds.pair,
      `${a}|${normalizeEmail(email)}`,
      s.account.minutes * MIN,
      { sliding: true },
    );
    const window = (s.address.minutes || 60) * MIN;
    return { pair, byAddress: await this.store.short.count(this.kinds.address, a, window) };
  }

  private async countOverall(email: string): Promise<{ count: number; until: number | null }> {
    const e = normalizeEmail(email);
    if (!e) return { count: 0, until: null };
    return this.store.short.count(this.kinds.overall, e, ACCOUNT_OVERALL.minutes * MIN);
  }

  /** All blocks that apply now: per account, per e-mail and address, per address. */
  async active(): Promise<ActiveBlock[]> {
    const s = await this.settings();
    const since = new Map(
      (await this.store.short.list(this.kinds.overallSince)).map((x) => [
        x.key,
        this.entries.overallSince.read(x.value),
      ]),
    );
    const account: ActiveBlock[] = (await this.store.short.list(this.kinds.overall))
      .filter((x) => x.count >= ACCOUNT_OVERALL.attempts)
      .map((x) => ({
        kind: "account",
        email: x.key,
        address: null,
        attempts: x.count,
        since: since.get(x.key) ?? null,
        until: x.until,
      }));
    const pair: ActiveBlock[] = (await this.store.short.list(this.kinds.pair))
      .filter((x) => x.count >= s.account.attempts && x.until !== null)
      .map((x) => {
        const i = x.key.indexOf("|");
        return {
          kind: "pair",
          email: x.key.slice(i + 1),
          address: x.key.slice(0, i),
          attempts: x.count,
          since: x.until! - s.account.minutes * MIN,
          until: x.until,
        };
      });
    const address: ActiveBlock[] = (await this.store.short.list(this.kinds.addressBlock)).map(
      (x) => {
        const { since, attempts } = this.entries.addressBlock.read(x.value);
        return {
          kind: "address",
          email: null,
          address: x.key,
          attempts,
          since,
          until: x.until,
        };
      },
    );
    const bySince = (a: ActiveBlock, b: ActiveBlock) => (a.since ?? 0) - (b.since ?? 0);
    return [...account.sort(bySince), ...pair.sort(bySince), ...address.sort(bySince)];
  }

  /** Lifts the block of an address, with its counters and its per-pair blocks. */
  async unlockAddress(address: string, by: string | null): Promise<boolean> {
    const a = addressKey(address);
    const was = (await this.store.short.delete(this.kinds.addressBlock, a)) > 0;
    await this.store.short.delete(this.kinds.address, a);
    const pairs = await this.store.short.delete(this.kinds.pair, `${a}|`, { prefix: true });
    if (was || pairs) await this.record("guard.unlock", null, a, { kind: "address", by });
    return was || pairs > 0;
  }

  /** Lifts the per-account block and all per-pair blocks of an e-mail address. */
  async unlockAccount(email: string, by: string | null): Promise<boolean> {
    const e = normalizeEmail(email);
    if (!e) return false;
    let n = await this.store.short.delete(this.kinds.overall, e);
    await this.store.short.delete(this.kinds.overallSince, e);
    for (const x of await this.store.short.list(this.kinds.pair)) {
      if (x.key.slice(x.key.indexOf("|") + 1) === e)
        n += await this.store.short.delete(this.kinds.pair, x.key);
    }
    if (n) await this.record("guard.unlock", e, null, { kind: "account", by });
    return n > 0;
  }

  /** Lifts the block of one e-mail address at one address; the per-account block stays. */
  async unlockPair(email: string, address: string, by: string | null): Promise<boolean> {
    const a = addressKey(address);
    const e = normalizeEmail(email);
    if (!e || !a) return false;
    const was = (await this.store.short.delete(this.kinds.pair, `${a}|${e}`)) > 0;
    if (was) await this.record("guard.unlock", e, a, { kind: "pair", by });
    return was;
  }

  /**
   * The daily digest: at most once a day, about the blocks before `today` (YYYY-MM-DD in the app's time zone).
   * Returns the reports once and forgets them; null when there is nothing or the digest is off or already sent.
   */
  async dailyDigest(today: string): Promise<Report[] | null> {
    const s = await this.settings();
    if (!s.dailyDigest) return null;
    const due = (await this.store.short.list(this.kinds.report))
      .map((x) => ({ key: x.key, report: this.entries.report.read(x.value) }))
      .filter((x) => x.report.day < today);
    if (!due.length) return null;
    // Only one process sends the digest of a day.
    if (!(await this.store.short.claim(DIGEST, today, 2 * DAY))) return null;
    for (const x of due) await this.store.short.delete(this.kinds.report, x.key);
    return due.map((x) => x.report);
  }

  /** A block began: remembered for the digest, reported to the app. Unknown accounts are not in the digest. */
  private async begun(e: BlockEvent): Promise<void> {
    if (e.email === null)
      await this.remember({ kind: "address", who: e.address, attempts: e.attempts });
    else if (e.known) await this.remember({ kind: "account", who: e.email, attempts: e.attempts });
    await this.events.blocked?.(e);
    if (e.email !== null && e.known) await this.notify(e.email, e.address, e.attempts);
  }

  private async notify(email: string, address: string, attempts: number): Promise<void> {
    const s = await this.settings();
    if (!s.notifyAccountBlock || !this.events.accountBlocked) return;
    if (!(await this.store.short.claim(NOTIFIED, `${this.day(this.clock())}|${email}`, 2 * DAY)))
      return;
    await this.events.accountBlocked({
      email,
      address: shortenAddress(address.replace(/\/64$/, "")),
      attempts,
    });
  }

  /** Every block is remembered for the digest, each in its own entry so two processes never overwrite a list. */
  private async remember(r: Omit<Report, "day">): Promise<void> {
    const now = this.clock();
    const day = this.day(now);
    await this.store.short.set(
      this.kinds.report,
      `${day}|${String(now).padStart(15, "0")}|${randomUUID()}`,
      this.entries.report.write({ day, ...r }),
      now + REPORT_DAYS * DAY,
    );
  }

  private excepted(address: string): boolean {
    if (this.options.seen && !this.options.seen(address)) return false;
    const a = withoutMapping(address);
    const family = isIP(a);
    return family !== 0 && this.exceptionList.check(a, family === 6 ? "ipv6" : "ipv4");
  }

  private minutesUntil(until: number | null): number {
    return Math.max(
      1,
      Math.ceil(((until ?? this.clock() + ACCOUNT_OVERALL.minutes * MIN) - this.clock()) / MIN),
    );
  }

  private async record(
    action: string,
    email: string | null,
    address: string | null,
    details: Record<string, unknown>,
  ) {
    const account = email ? await this.store.accounts.findByEmail(email) : null;
    await this.log.record({
      actor: (details.by as string | null | undefined) ?? null,
      via: details.by ? "session" : "system",
      viaId: null,
      action,
      target: account?.id ?? null,
      result: "ok",
      details: {
        ...details,
        ...(address
          ? { address: address.endsWith("/64") ? address : shortenAddress(address) }
          : {}),
        // An e-mail address without an account is not logged (Ablago: only known accounts appear).
        ...(account ? { email } : {}),
      },
    });
  }
}

/** Day in UTC; apps that report in another time zone pass their own `today` to `dailyDigest`. */
function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Without the zone (`%eth0`) and without the IPv4-mapped prefix `::ffff:`; no regular expression on the input. */
const withoutMapping = (ip: string) => {
  const zone = ip.indexOf("%");
  const a = zone === -1 ? ip : ip.slice(0, zone);
  const v4 = a.slice(7);
  return a.slice(0, 7).toLowerCase() === "::ffff:" && isIPv4(v4) ? v4 : a;
};

/** IPv4 as it is, IPv6 per /64 (a connection usually gets a whole /64). */
export function addressKey(ip: string): string {
  const a = withoutMapping(ip);
  if (a.endsWith("/64")) return a;
  return ipv6Net64(a) ?? a;
}

/** The first 64 bits of an IPv6 address as `a:b:c:d::/64`, otherwise null. */
export function ipv6Net64(ip: string): string | null {
  if (isIP(ip) !== 6) return null;
  const [head = "", tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  // An embedded IPv4 at the end counts as two groups; it never touches the first 64 bits.
  const width = (g: string[]) => g.reduce((n, x) => n + (x.includes(".") ? 2 : 1), 0);
  const groups = ip.includes("::")
    ? [...h, ...Array<string>(8 - width(h) - width(t)).fill("0"), ...t]
    : h;
  return `${groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(":")}::/64`;
}

/** Checks exceptions: single addresses or networks such as 192.168.0.0/16; at most 50. */
export function checkExceptions(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : String(input ?? "").split(/[\s,;]+/);
  const list = raw.map((x) => String(x).trim()).filter(Boolean);
  const bad = list.filter((x) => {
    const [ip = "", prefix, ...rest] = x.split("/");
    const family = isIP(ip);
    // Digits only: `Number("")` is 0, and a network /0 would be everyone.
    return (
      !family ||
      rest.length > 0 ||
      (prefix !== undefined &&
        !(/^\d{1,3}$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)))
    );
  });
  if (bad.length) throw new Refused("invalid", `exceptions: ${bad.join(", ")}`);
  return list.slice(0, 50);
}

function blockList(exceptions: string[]): BlockList {
  const list = new BlockList();
  for (const x of exceptions) {
    const [ip = "", prefix] = x.split("/");
    const type = isIP(ip) === 6 ? "ipv6" : "ipv4";
    if (prefix) list.addSubnet(ip, Number(prefix), type);
    else list.addAddress(ip, type);
  }
  return list;
}

export function checkSettings(input: unknown, before: GuardSettings): GuardSettings {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const limit = (raw: unknown, old: Limit, name: string, permanentAllowed: boolean): Limit => {
    const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const attempts = v.attempts === undefined ? old.attempts : Math.round(Number(v.attempts));
    const minutes = v.minutes === undefined ? old.minutes : Math.round(Number(v.minutes));
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > 1000)
      throw new Refused("invalid", `${name}.attempts`);
    if (!Number.isInteger(minutes) || minutes < (permanentAllowed ? 0 : 1) || minutes > 525_600) {
      throw new Refused("invalid", `${name}.minutes`);
    }
    return { attempts, minutes };
  };
  const flag = (v: unknown, old: boolean) => (v === undefined ? old : v === true);
  return {
    account: limit(o.account, before.account, "account", false),
    address: limit(o.address, before.address, "address", true),
    exceptions: o.exceptions === undefined ? before.exceptions : checkExceptions(o.exceptions),
    dailyDigest: flag(o.dailyDigest, before.dailyDigest),
    notifyAccountBlock: flag(o.notifyAccountBlock, before.notifyAccountBlock),
  };
}

/** Does `after` weaken the protection? More attempts, shorter blocks (0 = longest), a new exception, a notice off. */
export function weaker(before: GuardSettings, after: GuardSettings): boolean {
  const length = (m: number) => (m === 0 ? Infinity : m);
  const looser = (a: Limit, b: Limit) =>
    b.attempts > a.attempts || length(b.minutes) < length(a.minutes);
  const known = new Set(before.exceptions);
  return (
    looser(before.account, after.account) ||
    looser(before.address, after.address) ||
    after.exceptions.some((x) => !known.has(x)) ||
    (before.dailyDigest && !after.dailyDigest) ||
    (before.notifyAccountBlock && !after.notifyAccountBlock)
  );
}

function summary(s: GuardSettings) {
  return {
    account: `${s.account.attempts}x/${s.account.minutes}min`,
    address: `${s.address.attempts}x/${s.address.minutes || "until unlocked"}`,
    exceptions: s.exceptions.length,
    dailyDigest: s.dailyDigest,
    notifyAccountBlock: s.notifyAccountBlock,
  };
}
