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
import { type Clock, systemClock } from "../clock.js";
import { Refused, type RefusalCode } from "../errors.js";
import { hashToken, newToken } from "../secrets.js";
import type { PasskeyAnswer } from "../signin/flow.js";
import { addressKey } from "../signin/guard.js";
import type { ShortState, StoredPasskey } from "../store/types.js";
import type { RelyingParty } from "./relying-party.js";

/**
 * The passkey ceremonies without accounts, sessions and log (#569): making a passkey and checking one, with
 * challenges that are short and count once. `Passkeys` is built on it; an app with its own accounts uses it with
 * its own tables (`PasskeyRecords`) and decides itself who may do what.
 */

/** Largest answer of a device that is looked at. */
export const PASSKEY_ANSWER_MAX = 16 * 1024;
/** How long a challenge is valid. */
export const PASSKEY_CHALLENGE_MS = 5 * 60_000;
/** Open challenges (sign-in without e-mail address) per address (IPv6: per /64) in five minutes. */
export const PASSKEY_OPEN_PER_ADDRESS = 20;
/** Emergency brake for open challenges of everyone together in five minutes. */
export const PASSKEY_OPEN_TOTAL = 20_000;
const PASSKEY_CHALLENGE_PREFIX = "bas_pk_";
/** Length of a passkey's name. */
export const PASSKEY_NAME_MAX = 60;

const NEW = "passkeys.new";
/** Challenges for a known account (second step, fresh sign-in). */
const BOUND = "passkeys.bound";
/** Challenges for signing in without an e-mail address: open to anyone, therefore limited. */
const OPEN = "passkeys.open";
const PER_ADDRESS = "passkeys.per-address";
const OPEN_TOTAL = "passkeys.open-total";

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
    /** For the log only: why a device's answer was not accepted, without ids or keys. */
    readonly detail: string | null = null,
  ) {
    super(code, reason);
    this.name = "PasskeyRefused";
  }
}

/** What checking needs to know of a stored passkey. */
export type PasskeyKey = Pick<
  StoredPasskey,
  "accountId" | "credentialId" | "publicKey" | "counter" | "name" | "rpId" | "transports"
>;

/** Where passkeys are found and their counter is kept. */
export interface PasskeyRecords<P extends PasskeyKey> {
  /**
   * The passkey with this credential id. `accountId`: only of this account, when the challenge was made for one;
   * otherwise the account the device names (`accountFromAnswer`), or null. It is a hint, never a proof.
   */
  find(credentialId: string, accountId: string | null): Promise<P | null>;
  /**
   * Stores the new counter and the time of use, only if the counter is still the one of `passkey`. False: another
   * request was faster, so this one is a replay or a copy.
   */
  use(passkey: P, counter: number, at: number): Promise<boolean>;
}

/** A challenge for the device: send `challenge` back with the answer. */
export interface PasskeyChallenge {
  challenge: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

/** A device's answer as a new passkey, without an id and a name. */
export type NewPasskey = Pick<
  StoredPasskey,
  "credentialId" | "publicKey" | "counter" | "rpId" | "transports" | "multiDevice"
> & { origin: string };

interface Registration {
  challenge: string;
  rpId: string;
  origin: string;
}

/** What a challenge was made for. */
export interface PasskeyBinding<Purpose extends string> {
  purpose: Purpose;
  accountId: string | null;
  /** What the challenge is tied to, for example the hash of a pending sign-in. */
  bound: string | null;
}

/** A passkey that was refused although the answer named one, for a line in the log. */
export interface PasskeyWarning<Purpose extends string> {
  /** `unknown`: no such passkey; `counter`: it did not rise, maybe a copy; `check`: signature, origin … */
  kind: "unknown" | "counter" | "check";
  accountId: string | null;
  /** Name of the passkey, if there is one. */
  name: string | null;
  purpose: Purpose;
  /** The library's reason for `check`, without ids. */
  reason: string | null;
}

export interface CeremonyOptions<P extends PasskeyKey, Purpose extends string> {
  short: ShortState;
  records: PasskeyRecords<P>;
  clock?: Clock;
  warn?: (warning: PasskeyWarning<Purpose>) => Promise<void> | void;
}

const wrong = () => new PasskeyRefused("forbidden", "wrong");

export class PasskeyCeremony<
  P extends PasskeyKey = StoredPasskey,
  Purpose extends string = string,
> {
  private readonly short: ShortState;
  private readonly clock: Clock;

  constructor(private readonly options: CeremonyOptions<P, Purpose>) {
    this.short = options.short;
    this.clock = options.clock ?? systemClock;
  }

  /** Step 1 of adding: options for `navigator.credentials.create()`; valid five minutes, once. */
  async beginRegistration(
    rp: RelyingParty,
    account: { id: string; email: string; name: string },
    existing: Pick<PasskeyKey, "credentialId" | "rpId" | "transports">[],
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const options = await generateRegistrationOptions({
      rpName: rp.name,
      rpID: rp.rpId,
      userName: account.email,
      userDisplayName: account.name || account.email,
      // The account id (random, never the e-mail address): with it a sign-in without e-mail finds the account.
      userID: new TextEncoder().encode(account.id),
      attestationType: "none",
      excludeCredentials: credentials(existing, rp),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    await this.short.set(
      NEW,
      account.id,
      { challenge: options.challenge, rpId: rp.rpId, origin: rp.origin } satisfies Registration,
      this.clock() + PASSKEY_CHALLENGE_MS,
    );
    return options;
  }

  /** Step 2 of adding: checks the device's answer. The challenge is used up, also when it fails. */
  async finishRegistration(accountId: string, response: unknown): Promise<NewPasskey> {
    if (size(response) > PASSKEY_ANSWER_MAX) throw new PasskeyRefused("invalid", "too-large");
    const h = (await this.short.take(NEW, accountId))?.value as Registration | undefined;
    if (!h) throw new PasskeyRefused("invalid", "expired");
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
      const { credential, credentialDeviceType } = r.registrationInfo;
      return {
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        rpId: h.rpId,
        origin: h.origin,
        transports: (credential.transports ?? []).filter((x) => typeof x === "string").slice(0, 8),
        multiDevice: credentialDeviceType === "multiDevice",
      };
    } catch (error) {
      throw new PasskeyRefused("invalid", "invalid", {}, reasonOf(error));
    }
  }

  /** Options for signing in without an e-mail address. Open to anyone, therefore limited per address. */
  async beginOpen(rp: RelyingParty, purpose: Purpose, address: string): Promise<PasskeyChallenge> {
    const own = await this.short.count(PER_ADDRESS, addressKey(address), PASSKEY_CHALLENGE_MS);
    if (own.count > PASSKEY_OPEN_PER_ADDRESS) throw new PasskeyRefused("blocked", "busy-address");
    const total = await this.short.count(OPEN_TOTAL, "all", PASSKEY_CHALLENGE_MS);
    if (total.count > PASSKEY_OPEN_TOTAL) throw new PasskeyRefused("blocked", "busy");
    return this.challenge(OPEN, rp, { purpose, accountId: null, bound: null });
  }

  /** Options for a known account, with those of its passkeys that work at this address. */
  async begin(
    rp: RelyingParty,
    binding: PasskeyBinding<Purpose> & { accountId: string },
    passkeys: Pick<PasskeyKey, "credentialId" | "rpId" | "transports">[],
  ): Promise<PasskeyChallenge> {
    const allow = credentials(passkeys, rp);
    if (!allow.length) throw new PasskeyRefused("conflict", "none-here");
    return this.challenge(BOUND, rp, binding, allow);
  }

  private async challenge(
    kind: string,
    rp: RelyingParty,
    binding: PasskeyBinding<Purpose>,
    allow?: { id: string; transports?: AuthenticatorTransport[] }[],
  ): Promise<PasskeyChallenge> {
    const options = await generateAuthenticationOptions({
      rpID: rp.rpId,
      ...(allow ? { allowCredentials: allow } : {}),
      userVerification: "required",
    });
    const challenge = newToken(PASSKEY_CHALLENGE_PREFIX);
    const { purpose, accountId, bound } = binding;
    await this.short.set(
      kind,
      hashToken(challenge),
      {
        challenge: options.challenge,
        rpId: rp.rpId,
        origin: rp.origin,
        purpose,
        accountId,
        bound,
      } satisfies Registration & PasskeyBinding<Purpose>,
      this.clock() + PASSKEY_CHALLENGE_MS,
    );
    return { challenge, options };
  }

  /** What an open challenge was made for, without using it up: a hint for sign-in protection, never a proof. */
  async peek(challenge: unknown): Promise<PasskeyBinding<Purpose> | null> {
    const key = keyOf(challenge);
    if (!key) return null;
    const found = (await this.short.get(BOUND, key)) ?? (await this.short.get(OPEN, key));
    if (!found) return null;
    const { purpose, accountId, bound } = found.value as PasskeyBinding<Purpose>;
    return { purpose, accountId, bound };
  }

  /**
   * Redeems the challenge once, finds the passkey (only of the bound account, if any), checks signature, origin,
   * RP id, user verification and counter, stores the counter. Throws `PasskeyRefused`; why goes to `warn` only.
   */
  async check(
    answer: PasskeyAnswer,
    expected: { purpose: Purpose; accountId?: string; bound?: string | null },
  ): Promise<{ accountId: string; passkey: P; bound: string | null }> {
    if (size(answer?.response) > PASSKEY_ANSWER_MAX)
      throw new PasskeyRefused("invalid", "too-large");
    const key = keyOf(answer?.challenge);
    const taken = key
      ? ((await this.short.take(BOUND, key)) ?? (await this.short.take(OPEN, key)))
      : null;
    const h = taken?.value as (Registration & PasskeyBinding<Purpose>) | undefined;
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
    const p = credentialId
      ? await this.options.records.find(credentialId, h.accountId ?? accountFromAnswer(response))
      : null;
    if (
      !p ||
      p.credentialId !== credentialId ||
      p.rpId !== h.rpId ||
      (h.accountId !== null && p.accountId !== h.accountId)
    ) {
      await this.warn("unknown", p?.accountId ?? h.accountId, null, h.purpose);
      throw wrong();
    }
    const counter = await this.signature(response!, h, p);
    // Only by compare-and-set: of two requests with the same counter one loses (a replay or a copy).
    if (!(await this.options.records.use(p, counter, this.clock()))) {
      await this.warn("counter", p.accountId, p.name, h.purpose);
      throw wrong();
    }
    return { accountId: p.accountId, passkey: p, bound: h.bound };
  }

  /** Checks the answer with the library and returns the new counter. */
  private async signature(
    response: AuthenticationResponseJSON,
    h: Registration & PasskeyBinding<Purpose>,
    p: P,
  ): Promise<number> {
    try {
      const r = await verifyAuthenticationResponse({
        response,
        expectedChallenge: h.challenge,
        expectedOrigin: h.origin,
        expectedRPID: h.rpId,
        requireUserVerification: true,
        credential: {
          id: p.credentialId,
          publicKey: Buffer.from(p.publicKey, "base64url"),
          counter: p.counter,
          transports: p.transports as AuthenticatorTransport[],
        },
      });
      if (!r.verified) throw new Error("not verified");
      return r.authenticationInfo.newCounter;
    } catch (error) {
      const reason = reasonOf(error);
      const kind = /counter/iu.test(reason) ? "counter" : "check";
      await this.warn(kind, p.accountId, p.name, h.purpose, kind === "check" ? reason : null);
      throw wrong();
    }
  }

  private async warn(
    kind: PasskeyWarning<Purpose>["kind"],
    accountId: string | null,
    name: string | null,
    purpose: Purpose,
    reason: string | null = null,
  ): Promise<void> {
    await this.options.warn?.({ kind, accountId, name, purpose, reason });
  }
}

/**
 * The account id a device sends along (`response.userHandle`, the id given to `beginRegistration`), or null. Only
 * a hint where to look: whoever answers can write anything there.
 */
export function accountFromAnswer(response: unknown): string | null {
  const handle = (response as { response?: { userHandle?: unknown } } | null)?.response?.userHandle;
  if (typeof handle !== "string" || !handle || handle.length > 200) return null;
  const id = Buffer.from(handle, "base64url").toString("utf8");
  return /^[\w.:-]{1,100}$/u.test(id) ? id : null;
}

/** A name without control characters, white space collapsed, shortened; empty = `fallback`. */
export function cleanPasskeyName(value: unknown, fallback: string): string {
  const raw = [...(typeof value === "string" ? value : "")]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("");
  const s = [...raw.replace(/\s+/gu, " ").trim()].slice(0, PASSKEY_NAME_MAX).join("");
  return s || fallback;
}

const keyOf = (challenge: unknown) =>
  typeof challenge === "string" && challenge ? hashToken(challenge) : "";

const credentials = (
  passkeys: Pick<PasskeyKey, "credentialId" | "rpId" | "transports">[],
  rp: RelyingParty,
) =>
  passkeys
    .filter((p) => p.rpId === rp.rpId)
    .map((p) => ({ id: p.credentialId, transports: p.transports as AuthenticatorTransport[] }));

function size(x: unknown): number {
  try {
    return JSON.stringify(x ?? null).length;
  } catch {
    return Infinity;
  }
}

/** The library's reason, without quoted values (they may hold ids), shortened. */
function reasonOf(error: unknown): string {
  return String((error as Error)?.message ?? error)
    .replace(/"[^"]*"/gu, "…")
    .slice(0, 200);
}
