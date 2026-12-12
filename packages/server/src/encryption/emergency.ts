// From Ablago (motom001/dms), server/src/notfall/notfallcode.ts.
import { type Actor, isAdmin } from "../accounts/accounts.js";
import { type Gateways, type ProxyTrust, isPrivate, ownGateways } from "../http/address.js";
import { addressKey } from "../signin/guard.js";
import { MIN_LENGTH, passwordProblem } from "../signin/password-policy.js";
import type { SecondFactor } from "../signin/second-factor.js";
import { shortenAddress } from "../signin/sessions.js";
import type { PasswordSignIn } from "../signin/signin.js";
import type { ShortState, Store } from "../store/types.js";
import { type Encryption, EncryptionError } from "./encryption.js";
import { type Clock, ENCRYPTION_KEYS, type EventLog, type Settings } from "./ports.js";

/** After every wrong code the input is blocked this long, per address range (IPv4 single, IPv6 per /64). */
export const EMERGENCY_WAIT_SECONDS = 30;
/** Report bundled from this many wrong codes in an hour, at most once an hour. */
export const EMERGENCY_REPORT_FAILURES = 5;
const HOUR = 60 * 60_000;
/** One check at a time per range; the claim ends by itself if a process stops in the middle. */
const BUSY_MS = 60_000;
const USED_MAX = 20;
const WAIT = "encryption.emergency.wait";
const BUSY = "encryption.emergency.busy";
const FAILURES = "encryption.emergency.failures";
const REPORTED = "encryption.emergency.reported";
const REDEEM = "encryption.emergency.redeem";

/** An account that can be chosen with the emergency code: an active admin. */
export interface EmergencyAccount {
  id: string;
  name: string;
  email: string;
}

/** What the emergency code may do with accounts. */
export interface EmergencyAccounts {
  /** Active admins. */
  admins(): Promise<EmergencyAccount[]>;
  /** Sets the password, ends all sessions of the account and resets its second factor. */
  reset(accountId: string, password: string): Promise<void>;
}

/**
 * `EmergencyAccounts` from the package's own parts, through their exported APIs (as the RESCUE file does, #18):
 * `PasswordSignIn.setPassword`, `SessionRepo.deleteByAccount` and `SecondFactor.remove`, each as the emergency
 * access (`via: "rescue"`).
 */
export function emergencyAccounts(parts: {
  store: Pick<Store, "accounts" | "sessions">;
  passwords: PasswordSignIn;
  secondFactor: SecondFactor;
}): EmergencyAccounts {
  const actor: Actor = { account: null, via: "rescue", viaId: null };
  return {
    async admins() {
      return (await parts.store.accounts.list())
        .filter((a) => a.role === "admin" && !a.locked)
        .map((a) => ({ id: a.id, name: a.name, email: a.email }));
    },
    async reset(accountId, password) {
      await parts.passwords.setPassword(actor, accountId, password);
      await parts.store.sessions.deleteByAccount(accountId);
      await parts.secondFactor.remove(actor, accountId);
    },
  };
}

/** Told to the app before anything changes ("used") and bundled for many wrong codes ("failures"). */
export interface EmergencyEvent {
  kind: "used" | "failures";
  at: number;
  /** Shortened client address. */
  address: string;
  account?: EmergencyAccount;
  failures?: number;
}

export interface EmergencySetting {
  internet: boolean;
  by: string | null;
  at: number | null;
}

export interface EmergencyUse {
  accountId: string;
  name: string;
  at: number;
}

export interface EmergencyOptions {
  encryption: Encryption;
  settings: Settings;
  accounts: EmergencyAccounts;
  /** Short-lived state shared by all processes (`store.short`): waiting time, claims, counts. */
  short: Pick<ShortState, "get" | "set" | "claim" | "delete" | "count">;
  /** Whom the server believes about forwarded addresses (`parseTrust(TRUST_PROXY)`); default nobody. */
  trust?: ProxyTrust;
  gateways?: Gateways;
  clock?: Clock;
  log?: EventLog;
  /**
   * Tell the admins and the account's address, for example by e-mail – called **before** the account changes.
   * A failure here is logged and does not stop the emergency access.
   */
  notify?: (event: EmergencyEvent) => Promise<void>;
}

const FORWARDED = ["x-forwarded-for", "forwarded", "x-real-ip"];

/**
 * Does the request come from the home network? `address` is the client address after the proxy rules
 * (`RequestInfo.address`, `clientAddress`). Stricter than that address alone, as in Ablago: when a request carries
 * proxy headers while no proxy is trusted (or everyone is), it does not count – behind a reverse proxy every
 * request would otherwise seem to come from the home network. A gateway of an own network (Docker) never counts.
 */
export function isHomeNetwork(
  request: Request,
  address: string,
  trust: ProxyTrust | undefined,
  gateways: Gateways = ownGateways,
): boolean {
  const forwarded = FORWARDED.filter((h) => !!request.headers.get(h)?.trim());
  if (forwarded.length) {
    if (trust === undefined || typeof trust === "boolean") return false;
    if (!forwarded.includes("x-forwarded-for")) return false;
  }
  return isPrivate(address) && !gateways.has(address);
}

/**
 * The emergency code from the emergency sheet (#71, Ablago #815): locked out, get back in at `/emergency` without
 * files on the server (the RESCUE file, #18, stays as the second way). Enter the code → only then the admins to
 * choose from → set a new password; the account's sessions end and its second factor is reset.
 *
 * - From the home network only, unless an admin allows the internet.
 * - The code is stored only as a hash and compared in constant time; it works once.
 * - Every wrong code blocks the input for 30 seconds – per address range, so nobody locks others out.
 * - The admins are told before anything changes; many wrong codes are reported bundled.
 */
export class EmergencyAccess {
  private readonly clock: Clock;

  constructor(private readonly options: EmergencyOptions) {
    this.clock = options.clock ?? Date.now;
  }

  async setting(): Promise<EmergencySetting> {
    const s = await this.options.settings.get<Partial<EmergencySetting>>(ENCRYPTION_KEYS.emergency);
    return { internet: s?.internet === true, by: s?.by ?? null, at: s?.at ?? null };
  }

  /** "Allow the emergency code from the internet" – admins only (setting under sign-in protection). */
  async setInternet(actor: Actor, internet: boolean): Promise<EmergencySetting> {
    if (!isAdmin(actor)) throw new EncryptionError(403, "adminsOnly");
    const before = await this.setting();
    if (before.internet === internet) return before;
    const after: EmergencySetting = {
      internet,
      by: actor.account?.name ?? null,
      at: this.clock(),
    };
    await this.options.settings.set(ENCRYPTION_KEYS.emergency, after);
    await this.record("encryption.emergency.internet", actor.account?.id ?? null, { internet });
    return after;
  }

  /** May the emergency code be used from here? */
  async allowed(request: Request, address: string): Promise<boolean> {
    return (
      isHomeNetwork(request, address, this.options.trust, this.options.gateways) ||
      (await this.setting()).internet
    );
  }

  /** Seconds this address range still has to wait; 0 = may enter. */
  async wait(address: string): Promise<number> {
    const entry = await this.options.short.get(WAIT, addressKey(address));
    if (!entry?.until) return 0;
    return Math.max(1, Math.ceil((entry.until - this.clock()) / 1000));
  }

  /** Uses of the emergency code, newest last. */
  async uses(): Promise<EmergencyUse[]> {
    return (await this.options.settings.get<EmergencyUse[]>(ENCRYPTION_KEYS.emergencyUsed)) ?? [];
  }

  /** Step 1: check the code. Only then – never before – the admins to choose from. */
  async check(request: Request, address: string, code: unknown): Promise<EmergencyAccount[]> {
    const free = await this.before(request, address);
    try {
      if (!(await this.options.encryption.emergencyCodeFits(code)))
        return await this.wrong(address);
      await this.record("encryption.emergency.check", null, { address: shortenAddress(address) });
      return await this.options.accounts.admins();
    } finally {
      await free();
    }
  }

  /**
   * Step 2: check the code again, tell the admins, then set the password, end the sessions and reset the second
   * factor. The code stops working. Returns the account.
   */
  async redeem(
    request: Request,
    address: string,
    input: { code: unknown; account: unknown; password: unknown },
  ): Promise<EmergencyAccount> {
    const free = await this.before(request, address);
    try {
      const { encryption, accounts, short } = this.options;
      if (!(await encryption.emergencyCodeFits(input.code))) return await this.wrong(address);
      const account = (await accounts.admins()).find((a) => a.id === input.account);
      if (!account) throw new EncryptionError(404, "emergencyAccountWrong");
      const password = typeof input.password === "string" ? input.password : "";
      // Password rules before the notice: a weak password should not send mail.
      const problem = passwordProblem(password, account.email);
      if (problem) throw new EncryptionError(400, "emergencyWeak", { min: MIN_LENGTH });
      if (!(await short.claim(REDEEM, "code", BUSY_MS)))
        throw new EncryptionError(409, "emergencyUsed");
      try {
        const at = this.clock();
        await this.tell({ kind: "used", at, address: shortenAddress(address), account });
        await accounts.reset(account.id, password);
        await encryption.emergencyCodeUsed();
        const uses = await this.uses();
        uses.push({ accountId: account.id, name: account.name, at });
        await this.options.settings.set(ENCRYPTION_KEYS.emergencyUsed, uses.slice(-USED_MAX));
        await this.record("encryption.emergency.used", null, {
          account: account.id,
          address: shortenAddress(address),
        });
        return account;
      } finally {
        await short.delete(REDEEM, "code");
      }
    } finally {
      await free();
    }
  }

  /** Allowed from here, not waiting, one check at a time per range. Returns the release of the claim. */
  private async before(request: Request, address: string): Promise<() => Promise<void>> {
    if (!(await this.allowed(request, address))) throw new EncryptionError(403, "emergencyHome");
    const range = addressKey(address);
    const seconds = await this.wait(address);
    if (seconds) throw new EncryptionError(429, "emergencyWait", { seconds });
    if (!(await this.options.short.claim(BUSY, range, BUSY_MS)))
      throw new EncryptionError(429, "emergencyWait", { seconds: EMERGENCY_WAIT_SECONDS });
    let done = false;
    return async () => {
      if (done) return;
      done = true;
      await this.options.short.delete(BUSY, range).catch(() => 0);
    };
  }

  /** Wrong code: 30 s for the range, log, bundled report. */
  private async wrong(address: string): Promise<never> {
    const { short } = this.options;
    const now = this.clock();
    await short.set(WAIT, addressKey(address), null, now + EMERGENCY_WAIT_SECONDS * 1000);
    await this.record("encryption.emergency.wrong", null, { address: shortenAddress(address) });
    const { count } = await short.count(FAILURES, "all", HOUR);
    if (count >= EMERGENCY_REPORT_FAILURES && (await short.claim(REPORTED, "all", HOUR)))
      await this.tell({
        kind: "failures",
        at: now,
        address: shortenAddress(address),
        failures: count,
      });
    throw new EncryptionError(403, "emergencyWrong", { seconds: EMERGENCY_WAIT_SECONDS });
  }

  private async tell(event: EmergencyEvent): Promise<void> {
    if (!this.options.notify) return;
    try {
      await this.options.notify(event);
    } catch (error) {
      await this.record("encryption.emergency.notify", null, {
        result: "failed",
        error: String(error).slice(0, 300),
      });
    }
  }

  private async record(action: string, actor: string | null, details: Record<string, unknown>) {
    try {
      await this.options.log?.record({ action, actor, details });
    } catch {
      // the log must not stop the emergency access
    }
  }
}
