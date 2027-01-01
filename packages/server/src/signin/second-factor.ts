import { randomBytes } from "node:crypto";
import { renderSVG } from "uqr";
import {
  type Actor,
  endFreshness,
  isAdmin,
  refuseSignedInAs,
  requireFresh,
} from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { type ServerKey, seal, unseal } from "../seal.js";
import type { Account, Store } from "../store/types.js";
import {
  type Requirement,
  type RequirementGroup,
  type RequirementState,
  RoleRequirement,
  requirementSettings,
} from "./role-requirement.js";
import { checkSecondFactor, hashRecoveryCode, newRecoveryCodes } from "./second-factor-check.js";
import { matchStep, otpauthUri } from "./totp.js";

export type { Requirement, RequirementGroup, RequirementState } from "./role-requirement.js";

/**
 * Second factor with an authenticator app and recovery codes (#16), taken over from Ablago's
 * `anmeldung/zweifaktor.ts`: a setup in two steps (the old app keeps working until the new one is confirmed),
 * each time step used only once, ten recovery codes kept only as hashes, and a requirement per role that
 * applies only to sessions that start after it was switched on.
 */

/** Settings of the requirement (also written by the import, #346). */
export const REQUIREMENT_SETTINGS = {
  required: "second-factor.required",
  since: "second-factor.required-since",
} as const;
const PURPOSE = "totp";
const DRAFT_MS = 10 * 60 * 1000;

export interface SetupStart {
  /** The secret in groups of four, for typing into an app by hand. */
  secret: string;
  /** `otpauth://` link, for the QR code. */
  uri: string;
  /** The QR code as SVG. */
  qrSvg: string;
}

export interface SecondFactorStatus {
  enabled: boolean;
  since: number | null;
  recoveryCodesLeft: number;
}

export class SecondFactor {
  /** Another way that fulfils the requirement (passkeys, later #44). */
  alternative: ((accountId: string) => Promise<boolean>) | null = null;
  private readonly rule: RoleRequirement;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly key: ServerKey,
    /** Name shown in the authenticator app, for example the app's name. */
    private readonly issuer: string,
  ) {
    this.rule = new RoleRequirement(
      requirementSettings(store.settings, REQUIREMENT_SETTINGS),
      clock,
    );
  }

  async status(accountId: string): Promise<SecondFactorStatus> {
    const r = await this.store.totp.get(accountId);
    const enabled = Boolean(r?.sealedSecret && r.confirmedAt !== null);
    return {
      enabled,
      since: enabled ? r!.confirmedAt : null,
      recoveryCodesLeft: enabled ? await this.store.recovery.count(accountId) : 0,
    };
  }

  async enabled(accountId: string): Promise<boolean> {
    return (await this.status(accountId)).enabled;
  }

  /**
   * Setup, step 1: a new secret, kept as a draft for ten minutes. Only for one's own account and with a
   * fresh sign-in (#42, else `NotFresh`).
   */
  async begin(actor: Actor): Promise<SetupStart> {
    const account = own(actor);
    requireFresh(actor);
    const secret = randomBytes(20);
    await this.store.totp.putDraft(
      account.id,
      seal(this.key, PURPOSE, secret),
      this.clock() + DRAFT_MS,
    );
    const uri = otpauthUri(secret, this.issuer, account.email);
    const b32 = uri.match(/secret=([A-Z2-7]+)/)![1]!;
    return {
      secret: b32.replace(/(.{4})/g, "$1 ").trim(),
      uri,
      qrSvg: renderSVG(uri, { border: 2 }),
    };
  }

  /**
   * Setup, step 2: a code from the app confirms the draft. Returns the ten recovery codes; they are shown
   * only this once.
   */
  async confirm(actor: Actor, code: string): Promise<string[]> {
    const account = own(actor);
    const r = await this.store.totp.get(account.id);
    const now = this.clock();
    if (!r?.draftSecret || (r.draftExpiresAt ?? 0) <= now)
      throw new Refused("invalid", "setup-expired");
    const step = matchStep(unseal(this.key, PURPOSE, r.draftSecret), code, now, null);
    if (step === null) throw new Refused("invalid", "code");
    if (!(await this.store.totp.confirmDraft(account.id, r.draftSecret, step, now))) {
      throw new Refused("invalid", "setup-expired");
    }
    const codes = newRecoveryCodes();
    await this.store.recovery.replace(account.id, codes.map(hashRecoveryCode), now);
    await endFreshness(this.store, account.id, actor.viaId);
    await this.record(actor, "second-factor.enable", account.id, {
      replaced: r.sealedSecret !== null,
    });
    return codes;
  }

  /**
   * At sign-in: a code from the app, or a recovery code (used up). Returns how it fitted, or null. Each time
   * step and each recovery code counts once, also when two requests arrive together.
   */
  async verify(accountId: string, input: string): Promise<"totp" | "recovery" | null> {
    const r = await this.store.totp.get(accountId);
    if (!r?.sealedSecret || r.confirmedAt === null) return null;
    const how = await checkSecondFactor(
      {
        secret: unseal(this.key, PURPOSE, r.sealedSecret),
        lastStep: r.lastStep,
        useStep: (step) => this.store.totp.useStep(accountId, r.lastStep, step),
        useRecoveryCode: (hash) => this.store.recovery.use(accountId, hash),
      },
      input,
      this.clock(),
    );
    if (how === "recovery") {
      const left = await this.store.recovery.count(accountId);
      await this.log.record({
        actor: accountId,
        via: "session",
        viaId: null,
        action: "signin.recovery-code",
        target: accountId,
        result: "ok",
        details: { left },
      });
    }
    return how;
  }

  /** New recovery codes for one's own account; the old ones stop working. */
  async renewRecoveryCodes(actor: Actor): Promise<string[]> {
    const account = own(actor);
    requireFresh(actor);
    if (!(await this.enabled(account.id))) throw new Refused("invalid", "not-enabled");
    const codes = newRecoveryCodes();
    await this.store.recovery.replace(account.id, codes.map(hashRecoveryCode), this.clock());
    await this.record(actor, "second-factor.recovery-codes", account.id, {});
    return codes;
  }

  /**
   * Removes the second factor: a person their own (unless a requirement covers them), an admin anyone's (lost
   * phone), the console and the emergency access too. A session needs a fresh sign-in (#42).
   */
  async remove(actor: Actor, accountId: string): Promise<void> {
    refuseSignedInAs(actor);
    const self = actor.account?.id === accountId;
    if (!self && !isAdmin(actor)) throw new Forbidden();
    if (self && actor.account) {
      if ((await this.requirement())[groupOf(actor.account)])
        throw new Refused("forbidden", "required");
    }
    requireFresh(actor);
    await this.store.totp.remove(accountId);
    await this.store.recovery.removeAll(accountId);
    await endFreshness(this.store, accountId, self ? actor.viaId : null);
    await this.record(actor, self ? "second-factor.disable" : "second-factor.reset", accountId, {});
  }

  async requirement(): Promise<Requirement> {
    return this.rule.get();
  }

  /** Switches the requirement per group. Admins only; it applies to sessions that start from now on. */
  async setRequirement(actor: Actor, change: Partial<Requirement>): Promise<Requirement> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    const { before, after } = await this.rule.set(change);
    await this.record(actor, "second-factor.requirement", null, { before, after });
    return after;
  }

  /** See `RequirementState`. Without a session start every requirement counts as `missing`. */
  async state(account: Account, sessionStartedAt?: number): Promise<RequirementState> {
    return this.rule.state(groupOf(account), sessionStartedAt, () => this.fulfils(account.id));
  }

  /** Does this account have what the requirement asks for: a code app or a passkey that counts? */
  async fulfils(accountId: string): Promise<boolean> {
    return (
      (await this.enabled(accountId)) ||
      (this.alternative !== null && (await this.alternative(accountId)))
    );
  }

  private async record(
    actor: Actor,
    action: string,
    target: string | null,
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

function own(actor: Actor): Account {
  if (!actor.account || actor.via !== "session") throw new Forbidden();
  // The second factor belongs to the person, never to an admin signed in as them (#347).
  refuseSignedInAs(actor);
  return actor.account;
}

function groupOf(account: Account): RequirementGroup {
  return account.role === "admin" ? "admin" : "person";
}
