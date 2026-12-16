// From Ablago (motom001/dms), server/src/anmeldung/passkeys.ts.
import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import {
  type Actor,
  endFreshness,
  isAdmin,
  refuseSignedInAs,
  requireFresh,
} from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused, type RefusalCode } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newId, newToken } from "../secrets.js";
import type { PasskeyAnswer, PasskeyPurpose, PasskeyStep, SignInStep } from "../signin/flow.js";
import { type SignInGuard, addressKey } from "../signin/guard.js";
import type {
  Requirement,
  RequirementGroup,
  RequirementState,
  SecondFactor,
} from "../signin/second-factor.js";
import { type RequestContext, type Sessions, shortenAddress } from "../signin/sessions.js";
import { type Account, type Store, StoreConflict, type StoredPasskey } from "../store/types.js";
import { type RelyingParty, relyingParty } from "./relying-party.js";

/**
 * Passkeys (#44, WebAuthn): sign in with fingerprint, face or the device's PIN — as a way of its own, as the
 * second factor and for the fresh sign-in before sensitive actions. The cryptography (CBOR, COSE keys,
 * signatures) is checked by `@simplewebauthn/server`; this class holds what Ablago decided around it:
 *
 * - **Bound to the address.** RP id and expected origin come from the fixed public address (`publicUrl`), else
 *   from the address of the request. Only over HTTPS with a name (no IP address), or on `localhost`. Each
 *   passkey keeps its RP id; when the address changes, existing passkeys simply do not fit any more.
 * - **Challenges once and short** (five minutes) in the shared short-lived state, so that several processes
 *   work together and `take` redeems a challenge exactly once, also under concurrent requests.
 * - **User verification** (PIN, biometrics) is always required; touching a key alone is not enough.
 * - **Counter.** A passkey whose counter does not rise may be a copy: refused, with a warning in the log. The
 *   counter is stored only by compare-and-set, so two processes never turn it back.
 * - **Stored** in the store's `passkeys` table: public keys only, nothing secret.
 * - **Requirement per role** (optional / for admins / for everyone) only with a fixed HTTPS public address;
 *   every decision about it uses that address, never the one of the request — otherwise an IP address or a
 *   second name would get around it.
 * - **Log** with account and passkey name only: no credential ids, keys or challenges.
 */

/** At most this many passkeys per person (phone, computer, security key …). */
export const PASSKEYS_MAX = 20;
/** Length of a passkey's name. */
export const PASSKEY_NAME_MAX = 60;
/** Largest answer of a device that is looked at. */
export const PASSKEY_ANSWER_MAX = 16 * 1024;
/** How long a challenge is valid. */
export const PASSKEY_CHALLENGE_MS = 5 * 60_000;
/** Open challenges (sign-in without e-mail address) per address (IPv6: per /64) in five minutes. */
export const PASSKEY_OPEN_PER_ADDRESS = 20;
/** Emergency brake for open challenges of everyone together in five minutes. */
export const PASSKEY_OPEN_TOTAL = 20_000;

export const PASSKEY_CHALLENGE_PREFIX = "bas_pk_";

const NEW = "passkeys.new";
/** Challenges for a known account (second step, fresh sign-in). */
const BOUND = "passkeys.bound";
/** Challenges for signing in without an e-mail address: open to anyone, therefore limited. */
const OPEN = "passkeys.open";
const PER_ADDRESS = "passkeys.per-address";
const OPEN_TOTAL = "passkeys.open-total";
const SETTING = "passkeys.required";
const SETTING_SINCE = "passkeys.required-since";

/** Why a passkey action was refused; routes turn it into a sentence (`texts.ts`, `error.<reason>`). */
export type PasskeyReason =
  | "off"
  | "https"
  | "too-many"
  | "too-large"
  | "expired"
  | "invalid"
  | "duplicate"
  | "unknown"
  | "busy"
  | "busy-address"
  | "none-here"
  | "wrong"
  | "last"
  | "last-second-factor"
  | "requirement-address"
  | "other-address";

export class PasskeyRefused extends Refused {
  constructor(
    code: RefusalCode,
    readonly reason: PasskeyReason,
    readonly values: Record<string, string | number> = {},
  ) {
    super(code, reason);
    this.name = "PasskeyRefused";
  }
}

/** Settings port; the store's `settings` fits. */
export interface PasskeySettings {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests. */
export function memorySettings(): PasskeySettings {
  const values = new Map<string, string>();
  return {
    async get<T>(key: string) {
      const v = values.get(key);
      return v === undefined ? null : (JSON.parse(v) as T);
    },
    async set(key, value) {
      values.set(key, JSON.stringify(value));
    },
  };
}

export interface PasskeyOptions {
  store: Store;
  log: AuditLog;
  clock?: Clock;
  /** Name the device shows when a passkey is made, usually the app's name. */
  name: string;
  /**
   * The fixed public address of the app (`https://app.example.org`), or null when there is none. Passkeys are
   * made and checked for it; without it for the address of the request. A requirement needs an https one.
   */
  publicUrl?: () => string | null;
  /** Where the requirement is kept; default the store's settings. Keys start with `passkeys.`. */
  settings?: PasskeySettings;
  /** The second factor: its requirement is fulfilled by a passkey too, and a code app keeps the last passkey removable. */
  secondFactor: SecondFactor;
  /** Sign-in protection: failed passkey sign-ins count like wrong passwords. */
  guard: SignInGuard;
  /** Starts the session after a passkey sign-in. */
  sessions: Sessions;
}

/** A passkey as pages show it. */
export interface PasskeyView {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  multiDevice: boolean;
  /** Works at the address of this request. */
  fits: boolean;
  /** The host it was made for. */
  rpId: string;
}

interface Challenge {
  challenge: string;
  rpId: string;
  origin: string;
  purpose: PasskeyPurpose;
  accountId: string | null;
  /** What the challenge is tied to, for example the hash of a pending sign-in. */
  bound: string | null;
}

/** A challenge for the device: send `challenge` back with the answer. */
export interface PasskeyChallenge {
  challenge: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

const ACTOR_SYSTEM: Actor = { account: null, via: "system", viaId: null };

/** A name without control characters, white space collapsed, shortened; empty = `fallback`. */
export function cleanPasskeyName(value: unknown, fallback: string): string {
  const raw = [...(typeof value === "string" ? value : "")]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("");
  const s = [...raw.replace(/\s+/gu, " ").trim()].slice(0, PASSKEY_NAME_MAX).join("");
  return s || fallback;
}

const size = (x: unknown) => {
  try {
    return JSON.stringify(x ?? null).length;
  } catch {
    return Infinity;
  }
};

const wrong = () => new PasskeyRefused("forbidden", "wrong");

export class Passkeys implements PasskeyStep {
  private readonly store: Store;
  private readonly log: AuditLog;
  private readonly clock: Clock;
  private readonly settings: PasskeySettings;

  constructor(private readonly options: PasskeyOptions) {
    this.store = options.store;
    this.log = options.log;
    this.clock = options.clock ?? systemClock;
    this.settings = options.settings ?? options.store.settings;
  }

  /**
   * Plugs passkeys into the sign-in: the flow asks for them as second step and for a fresh sign-in, and a passkey
   * for the fixed public address fulfils the second-factor requirement too.
   */
  attach(flow: { passkeys: PasskeyStep | null }): this {
    flow.passkeys = this;
    this.options.secondFactor.alternative = (accountId) => this.fulfils(accountId);
    return this;
  }

  /** The relying party for a request from `origin`; null = passkeys do not work here (no HTTPS). */
  rp(origin: string): RelyingParty | null {
    return relyingParty(this.options.publicUrl?.() ?? origin, this.options.name);
  }

  /** The relying party of the fixed HTTPS public address: the basis of every decision about a requirement. */
  requirementRp(): RelyingParty | null {
    return relyingParty(this.options.publicUrl?.(), this.options.name, true);
  }

  /** Passkeys of one's own account, or of anyone for an admin. */
  async list(actor: Actor, accountId: string, origin: string): Promise<PasskeyView[]> {
    refuseSignedInAs(actor);
    if (actor.account?.id !== accountId && !isAdmin(actor)) throw new Forbidden();
    const rp = this.rp(origin);
    return (await this.store.passkeys.listByAccount(accountId)).map((p) => view(p, rp));
  }

  /** Does the account have a passkey that works at this address? */
  async usable(accountId: string, origin: string): Promise<boolean> {
    const rp = this.rp(origin);
    if (!rp) return false;
    return (await this.store.passkeys.listByAccount(accountId)).some((p) => p.rpId === rp.rpId);
  }

  /** Does the account have a passkey for the fixed public address? Only such a passkey fulfils a requirement. */
  async fulfils(accountId: string): Promise<boolean> {
    const rp = this.requirementRp();
    if (!rp) return false;
    return (await this.store.passkeys.listByAccount(accountId)).some((p) => p.rpId === rp.rpId);
  }

  /* ---------- Adding ---------- */

  /** Step 1: options for `navigator.credentials.create()`. Own account, fresh sign-in; valid five minutes, once. */
  async beginRegistration(
    actor: Actor,
    origin: string,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const account = own(actor);
    requireFresh(actor);
    const rp = this.rpOrRefuse(origin);
    const existing = await this.store.passkeys.listByAccount(account.id);
    if (existing.length >= PASSKEYS_MAX)
      throw new PasskeyRefused("conflict", "too-many", { count: PASSKEYS_MAX });
    const options = await generateRegistrationOptions({
      rpName: rp.name,
      rpID: rp.rpId,
      userName: account.email,
      userDisplayName: account.name || account.email,
      // The account id (random, never the e-mail address): with it a sign-in without e-mail finds the account.
      userID: new TextEncoder().encode(account.id),
      attestationType: "none",
      excludeCredentials: existing
        .filter((p) => p.rpId === rp.rpId)
        .map((p) => ({ id: p.credentialId, transports: transports(p) })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    await this.store.short.set(
      NEW,
      account.id,
      { challenge: options.challenge, rpId: rp.rpId, origin: rp.origin },
      this.clock() + PASSKEY_CHALLENGE_MS,
    );
    return options;
  }

  /** Step 2: checks and stores the device's answer. The challenge is used up, also when it fails. */
  async finishRegistration(actor: Actor, response: unknown, name: unknown): Promise<PasskeyView> {
    const account = own(actor);
    if (size(response) > PASSKEY_ANSWER_MAX) throw new PasskeyRefused("invalid", "too-large");
    const h = (await this.store.short.take(NEW, account.id))?.value as
      { challenge: string; rpId: string; origin: string } | undefined;
    if (!h) throw new PasskeyRefused("invalid", "expired");
    let info;
    try {
      const r = await verifyRegistrationResponse({
        response: response as RegistrationResponseJSON,
        expectedChallenge: h.challenge,
        expectedOrigin: h.origin,
        expectedRPID: h.rpId,
        requireUserPresence: true,
        requireUserVerification: true,
      });
      if (!r.verified) throw new Error("not verified");
      info = r.registrationInfo;
    } catch (error) {
      await this.record(actor, "passkey.add", account.id, "refused", {
        reason: reasonOf(error),
      });
      throw new PasskeyRefused("invalid", "invalid");
    }
    const count = (await this.store.passkeys.listByAccount(account.id)).length;
    const now = this.clock();
    const passkey: StoredPasskey = {
      id: newId(),
      accountId: account.id,
      credentialId: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey).toString("base64url"),
      counter: info.credential.counter,
      name: cleanPasskeyName(name, `Passkey ${count + 1}`),
      rpId: h.rpId,
      transports: (info.credential.transports ?? [])
        .filter((x) => typeof x === "string")
        .slice(0, 8),
      multiDevice: info.credentialDeviceType === "multiDevice",
      createdAt: now,
      lastUsedAt: null,
    };
    try {
      if (!(await this.store.passkeys.add(passkey, PASSKEYS_MAX)))
        throw new PasskeyRefused("conflict", "too-many", { count: PASSKEYS_MAX });
    } catch (error) {
      if (error instanceof StoreConflict) throw new PasskeyRefused("conflict", "duplicate");
      throw error;
    }
    // A new way into the account: other sessions are no longer fresh (#42).
    await endFreshness(this.store, account.id, actor.viaId);
    await this.record(actor, "passkey.add", account.id, "ok", {
      name: passkey.name,
      multiDevice: passkey.multiDevice,
    });
    return view(passkey, { rpId: h.rpId, origin: h.origin, name: "" });
  }

  /* ---------- Renaming and removing ---------- */

  async rename(actor: Actor, id: string, name: unknown): Promise<void> {
    const account = own(actor);
    const found = (await this.store.passkeys.listByAccount(account.id)).find((p) => p.id === id);
    if (!found) throw new PasskeyRefused("not-found", "unknown");
    const next = cleanPasskeyName(name, found.name);
    await this.store.passkeys.rename(account.id, id, next);
    await this.record(actor, "passkey.rename", account.id, "ok", {
      before: found.name,
      after: next,
    });
  }

  /**
   * Removes one passkey: a person their own, an admin anyone's (lost device). A fresh sign-in is needed (#42).
   * A person cannot remove the last passkey that fulfils a requirement of their role.
   */
  async remove(actor: Actor, accountId: string, id: string): Promise<void> {
    refuseSignedInAs(actor);
    const self = actor.account?.id === accountId;
    if (!self && !isAdmin(actor)) throw new Forbidden();
    const all = await this.store.passkeys.listByAccount(accountId);
    const found = all.find((p) => p.id === id);
    if (!found) throw new PasskeyRefused("not-found", "unknown");
    if (self && actor.account) {
      const rp = this.requirementRp();
      const left = all.filter((p) => p.id !== id && rp && p.rpId === rp.rpId).length;
      const counted = rp !== null && found.rpId === rp.rpId;
      if (counted && left === 0) {
        const why = await this.needed(actor.account);
        if (why === "passkey") throw new PasskeyRefused("forbidden", "last");
        if (why === "second-factor") throw new PasskeyRefused("forbidden", "last-second-factor");
      }
    }
    requireFresh(actor);
    if (!(await this.store.passkeys.remove(accountId, id)))
      throw new PasskeyRefused("not-found", "unknown");
    await this.record(actor, self ? "passkey.remove" : "passkey.reset-one", accountId, "ok", {
      name: found.name,
    });
  }

  /**
   * Removes every passkey of an account: an admin (lost device), the console and the emergency access. A
   * session needs a fresh sign-in (#42). Returns how many went.
   */
  async reset(actor: Actor, accountId: string): Promise<number> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    const n = await this.store.passkeys.removeAll(accountId);
    if (n) await this.record(actor, "passkey.reset", accountId, "ok", { count: n });
    return n;
  }

  /**
   * Is the last passkey needed for a requirement? `passkey`: passkeys are required for the role;
   * `second-factor`: a second factor is required and there is no code app. Null otherwise.
   */
  private async needed(account: Account): Promise<"passkey" | "second-factor" | null> {
    if (!this.requirementRp()) return null;
    if ((await this.requirement())[groupOf(account)]) return "passkey";
    const sf = this.options.secondFactor;
    if ((await sf.requirement())[groupOf(account)] && !(await sf.enabled(account.id)))
      return "second-factor";
    return null;
  }

  /* ---------- Requirement ---------- */

  async requirement(): Promise<Requirement> {
    return {
      admin: false,
      person: false,
      ...(await this.settings.get<Partial<Requirement>>(SETTING)),
    };
  }

  /**
   * Switches the requirement per group: admins only, fresh sign-in. Switching on needs a fixed HTTPS public
   * address; switching off always works. It applies to sessions that start from now on.
   */
  async setRequirement(actor: Actor, change: Partial<Requirement>): Promise<Requirement> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    const before = await this.requirement();
    const after: Requirement = {
      admin: change.admin ?? before.admin,
      person: change.person ?? before.person,
    };
    const switchedOn = (["admin", "person"] as const).some((g) => after[g] && !before[g]);
    if (switchedOn && !this.requirementRp())
      throw new PasskeyRefused("conflict", "requirement-address");
    const since =
      (await this.settings.get<Partial<Record<RequirementGroup, number>>>(SETTING_SINCE)) ?? {};
    for (const g of ["admin", "person"] as const) {
      if (after[g] && !before[g]) since[g] = this.clock();
      if (!after[g]) delete since[g];
    }
    await this.settings.set(SETTING_SINCE, since);
    await this.settings.set(SETTING, after);
    await this.record(actor, "passkey.requirement", null, "ok", { before, after });
    return after;
  }

  /**
   * Must this person still add a passkey? Like `SecondFactor.state`: `missing` for sessions that started after
   * the requirement, `pending` for sessions that were already running. Without a fixed HTTPS address a
   * requirement that is on stays closed (`missing`): nobody can fulfil it until the address is back.
   */
  async state(account: Account, sessionStartedAt?: number): Promise<RequirementState> {
    const group = groupOf(account);
    if (!(await this.requirement())[group]) return "ok";
    if (await this.fulfils(account.id)) return "ok";
    const since = (
      await this.settings.get<Partial<Record<RequirementGroup, number>>>(SETTING_SINCE)
    )?.[group];
    if (sessionStartedAt !== undefined && since !== undefined && sessionStartedAt < since)
      return "pending";
    return "missing";
  }

  /* ---------- Signing in ---------- */

  /**
   * After the password (`SignInFlow`): is a passkey the second step? When a code app is set up the flow asks
   * for a second step anyway and a passkey may stand in for the code. Without one, a passkey alone is the second
   * step only when a requirement (passkey or second factor) covers the role — otherwise a lost phone without
   * recovery codes would lock the person out.
   */
  async secondStep(account: Account): Promise<boolean> {
    const all = await this.store.passkeys.listByAccount(account.id);
    if (!all.length) return false;
    const group = groupOf(account);
    const passkeyRequired = (await this.requirement())[group];
    const factorRequired = (await this.options.secondFactor.requirement())[group];
    if (!passkeyRequired && !factorRequired) return false;
    const rp = this.requirementRp();
    if (rp && all.some((p) => p.rpId === rp.rpId)) return true;
    // A passkey requirement stays closed without a fitting passkey; the second step then says why.
    return passkeyRequired;
  }

  /** Options for signing in without an e-mail address. Limited per address; a blocked address gets none. */
  async beginSignIn(origin: string, address: string): Promise<PasskeyChallenge> {
    const rp = this.rpOrRefuse(origin);
    await this.options.guard.check("", address);
    const { count } = await this.store.short.count(
      PER_ADDRESS,
      addressKey(address),
      PASSKEY_CHALLENGE_MS,
    );
    if (count > PASSKEY_OPEN_PER_ADDRESS) throw new PasskeyRefused("blocked", "busy-address");
    const total = await this.store.short.count(OPEN_TOTAL, "all", PASSKEY_CHALLENGE_MS);
    if (total.count > PASSKEY_OPEN_TOTAL) throw new PasskeyRefused("blocked", "busy");
    return this.challenge(OPEN, rp, "signin", null, null, undefined);
  }

  /** Options for the second step after the password, with the passkeys of that account only. */
  async beginSecondStep(
    pending: string,
    origin: string,
    address: string,
  ): Promise<PasskeyChallenge> {
    const tokenHash = hashToken(pending);
    const found = await this.store.pending.find(tokenHash);
    if (!found || found.expiresAt <= this.clock()) throw new PasskeyRefused("invalid", "expired");
    const account = await this.store.accounts.get(found.accountId);
    if (!account) throw new PasskeyRefused("invalid", "expired");
    await this.options.guard.check(account.email, address);
    return this.begin(account.id, "second-step", origin, tokenHash);
  }

  /** Options for a fresh sign-in (#42) of a session, with the passkeys of its account only. */
  async beginFresh(actor: Actor, origin: string): Promise<PasskeyChallenge> {
    const account = own(actor);
    return this.begin(account.id, "fresh", origin, actor.viaId);
  }

  /**
   * Sign-in with a passkey as a way of its own, without e-mail address and password. A passkey always asks for
   * the PIN or biometrics, so it counts as a sign-in with all factors. Sign-in protection applies like for the
   * password: the attempt is counted first, for the account the device names and the address.
   */
  async signIn(answer: PasskeyAnswer, context: RequestContext): Promise<SignInStep> {
    const guess = await this.accountOf(answer.response);
    const email = guess?.email ?? "";
    const attempt = await this.options.guard.attempt(email, context.address);
    let accountId: string;
    try {
      accountId = (await this.check(answer, { purpose: "signin" })).accountId;
    } catch (error) {
      if (!(error instanceof PasskeyRefused)) {
        await this.options.guard.undo(email, context.address, attempt);
        throw error;
      }
      await this.options.guard.failure(email, context.address, guess !== null, attempt);
      await this.signInLog(guess?.id ?? null, "refused", context, error.reason);
      return { status: "refused" };
    }
    const account = await this.store.accounts.get(accountId);
    if (!account || account.locked) {
      await this.options.guard.failure(email, context.address, true, attempt);
      await this.signInLog(accountId, "refused", context, "locked");
      return { status: "refused" };
    }
    await this.options.guard.success(account.email, context.address, attempt);
    await this.signInLog(account.id, "ok", context);
    const { token, session } = await this.options.sessions.start(account, context);
    return { status: "signed-in", token, session, account };
  }

  /**
   * For `SignInFlow` (second step and fresh sign-in): does the answer fit a challenge issued for this purpose,
   * account and binding? Uses the challenge up; counts nothing (the flow does that).
   */
  async verify(
    accountId: string,
    purpose: PasskeyPurpose,
    answer: PasskeyAnswer,
    bound?: string | null,
  ): Promise<boolean> {
    try {
      await this.check(answer, { purpose, accountId, bound: bound ?? null });
      return true;
    } catch (error) {
      if (error instanceof PasskeyRefused) return false;
      throw error;
    }
  }

  /**
   * The relying party for a ceremony. With a fixed public address the request must come through it: through
   * another address (an IP address, a second name) the device would refuse anyway, so say where to go.
   */
  private rpOrRefuse(origin: string): RelyingParty {
    const rp = this.rp(origin);
    if (!rp) throw new PasskeyRefused("conflict", "https");
    if (this.options.publicUrl?.() && rp.origin !== origin)
      throw new PasskeyRefused("conflict", "other-address", { address: rp.origin });
    return rp;
  }

  private async begin(
    accountId: string,
    purpose: PasskeyPurpose,
    origin: string,
    bound: string | null,
  ): Promise<PasskeyChallenge> {
    const rp = this.rpOrRefuse(origin);
    const allow = (await this.store.passkeys.listByAccount(accountId)).filter(
      (p) => p.rpId === rp.rpId,
    );
    if (!allow.length) throw new PasskeyRefused("conflict", "none-here");
    return this.challenge(
      BOUND,
      rp,
      purpose,
      accountId,
      bound,
      allow.map((p) => ({ id: p.credentialId, transports: transports(p) })),
    );
  }

  private async challenge(
    kind: string,
    rp: RelyingParty,
    purpose: PasskeyPurpose,
    accountId: string | null,
    bound: string | null,
    allow: { id: string; transports?: AuthenticatorTransport[] }[] | undefined,
  ): Promise<PasskeyChallenge> {
    const options = await generateAuthenticationOptions({
      rpID: rp.rpId,
      ...(allow ? { allowCredentials: allow } : {}),
      userVerification: "required",
    });
    const challenge = newToken(PASSKEY_CHALLENGE_PREFIX);
    await this.store.short.set(
      kind,
      hashToken(challenge),
      {
        challenge: options.challenge,
        rpId: rp.rpId,
        origin: rp.origin,
        purpose,
        accountId,
        bound,
      } satisfies Challenge,
      this.clock() + PASSKEY_CHALLENGE_MS,
    );
    return { challenge, options };
  }

  /** The account a device's answer names (its passkey), as a hint for sign-in protection only. */
  private async accountOf(response: unknown): Promise<Account | null> {
    const id = (response as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !id || id.length > 1024) return null;
    const p = await this.store.passkeys.findByCredential(id);
    return p ? this.store.accounts.get(p.accountId) : null;
  }

  /**
   * Redeems the challenge once, finds the passkey (only of the bound account, if any), checks signature, origin,
   * RP id, user verification and counter, stores the counter. Throws `PasskeyRefused`; the reason goes to the
   * log only.
   */
  private async check(
    answer: PasskeyAnswer,
    expected: { purpose: PasskeyPurpose; accountId?: string; bound?: string | null },
  ): Promise<{ accountId: string; passkey: StoredPasskey }> {
    if (size(answer?.response) > PASSKEY_ANSWER_MAX)
      throw new PasskeyRefused("invalid", "too-large");
    const key =
      typeof answer?.challenge === "string" && answer.challenge ? hashToken(answer.challenge) : "";
    const taken = key
      ? ((await this.store.short.take(BOUND, key)) ?? (await this.store.short.take(OPEN, key)))
      : null;
    const h = taken?.value as Challenge | undefined;
    if (!h) throw new PasskeyRefused("invalid", "expired");
    if (
      h.purpose !== expected.purpose ||
      (expected.accountId !== undefined && h.accountId !== expected.accountId) ||
      (expected.bound !== undefined && h.bound !== expected.bound)
    )
      throw wrong();
    const response = answer.response as AuthenticationResponseJSON | null;
    const credentialId =
      response && typeof response === "object" && typeof response.id === "string"
        ? response.id
        : "";
    const p = credentialId ? await this.store.passkeys.findByCredential(credentialId) : null;
    if (!p || p.rpId !== h.rpId || (h.accountId !== null && p.accountId !== h.accountId)) {
      await this.warn("passkey.unknown", p?.accountId ?? h.accountId, { purpose: h.purpose });
      throw wrong();
    }
    let counter: number;
    try {
      const r = await verifyAuthenticationResponse({
        response: response!,
        expectedChallenge: h.challenge,
        expectedOrigin: h.origin,
        expectedRPID: h.rpId,
        requireUserVerification: true,
        credential: {
          id: p.credentialId,
          publicKey: Buffer.from(p.publicKey, "base64url"),
          counter: p.counter,
          transports: transports(p),
        },
      });
      if (!r.verified) throw new Error("not verified");
      counter = r.authenticationInfo.newCounter;
    } catch (error) {
      const reason = reasonOf(error);
      await this.warn(/counter/iu.test(reason) ? "passkey.counter" : "passkey.check", p.accountId, {
        name: p.name,
        purpose: h.purpose,
        ...(/counter/iu.test(reason) ? {} : { reason }),
      });
      throw wrong();
    }
    // Only by compare-and-set: of two requests with the same counter one loses (a replay or a copy).
    if (!(await this.store.passkeys.use(p.id, p.counter, counter, this.clock()))) {
      await this.warn("passkey.counter", p.accountId, { name: p.name, purpose: h.purpose });
      throw wrong();
    }
    return { accountId: p.accountId, passkey: p };
  }

  private async signInLog(
    accountId: string | null,
    result: "ok" | "refused",
    context: RequestContext,
    reason?: string,
  ) {
    await this.log.record({
      actor: accountId,
      via: "session",
      viaId: null,
      action: "signin.passkey",
      target: accountId,
      result,
      details: { address: shortenAddress(context.address), ...(reason ? { reason } : {}) },
    });
  }

  private async warn(action: string, accountId: string | null, details: Record<string, unknown>) {
    await this.log.record({
      actor: null,
      via: "system",
      viaId: null,
      action,
      target: accountId,
      result: "refused",
      details,
    });
  }

  private async record(
    actor: Actor,
    action: string,
    target: string | null,
    result: "ok" | "refused",
    details: Record<string, unknown>,
  ) {
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target,
      result,
      details,
    });
  }
}

/** Removes every passkey of an account for the emergency access and the console (no session, no checks). */
export function resetPasskeysAsSystem(passkeys: Passkeys, accountId: string): Promise<number> {
  return passkeys.reset(ACTOR_SYSTEM, accountId);
}

function view(p: StoredPasskey, rp: RelyingParty | null): PasskeyView {
  return {
    id: p.id,
    name: p.name,
    createdAt: p.createdAt,
    lastUsedAt: p.lastUsedAt,
    multiDevice: p.multiDevice,
    fits: rp !== null && p.rpId === rp.rpId,
    rpId: p.rpId,
  };
}

function transports(p: StoredPasskey): AuthenticatorTransport[] {
  return p.transports as AuthenticatorTransport[];
}

function own(actor: Actor): Account {
  if (!actor.account || actor.via !== "session") throw new Forbidden();
  // Passkeys belong to the person, never to an admin signed in as them (#347).
  refuseSignedInAs(actor);
  return actor.account;
}

function groupOf(account: Account): RequirementGroup {
  return account.role === "admin" ? "admin" : "person";
}

/** The library's reason, without quoted values (they may hold ids), shortened. */
function reasonOf(error: unknown): string {
  return String((error as Error)?.message ?? error)
    .replace(/"[^"]*"/gu, "…")
    .slice(0, 200);
}
