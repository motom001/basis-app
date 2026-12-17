import { randomUUID } from "node:crypto";
import { BlockList, isIP, isIPv4 } from "node:net";
import type { Clock } from "../clock.js";
import { Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { Store } from "../store/types.js";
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

/** Too many failed attempts: answer 429 with the minutes until the block ends (null = until unlocked). */
export class Blocked extends Refused {
  constructor(public readonly minutes: number | null) {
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
const PAIR = "guard-pair";
const OVERALL = "guard-overall";
const OVERALL_SINCE = "guard-overall-since";
const ADDRESS_COUNT = "guard-address";
const ADDRESS_BLOCK = "guard-address-block";
const REPORT = "guard-report";
const DIGEST = "guard-digest";
const NOTIFIED = "guard-notified";
const REPORT_DAYS = 14;
const SETTINGS_TTL_MS = 10_000;

export interface GuardEvents {
  /** An existing account was blocked (at most once a day per account). The app sends a mail or message. */
  accountBlocked?(e: { email: string; address: string; attempts: number }): Promise<void>;
}

export class SignInGuard {
  private loadedAt = 0;
  private settingsCache: GuardSettings = GUARD_DEFAULTS;
  private exceptionList = blockList([]);

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly events: GuardEvents = {},
  ) {}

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

  /** Throws `Blocked` when the address or the account is blocked. Does not count. */
  async check(email: string, address: string): Promise<void> {
    const s = await this.settings();
    const a = addressKey(address);
    if (this.excepted(address)) return;
    const block = await this.store.short.get(ADDRESS_BLOCK, a);
    if (block) throw new Blocked(block.until === null ? null : this.minutesUntil(block.until));
    const e = normalizeEmail(email);
    const pair = await this.store.short.get(PAIR, `${a}|${e}`);
    if (pair && pair.count >= s.account.attempts && pair.until !== null)
      throw new Blocked(this.minutesUntil(pair.until));
    const overall = e ? await this.store.short.get(OVERALL, e) : null;
    if (overall && overall.count >= ACCOUNT_OVERALL.attempts)
      throw new Blocked(this.minutesUntil(overall.until));
  }

  /** Before checking a password or code: counts the attempt as failed, atomically. Throws `Blocked`. */
  async attempt(email: string, address: string): Promise<Attempt> {
    await this.check(email, address);
    const s = await this.settings();
    if (this.excepted(address)) return { pair: 0, address: 0, overall: 0, excepted: true };
    const a = addressKey(address);
    const e = normalizeEmail(email);
    const pair = await this.store.short.count(PAIR, `${a}|${e}`, s.account.minutes * MIN, {
      sliding: true,
    });
    const byAddress = await this.store.short.count(
      ADDRESS_COUNT,
      a,
      (s.address.minutes || 60) * MIN,
    );
    if (pair.count > s.account.attempts) throw new Blocked(this.minutesUntil(pair.until));
    if (byAddress.count > s.address.attempts) throw new Blocked(s.address.minutes || null);
    const overall = e
      ? await this.store.short.count(OVERALL, e, ACCOUNT_OVERALL.minutes * MIN)
      : { count: 0, until: null };
    if (overall.count > ACCOUNT_OVERALL.attempts)
      throw new Blocked(this.minutesUntil(overall.until));
    return { pair: pair.count, address: byAddress.count, overall: overall.count, excepted: false };
  }

  /**
   * After a correct sign-in: clears the counters of this pair and address. The per-account counter stays
   * (otherwise each own sign-in would reset an attacker's count); only this attempt is taken back.
   */
  async success(email: string, address: string, attempt: Attempt): Promise<void> {
    if (attempt.excepted) return;
    const a = addressKey(address);
    const e = normalizeEmail(email);
    await this.store.short.delete(PAIR, `${a}|${e}`);
    await this.store.short.delete(ADDRESS_COUNT, a);
    if (e && attempt.overall) await this.store.short.add(OVERALL, e, -1);
  }

  /** Takes back an attempt that was never checked (for example: the password queue was full, 503). */
  async undo(email: string, address: string, attempt: Attempt): Promise<void> {
    if (attempt.excepted) return;
    const a = addressKey(address);
    const e = normalizeEmail(email);
    await this.store.short.add(PAIR, `${a}|${e}`, -1);
    await this.store.short.add(ADDRESS_COUNT, a, -1);
    if (e && attempt.overall) await this.store.short.add(OVERALL, e, -1);
  }

  /** After a wrong password or code: blocks when a limit is reached. `known`: the e-mail belongs to an account. */
  async failure(email: string, address: string, known: boolean, attempt: Attempt): Promise<void> {
    if (attempt.excepted) return;
    const s = await this.settings();
    const a = addressKey(address);
    const e = normalizeEmail(email);
    if (attempt.pair === s.account.attempts) {
      await this.record("guard.block", e, a, { kind: "pair", attempts: attempt.pair });
      if (known) await this.accountBlocked(e, a, attempt.pair);
    }
    if (e && attempt.overall === ACCOUNT_OVERALL.attempts) {
      await this.store.short.set(
        OVERALL_SINCE,
        e,
        this.clock(),
        this.clock() + ACCOUNT_OVERALL.minutes * MIN,
      );
      await this.record("guard.block", e, null, { kind: "account", attempts: attempt.overall });
      if (known) await this.accountBlocked(e, a, attempt.overall);
    }
    if (attempt.address < s.address.attempts) return;
    const ttl = s.address.minutes ? s.address.minutes * MIN : null;
    // Only one request creates the block, also when several arrive at once.
    if (
      !(await this.store.short.claim(ADDRESS_BLOCK, a, ttl, {
        since: this.clock(),
        attempts: attempt.address,
      }))
    ) {
      return;
    }
    await this.store.short.delete(ADDRESS_COUNT, a);
    await this.record("guard.block", null, a, { kind: "address", attempts: attempt.address });
    await this.remember({ kind: "address", who: a, attempts: attempt.address });
  }

  /** All blocks that apply now: per account, per e-mail and address, per address. */
  async active(): Promise<ActiveBlock[]> {
    const s = await this.settings();
    const since = new Map(
      (await this.store.short.list(OVERALL_SINCE)).map((x) => [x.key, Number(x.value)]),
    );
    const account: ActiveBlock[] = (await this.store.short.list(OVERALL))
      .filter((x) => x.count >= ACCOUNT_OVERALL.attempts)
      .map((x) => ({
        kind: "account",
        email: x.key,
        address: null,
        attempts: x.count,
        since: since.get(x.key) ?? null,
        until: x.until,
      }));
    const pair: ActiveBlock[] = (await this.store.short.list(PAIR))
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
    const address: ActiveBlock[] = (await this.store.short.list(ADDRESS_BLOCK)).map((x) => {
      const v = (x.value ?? {}) as { since?: number; attempts?: number };
      return {
        kind: "address",
        email: null,
        address: x.key,
        attempts: v.attempts ?? null,
        since: v.since ?? null,
        until: x.until,
      };
    });
    const bySince = (a: ActiveBlock, b: ActiveBlock) => (a.since ?? 0) - (b.since ?? 0);
    return [...account.sort(bySince), ...pair.sort(bySince), ...address.sort(bySince)];
  }

  /** Lifts the block of an address, with its counters and its per-pair blocks. */
  async unlockAddress(address: string, by: string | null): Promise<boolean> {
    const a = addressKey(address);
    const was = (await this.store.short.delete(ADDRESS_BLOCK, a)) > 0;
    await this.store.short.delete(ADDRESS_COUNT, a);
    const pairs = await this.store.short.delete(PAIR, `${a}|`, { prefix: true });
    if (was || pairs) await this.record("guard.unlock", null, a, { kind: "address", by });
    return was || pairs > 0;
  }

  /** Lifts the per-account block and all per-pair blocks of an e-mail address. */
  async unlockAccount(email: string, by: string | null): Promise<boolean> {
    const e = normalizeEmail(email);
    if (!e) return false;
    let n = await this.store.short.delete(OVERALL, e);
    await this.store.short.delete(OVERALL_SINCE, e);
    for (const x of await this.store.short.list(PAIR)) {
      if (x.key.slice(x.key.indexOf("|") + 1) === e)
        n += await this.store.short.delete(PAIR, x.key);
    }
    if (n) await this.record("guard.unlock", e, null, { kind: "account", by });
    return n > 0;
  }

  /**
   * The daily digest: at most once a day, about the blocks before `today` (YYYY-MM-DD in the app's time zone).
   * Returns the reports once and forgets them; null when there is nothing or the digest is off or already sent.
   */
  async dailyDigest(today: string): Promise<Report[] | null> {
    const s = await this.settings();
    if (!s.dailyDigest) return null;
    const due = (await this.store.short.list(REPORT)).filter(
      (x) => (x.value as Report).day < today,
    );
    if (!due.length) return null;
    // Only one process sends the digest of a day.
    if (!(await this.store.short.claim(DIGEST, today, 2 * DAY))) return null;
    for (const x of due) await this.store.short.delete(REPORT, x.key);
    return due.map((x) => x.value as Report);
  }

  private async accountBlocked(email: string, address: string, attempts: number): Promise<void> {
    await this.remember({ kind: "account", who: email, attempts });
    const s = await this.settings();
    if (!s.notifyAccountBlock || !this.events.accountBlocked) return;
    if (!(await this.store.short.claim(NOTIFIED, `${dayOf(this.clock())}|${email}`, 2 * DAY)))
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
    const day = dayOf(now);
    await this.store.short.set(
      REPORT,
      `${day}|${String(now).padStart(15, "0")}|${randomUUID()}`,
      { day, ...r },
      now + REPORT_DAYS * DAY,
    );
  }

  private excepted(address: string): boolean {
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
    const [ip = "", prefix] = x.split("/");
    const family = isIP(ip);
    return (
      !family ||
      (prefix !== undefined &&
        !(
          Number.isInteger(Number(prefix)) &&
          Number(prefix) >= 0 &&
          Number(prefix) <= (family === 4 ? 32 : 128)
        ))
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
    if (prefix !== undefined) list.addSubnet(ip, Number(prefix), type);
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
