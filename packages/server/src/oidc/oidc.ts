// From Ablago (motom001/dms), server/src/anmeldung/oidc.ts and server/src/konten/anmeldung.ts
// (anmeldenMitAnbieter, "lokalNurAdmins").
import { createHash, randomBytes } from "node:crypto";
import type { Accounts, Actor } from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { type ServerKey, seal, unseal } from "../seal.js";
import { hashToken } from "../secrets.js";
import { type RequestContext, type Sessions, shortenAddress } from "../signin/sessions.js";
import type { Account, Role, Session, ShortState } from "../store/types.js";
import {
  type FailureCode,
  type JsonWebKey,
  KeyMissing,
  OidcError,
  type ProviderIdentity,
  checkIssuer,
  identityFrom,
  providerMessage,
  verifyIdToken,
  withoutSlash,
} from "./id-token.js";
import { text } from "./texts.js";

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

/** Encrypts what the server must read back (the client secret, the open sign-ins). */
export interface SecretsPort {
  seal(plain: string): string;
  /** Null when the value cannot be opened (another key, changed value). */
  unseal(sealed: string): string | null;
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

/** The little of `fetch` the module needs, so that tests can play the provider. */
export type FetchPort = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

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

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
  token_endpoint_auth_methods_supported?: string[];
}

interface Pending {
  verifier: string;
  nonce: string;
  binding: string;
  redirectUri: string;
  next: string;
  /** A fresh sign-in (#42): the provider must ask again, and the answer must be recent. */
  reauth?: boolean;
}

const SETTINGS_KEY = "oidc";
/** How old the provider's authentication may be for a fresh sign-in (#42). */
const REAUTH_SECONDS = 5 * 60;
const PENDING = "oidc-pending";
const PENDING_MS = 10 * 60_000;
const STARTS = "oidc-starts";
const STARTS_MAX = 5000;
const CACHE_MS = 60 * 60_000;
const SYSTEM: Actor = { account: null, via: "system", viaId: null };

const b64url = (b: Buffer) => b.toString("base64url");

export interface OidcOptions {
  settings: SettingsPort;
  /** The store's short-lived state: open sign-ins (state, nonce, verifier) for 10 minutes. */
  short: ShortState;
  secrets: SecretsPort;
  /** Creates accounts and changes roles; called as the app itself (`system`). */
  accounts: Pick<Accounts, "create" | "update">;
  /** The account with this (lower case) e-mail address, for example `store.accounts.findByEmail`. */
  findAccount(email: string): Promise<Account | null>;
  sessions: Pick<Sessions, "start">;
  log?: Pick<AuditLog, "record">;
  fetch?: FetchPort;
  clock?: Clock;
  /** The app's name, in fixed sentences. Default "the app". */
  app?: string;
}

/**
 * Sign-in through an OpenID Connect provider (#39): authorization code flow with PKCE (S256), `state` and
 * `nonce`; the server checks the ID token's signature itself against the provider's keys (JWKS). Accounts are
 * matched by verified e-mail address; the app's second factor is not asked, the provider is responsible for it.
 */
export class Oidc {
  private discoveryCache: { d: Discovery; for: string; until: number } | null = null;
  private keysCache: { k: JsonWebKey[]; for: string; until: number; fetched: number } | null = null;
  private current: OidcSettings | null = null;
  private loadedAt = 0;
  private readonly clock: Clock;

  constructor(private readonly options: OidcOptions) {
    this.clock = options.clock ?? systemClock;
  }

  private async fetch(url: string, init?: Parameters<FetchPort>[1]) {
    const f = this.options.fetch ?? (fetch as unknown as FetchPort);
    try {
      return await f(url, { ...init, signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      throw new OidcError(502, "unreachable", {
        host: new URL(url).host,
        message: (e as Error).message,
      });
    }
  }

  async settings(): Promise<OidcSettings> {
    // Cached briefly; several processes see a change after at most 30 seconds.
    if (!this.current || this.clock() - this.loadedAt > 30_000) {
      this.current = {
        ...OIDC_DEFAULTS,
        ...((await this.options.settings.get<Partial<OidcSettings>>(SETTINGS_KEY)) ?? {}),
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
    if (next.issuer !== before.issuer) {
      this.discoveryCache = null;
      this.keysCache = null;
    }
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

  private async discovery(issuer: string, fresh = false): Promise<Discovery> {
    const c = this.discoveryCache;
    if (!fresh && c && c.for === issuer && c.until > this.clock()) return c.d;
    const r = await this.fetch(`${issuer}/.well-known/openid-configuration`);
    if (!r.ok) throw new OidcError(502, "discoveryMissing", { status: r.status });
    const d = (await r.json().catch(() => null)) as Discovery | null;
    if (!d || !d.authorization_endpoint || !d.token_endpoint || !d.jwks_uri)
      throw new OidcError(502, "discoveryIncomplete");
    if (withoutSlash(d.issuer ?? "") !== withoutSlash(issuer))
      throw new OidcError(502, "discoveryIssuer", { issuer: String(d.issuer).slice(0, 200) });
    this.discoveryCache = { d, for: issuer, until: this.clock() + CACHE_MS };
    return d;
  }

  private async keys(d: Discovery, renew = false): Promise<JsonWebKey[]> {
    const c = this.keysCache;
    const now = this.clock();
    if (!renew && c && c.for === d.jwks_uri && c.until > now) return c.k;
    // Fetch again at most once a minute (unknown kid).
    if (renew && c && c.for === d.jwks_uri && now - c.fetched < 60_000) return c.k;
    const r = await this.fetch(d.jwks_uri);
    if (!r.ok) throw new OidcError(502, "keysMissing", { status: r.status });
    const k = ((await r.json().catch(() => null)) as { keys?: JsonWebKey[] } | null)?.keys;
    if (!Array.isArray(k)) throw new OidcError(502, "keysUnreadable");
    this.keysCache = { k, for: d.jwks_uri, until: now + CACHE_MS, fetched: now };
    return k;
  }

  /** "Test connection": discovery and keys reachable. */
  async test(): Promise<{ issuer: string; logout: boolean; keys: number }> {
    const s = await this.settings();
    if (!s.issuer) throw new OidcError(422, "issuerFirst");
    const d = await this.discovery(s.issuer, true);
    const k = await this.keys(d);
    return { issuer: d.issuer, logout: Boolean(d.end_session_endpoint), keys: k.length };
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
    const d = await this.discovery(s.issuer);
    const starts = await this.options.short.count(STARTS, "all", PENDING_MS);
    if (starts.count > STARTS_MAX) throw new OidcError(429, "tooMany");
    const state = b64url(randomBytes(24));
    const nonce = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(32));
    const binding = b64url(randomBytes(24));
    const pending: Pending = {
      verifier,
      nonce,
      binding,
      redirectUri,
      next,
      ...(options.reauth ? { reauth: true } : {}),
    };
    await this.options.short.set(
      PENDING,
      hashToken(state),
      this.options.secrets.seal(JSON.stringify(pending)),
      this.clock() + PENDING_MS,
    );
    const u = new URL(d.authorization_endpoint);
    const q = {
      response_type: "code",
      client_id: s.clientId,
      redirect_uri: redirectUri,
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: b64url(createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
    };
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    // For a fresh sign-in the provider must ask again instead of answering from its own session.
    if (options.reauth) {
      u.searchParams.set("prompt", "login");
      u.searchParams.set("max_age", "0");
    }
    return { url: u.toString(), binding };
  }

  /** Step 2: back from the provider; redeems the code and returns the verified identity. */
  async callback(
    query: Record<string, string | undefined>,
    binding: string | undefined,
  ): Promise<{ identity: ProviderIdentity; next: string; reauth: boolean }> {
    const s = await this.ready();
    if (!s) throw new OidcError(404, "notOn", {}, "not-set-up");
    const entry = query.state
      ? await this.options.short.take(PENDING, hashToken(query.state))
      : null;
    const plain =
      typeof entry?.value === "string" ? this.options.secrets.unseal(entry.value) : null;
    const pending = plain ? (JSON.parse(plain) as Pending) : null;
    if (!pending) throw new OidcError(400, "expired", {}, "expired");
    if (!binding || binding !== pending.binding)
      throw new OidcError(400, "otherBrowser", {}, "other-browser");
    if (query.error)
      throw new OidcError(
        401,
        "providerRefused",
        { value: providerMessage(query.error, query.error_description) },
        "refused",
      );
    if (!query.code) throw new OidcError(400, "noCode", {}, "refused");
    const d = await this.discovery(s.issuer);
    const secret = s.clientSecret ? this.options.secrets.unseal(s.clientSecret) : "";
    if (secret === null) throw new OidcError(500, "secretUnreadable");
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code: query.code,
      redirect_uri: pending.redirectUri,
      code_verifier: pending.verifier,
    });
    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    };
    const methods = d.token_endpoint_auth_methods_supported ?? ["client_secret_basic"];
    if (!secret) body.set("client_id", s.clientId);
    else if (methods.includes("client_secret_basic"))
      headers.authorization = `Basic ${Buffer.from(
        `${encodeURIComponent(s.clientId)}:${encodeURIComponent(secret)}`,
      ).toString("base64")}`;
    else {
      body.set("client_id", s.clientId);
      body.set("client_secret", secret);
    }
    const r = await this.fetch(d.token_endpoint, {
      method: "POST",
      headers,
      body: body.toString(),
    });
    const answer = (await r.json().catch(() => null)) as {
      id_token?: string;
      error?: string;
      error_description?: string;
    } | null;
    if (!r.ok || typeof answer?.id_token !== "string") {
      throw new OidcError(502, "codeNotRedeemed", {
        value: answer?.error
          ? providerMessage(answer.error, answer.error_description)
          : `HTTP ${r.status}`,
      });
    }
    const check = {
      issuer: s.issuer,
      clientId: s.clientId,
      nonce: pending.nonce,
      now: this.clock(),
    };
    let claims: Record<string, unknown>;
    try {
      claims = verifyIdToken(answer.id_token, await this.keys(d), check);
    } catch (e) {
      // The provider rolled its keys: fetch them once more.
      if (!(e instanceof KeyMissing)) throw e;
      claims = verifyIdToken(answer.id_token, await this.keys(d, true), check);
    }
    // A fresh sign-in needs a recent authentication at the provider, when it says when (`auth_time`).
    if (pending.reauth && typeof claims.auth_time === "number") {
      if (this.clock() / 1000 - claims.auth_time > REAUTH_SECONDS)
        throw new OidcError(400, "expired", {}, "expired");
    }
    return {
      identity: identityFrom(claims, s.groupsClaim, { signInName: s.signInName }),
      next: pending.next,
      reauth: pending.reauth === true,
    };
  }

  /**
   * Matches the identity to an account and starts a session. Unknown addresses only when `createAccounts` is
   * on. With an admin group, the admin role follows the group at every sign-in: members get it, who no longer
   * belongs loses it (the last active admin keeps it). The app's second factor is not asked.
   */
  async signIn(
    identity: ProviderIdentity,
    context: RequestContext,
  ): Promise<{ account: Account; token: string; session: Session }> {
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
  ): Promise<{
    account: Account;
    token: string;
    session: Session;
    next: string;
    reauth: boolean;
  }> {
    let email: string | null = null;
    try {
      const { identity, next, reauth } = await this.callback(query, binding);
      email = identity.email;
      const r = await this.signIn(identity, context);
      await this.options.log?.record({
        actor: r.account.id,
        via: "session",
        viaId: r.session.id,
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
    try {
      const d = await this.discovery(s.issuer);
      if (!d.end_session_endpoint) return null;
      const u = new URL(d.end_session_endpoint);
      u.searchParams.set("client_id", s.clientId);
      u.searchParams.set("post_logout_redirect_uri", postLogoutUri);
      return u.toString();
    } catch {
      return null;
    }
  }
}

/** The fixed code of a failure for the page; anything unexpected is `unknown`. */
export function failureCode(e: unknown): FailureCode {
  return e instanceof OidcError ? e.code : "unknown";
}
