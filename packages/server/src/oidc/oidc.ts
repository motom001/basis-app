// From Ablago (motom001/dms), server/src/anmeldung/oidc.ts and server/src/konten/anmeldung.ts
// (anmeldenMitAnbieter, "lokalNurAdmins").
import type { Accounts, Actor } from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { type ServerKey, seal, unseal } from "../seal.js";
import { type RequestContext, type Sessions, shortenAddress } from "../signin/sessions.js";
import type { Account, Role, Session, ShortState } from "../store/types.js";
import {
  type FailureCode,
  OidcError,
  type ProviderIdentity,
  checkIssuer,
  identityFrom,
} from "./id-token.js";
import { type FetchPort, OidcClient, type SecretsPort } from "./client.js";
import { text } from "./texts.js";

export type { FetchPort, SecretsPort } from "./client.js";

/** Settings port: exactly the shape of the store's `SettingsRepo`. Key used here: `oidc`. */
export interface SettingsPort {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests. */
export function memorySettings(): SettingsPort {
  const values = new Map<string, string>();
  return {
    get: async <T>(key: string) => {
      const v = values.get(key);
      return v === undefined ? null : (JSON.parse(v) as T);
    },
    set: async (key, value) => {
      values.set(key, JSON.stringify(value));
    },
  };
}

/** `SecretsPort` on the server key (`seal.ts`), AES-256-GCM bound to `purpose`. */
export function serverKeySecrets(key: ServerKey, purpose = "oidc"): SecretsPort {
  return {
    seal: (plain) => seal(key, purpose, Buffer.from(plain, "utf8")),
    unseal: (sealed) => {
      try {
        return unseal(key, purpose, sealed).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}

export interface OidcSettings {
  enabled: boolean;
  /** The issuer, for example `https://login.microsoftonline.com/<tenant>/v2.0`, without slash at the end. */
  issuer: string;
  clientId: string;
  /** Sealed with the `SecretsPort`; empty for a public client (then PKCE only). */
  clientSecret: string;
  /** Label of the button on the sign-in page. */
  buttonLabel: string;
  /** Create unknown verified addresses as new accounts (otherwise only existing accounts sign in). */
  createAccounts: boolean;
  /** Role of new accounts when no admin group is set or the person is not in it. */
  newAccountRole: Role;
  /** Group at the provider whose members get the admin role; empty: roles only in the app. */
  adminGroup: string;
  /** Name of the claim with the groups. */
  groupsClaim: string;
  /** Password sign-in only for people with admin rights (emergency access when the provider fails). */
  passwordOnlyAdmins: boolean;
  /** On sign-out, also sign out at the provider (RP-initiated logout). */
  logoutAtProvider: boolean;
  /** Accept `preferred_username`/`upn` as address when the provider sends no `email_verified` (Entra ID). */
  signInName: boolean;
  /** The preset chosen in the settings, for the page only. */
  preset: string;
}

export type OidcView = Omit<OidcSettings, "clientSecret"> & { secretSet: boolean };

export const OIDC_DEFAULTS: Readonly<OidcSettings> = {
  enabled: false,
  issuer: "",
  clientId: "",
  clientSecret: "",
  buttonLabel: "",
  createAccounts: false,
  newAccountRole: "person",
  adminGroup: "",
  groupsClaim: "groups",
  passwordOnlyAdmins: false,
  logoutAtProvider: true,
  signInName: false,
  preset: "other",
};

/** What the admin sends; every field optional, absent fields stay. */
export interface OidcInput {
  enabled?: boolean;
  issuer?: string;
  clientId?: string;
  /** A new secret; empty or absent keeps the stored one. */
  clientSecret?: string;
  deleteClientSecret?: boolean;
  buttonLabel?: string;
  createAccounts?: boolean;
  newAccountRole?: Role;
  adminGroup?: string;
  groupsClaim?: string;
  passwordOnlyAdmins?: boolean;
  logoutAtProvider?: boolean;
  signInName?: boolean;
  preset?: string;
}

const SETTINGS_KEY = "oidc";
const SYSTEM: Actor = { account: null, via: "system", viaId: null };

export interface OidcOptions {
  settings: SettingsPort;
  /** The store's short-lived state: open sign-ins (state, nonce, verifier) for 10 minutes. */
  short: ShortState;
  secrets: SecretsPort;
  /** Creates accounts and changes roles; called as the app itself (`system`). */
  accounts: Pick<Accounts, "create" | "update">;
  /** The account with this (lower case) e-mail address, for example `store.accounts.findByEmail`. */
  findAccount(email: string): Promise<Account | null>;
  /** `rules` (set by `SignInFlow`) asks for the second factor of the app after the provider. */
  sessions: Pick<Sessions, "start"> & Partial<Pick<Sessions, "rules">>;
  log?: Pick<AuditLog, "record">;
  fetch?: FetchPort;
  clock?: Clock;
  /** The app's name, in fixed sentences. Default "the app". */
  app?: string;
}

/** A sign-in through the provider: signed in, or waiting for the second factor of the app. */
export type ProviderSignIn =
  | { account: Account; token: string; session: Session; pending?: undefined }
  | { account: Account; pending: string; token?: undefined; session?: undefined };

/**
 * Sign-in through an OpenID Connect provider (#39): authorization code flow with PKCE (S256), `state` and
 * `nonce`; the server checks the ID token's signature itself against the provider's keys (JWKS). Accounts are
 * matched by verified e-mail address; a second factor set up in the app is asked for after the provider.
 */
export class Oidc {
  private current: OidcSettings | null = null;
  private loadedAt = 0;
  private readonly clock: Clock;
  private readonly client: OidcClient;

  constructor(private readonly options: OidcOptions) {
    this.clock = options.clock ?? systemClock;
    this.client = new OidcClient({
      short: options.short,
      secrets: options.secrets,
      clock: this.clock,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async settings(): Promise<OidcSettings> {
    // Cached briefly; several processes see a change after at most 30 seconds.
    if (!this.current || this.clock() - this.loadedAt > 30_000) {
      this.current = {
        ...OIDC_DEFAULTS,
        ...(await this.options.settings.get<Partial<OidcSettings>>(SETTINGS_KEY)),
      };
      this.loadedAt = this.clock();
    }
    return this.current;
  }

  /** Forgets the cached settings, for example after the server key changed. */
  forget(): void {
    this.current = null;
  }

  /** The settings without the secret, for the admin page. */
  async view(): Promise<OidcView> {
    const { clientSecret, ...rest } = await this.settings();
    return { ...rest, secretSet: Boolean(clientSecret) };
  }

  /** On and complete? Then the settings, else null. */
  async ready(): Promise<OidcSettings | null> {
    const s = await this.settings();
    return s.enabled && s.issuer && s.clientId ? s : null;
  }

  /** For the sign-in page: the button, or null when the provider sign-in is off. */
  async button(locale?: string | null): Promise<{ label: string; href: string } | null> {
    const s = await this.ready();
    if (!s) return null;
    return { label: s.buttonLabel || text(locale, "buttonDefault"), href: "/signin/provider" };
  }

  /**
   * May this account sign in with its password? False only when "password sign-in only for admins" is on and the
   * account is not an admin. The password sign-in (and setting a password by link) should call this.
   */
  async passwordAllowed(account: Pick<Account, "role">): Promise<boolean> {
    const s = await this.ready();
    return !s || !s.passwordOnlyAdmins || account.role === "admin";
  }

  async save(input: unknown, actor: Actor): Promise<OidcView> {
    const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const before = await this.settings();
    const str = (k: string, max = 500) =>
      o[k] === undefined || o[k] === null ? undefined : String(o[k]).trim().slice(0, max);
    const bool = (k: keyof OidcSettings) =>
      o[k] === undefined ? (before[k] as boolean) : o[k] === true;
    const issuer = str("issuer");
    const next: OidcSettings = {
      enabled: bool("enabled"),
      issuer: issuer === undefined ? before.issuer : issuer ? checkIssuer(issuer) : "",
      clientId: str("clientId") ?? before.clientId,
      clientSecret:
        o.deleteClientSecret === true
          ? ""
          : typeof o.clientSecret === "string" && o.clientSecret.trim()
            ? this.options.secrets.seal(o.clientSecret.trim().slice(0, 2000))
            : before.clientSecret,
      buttonLabel: str("buttonLabel", 60) ?? before.buttonLabel,
      createAccounts: bool("createAccounts"),
      newAccountRole:
        o.newAccountRole === undefined
          ? before.newAccountRole
          : o.newAccountRole === "admin"
            ? "admin"
            : "person",
      adminGroup: str("adminGroup", 300) ?? before.adminGroup,
      groupsClaim: str("groupsClaim", 100) || before.groupsClaim || "groups",
      passwordOnlyAdmins: bool("passwordOnlyAdmins"),
      logoutAtProvider: bool("logoutAtProvider"),
      signInName: bool("signInName"),
      preset: str("preset", 20) ?? before.preset,
    };
    if (next.enabled && (!next.issuer || !next.clientId))
      throw new OidcError(422, "switchOnIncomplete");
    await this.options.settings.set(SETTINGS_KEY, next);
    this.current = next;
    this.loadedAt = this.clock();
    if (next.issuer !== before.issuer) this.client.forget();
    await this.options.log?.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "oidc.settings",
      target: null,
      result: "ok",
      details: {
        enabled: next.enabled,
        issuer: next.issuer,
        createAccounts: next.createAccounts,
        passwordOnlyAdmins: next.passwordOnlyAdmins,
        secret: o.deleteClientSecret === true ? "deleted" : next.clientSecret ? "set" : "none",
      },
    });
    return this.view();
  }

  /** "Test connection": discovery and keys reachable. */
  async test(): Promise<{ issuer: string; logout: boolean; keys: number }> {
    const s = await this.settings();
    if (!s.issuer) throw new OidcError(422, "issuerFirst");
    return this.client.test(s.issuer);
  }

  /**
   * Step 1: the address at the provider. `binding` goes into a short cookie, so that a sign-in started in
   * another browser cannot be completed here (login CSRF).
   */
  async start(
    redirectUri: string,
    next = "/",
    options: { reauth?: boolean } = {},
  ): Promise<{ url: string; binding: string }> {
    const s = await this.ready();
    if (!s) throw new OidcError(404, "notOn", {}, "not-set-up");
    return this.client.start(s, redirectUri, { next, ...options });
  }

  /** Step 2: back from the provider; redeems the code and returns the verified identity. */
  async callback(
    query: Record<string, string | undefined>,
    binding: string | undefined,
  ): Promise<{ identity: ProviderIdentity; next: string; reauth: boolean }> {
    const s = await this.ready();
    if (!s) throw new OidcError(404, "notOn", {}, "not-set-up");
    const { claims, next, reauth } = await this.client.redeem(s, query, binding);
    return {
      identity: identityFrom(claims, s.groupsClaim, { signInName: s.signInName }),
      next,
      reauth,
    };
  }

  /**
   * Matches the identity to an account and starts a session. Unknown addresses only when `createAccounts` is
   * on. With an admin group, the admin role follows the group at every sign-in: members get it, who no longer
   * belongs loses it (the last active admin keeps it). Whoever has a second factor in the app is asked for it
   * here too: then there is no session yet, but the token of the pending second step.
   */
  async signIn(identity: ProviderIdentity, context: RequestContext): Promise<ProviderSignIn> {
    const s = await this.ready();
    if (!s) throw new OidcError(404, "notOn", {}, "not-set-up");
    const inGroup = s.adminGroup ? identity.groups.includes(s.adminGroup) : null;
    let account = await this.options.findAccount(identity.email);
    if (!account) {
      if (!s.createAccounts)
        throw new OidcError(
          403,
          "unknownAccount",
          { email: identity.email, app: this.options.app ?? "the app" },
          "no-account",
        );
      const role: Role = (inGroup ?? s.newAccountRole === "admin") ? "admin" : "person";
      account = await this.options.accounts.create(SYSTEM, {
        email: identity.email,
        name: (identity.name || identity.email).slice(0, 200),
        role,
      });
    } else if (!account.locked && inGroup !== null && inGroup !== (account.role === "admin")) {
      try {
        account = await this.options.accounts.update(SYSTEM, account.id, {
          role: inGroup ? "admin" : "person",
        });
      } catch (e) {
        // The last active admin keeps the role.
        if (!(e instanceof Refused && e.code === "last-admin")) throw e;
      }
    }
    if (account.locked) throw new OidcError(403, "locked", {}, "locked");
    const pending = await this.options.sessions.rules?.secondStep(account);
    if (pending) return { account, pending };
    const started = await this.options.sessions.start(account, context);
    return { account, ...started };
  }

  /**
   * Both steps after the provider: callback, account, session; logged like any other sign-in
   * (`signin.provider`). Failures are logged with the reason and thrown as `OidcError`.
   */
  async complete(
    query: Record<string, string | undefined>,
    binding: string | undefined,
    context: RequestContext,
  ): Promise<ProviderSignIn & { next: string; reauth: boolean }> {
    let email: string | null = null;
    try {
      const { identity, next, reauth } = await this.callback(query, binding);
      email = identity.email;
      const r = await this.signIn(identity, context);
      await this.options.log?.record({
        actor: r.account.id,
        via: "session",
        viaId: r.session?.id ?? null,
        action: "signin.provider",
        target: r.account.id,
        result: "ok",
        details: { address: shortenAddress(context.address), ...(reauth ? { fresh: true } : {}) },
      });
      return { ...r, next, reauth };
    } catch (e) {
      const error = e instanceof OidcError ? e : null;
      await this.options.log?.record({
        actor: null,
        via: "session",
        viaId: null,
        action: "signin.provider",
        target: null,
        result: "refused",
        details: {
          address: shortenAddress(context.address),
          reason: failureCode(e),
          message: error ? text("en", error.key, error.values) : "error",
          ...(email ? { email } : {}),
        },
      });
      throw e;
    }
  }

  /** Address for signing out at the provider (RP-initiated logout), if switched on and offered. */
  async logoutUrl(postLogoutUri: string): Promise<string | null> {
    const s = await this.ready();
    if (!s || !s.logoutAtProvider) return null;
    return this.client.logoutUrl(s, postLogoutUri);
  }
}

/** The fixed code of a failure for the page; anything unexpected is `unknown`. */
export function failureCode(e: unknown): FailureCode {
  return e instanceof OidcError ? e.code : "unknown";
}
