// From Ablago (motom001/dms), server/src/anmeldung/oidc.ts.
import { createHash, randomBytes } from "node:crypto";
import { type Clock, systemClock } from "../clock.js";
import { hashToken, sameSecret } from "../secrets.js";
import type { ShortState } from "../store/types.js";
import {
  type JsonWebKey,
  KeyMissing,
  OidcError,
  providerMessage,
  verifyIdToken,
  withoutSlash,
} from "./id-token.js";

/**
 * The conversation with an OpenID Connect provider without accounts, sessions and settings (#569): authorization
 * code flow with PKCE (S256), `state` and `nonce`; the ID token's signature is checked here against the provider's
 * keys (JWKS). `Oidc` is built on it; an app with its own accounts takes the claims and decides itself who that is.
 */

/** Encrypts what the server must read back (the client secret, the open sign-ins). */
export interface SecretsPort {
  seal(plain: string): string;
  /** Null when the value cannot be opened (another key, changed value). */
  unseal(sealed: string): string | null;
}

export type FetchPurpose = "discovery" | "keys" | "token";

/** The little of `fetch` the module needs, so that tests can play the provider. */
export type FetchPort = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
  /** What the request is for, so that an app can measure it. */
  purpose?: FetchPurpose,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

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

/** How old the provider's authentication may be for a fresh sign-in (#42). */
const REAUTH_SECONDS = 5 * 60;
const PENDING = "oidc-pending";
const PENDING_MS = 10 * 60_000;
const STARTS = "oidc-starts";
const STARTS_MAX = 5000;
const CACHE_MS = 60 * 60_000;

const b64url = (b: Buffer) => b.toString("base64url");

/** What the client needs to know of the provider; the stored settings (`OidcSettings`) fit. */
export interface ProviderAccess {
  /** Without slash at the end (`checkIssuer`). */
  issuer: string;
  clientId: string;
  /** Sealed with the `SecretsPort`; empty for a public client. */
  clientSecret: string;
}

export interface OidcClientOptions {
  /** Open sign-ins (state, nonce, verifier) for ten minutes. */
  short: ShortState;
  secrets: SecretsPort;
  fetch?: FetchPort;
  clock?: Clock;
}

export class OidcClient {
  private discoveryCache: { d: Discovery; for: string; until: number } | null = null;
  private keysCache: { k: JsonWebKey[]; for: string; until: number; fetched: number } | null = null;
  private readonly clock: Clock;

  constructor(private readonly options: OidcClientOptions) {
    this.clock = options.clock ?? systemClock;
  }

  /** Forgets the provider's configuration and keys, for example when the issuer changed. */
  forget(): void {
    this.discoveryCache = null;
    this.keysCache = null;
  }

  private async fetch(url: string, purpose: FetchPurpose, init?: Parameters<FetchPort>[1]) {
    const f: FetchPort = this.options.fetch ?? ((u, i) => (fetch as unknown as FetchPort)(u, i));
    try {
      return await f(url, { ...init, signal: AbortSignal.timeout(15_000) }, purpose);
    } catch (e) {
      throw new OidcError(502, "unreachable", {
        host: new URL(url).host,
        message: (e as Error).message,
      });
    }
  }

  private async discovery(issuer: string, fresh = false): Promise<Discovery> {
    const c = this.discoveryCache;
    if (!fresh && c && c.for === issuer && c.until > this.clock()) return c.d;
    const r = await this.fetch(`${issuer}/.well-known/openid-configuration`, "discovery");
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
    const r = await this.fetch(d.jwks_uri, "keys");
    if (!r.ok) throw new OidcError(502, "keysMissing", { status: r.status });
    const k = ((await r.json().catch(() => null)) as { keys?: JsonWebKey[] } | null)?.keys;
    if (!Array.isArray(k)) throw new OidcError(502, "keysUnreadable");
    this.keysCache = { k, for: d.jwks_uri, until: now + CACHE_MS, fetched: now };
    return k;
  }

  /** Discovery and keys reachable? For a "Test connection" button. */
  async test(issuer: string): Promise<{ issuer: string; logout: boolean; keys: number }> {
    const d = await this.discovery(issuer, true);
    const k = await this.keys(d);
    return { issuer: d.issuer, logout: Boolean(d.end_session_endpoint), keys: k.length };
  }

  /**
   * Step 1: the address at the provider. `binding` goes into a short cookie, so that a sign-in started in
   * another browser cannot be completed here (login CSRF). `reauth`: the provider must ask again.
   */
  async start(
    s: Pick<ProviderAccess, "issuer" | "clientId">,
    redirectUri: string,
    { next = "/", reauth = false }: { next?: string; reauth?: boolean } = {},
  ): Promise<{ url: string; binding: string }> {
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
      ...(reauth ? { reauth: true } : {}),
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
    if (reauth) {
      u.searchParams.set("prompt", "login");
      u.searchParams.set("max_age", "0");
    }
    return { url: u.toString(), binding };
  }

  /**
   * Step 2: back from the provider; redeems the code once and returns the checked claims of the ID token.
   * `accessToken` is for a request right now (a picture), it is not stored.
   */
  async redeem(
    s: ProviderAccess,
    query: Record<string, string | undefined>,
    binding: string | undefined,
  ): Promise<{
    claims: Record<string, unknown>;
    accessToken: string | null;
    next: string;
    reauth: boolean;
  }> {
    const entry = query.state
      ? await this.options.short.take(PENDING, hashToken(query.state))
      : null;
    const plain =
      typeof entry?.value === "string" ? this.options.secrets.unseal(entry.value) : null;
    const pending = plain ? (JSON.parse(plain) as Pending) : null;
    if (!pending) throw new OidcError(400, "expired", {}, "expired");
    if (!binding || !sameSecret(binding, pending.binding))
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
    const r = await this.fetch(d.token_endpoint, "token", {
      method: "POST",
      headers,
      body: body.toString(),
    });
    const answer = (await r.json().catch(() => null)) as {
      id_token?: string;
      access_token?: string;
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
      claims,
      accessToken: typeof answer.access_token === "string" ? answer.access_token : null,
      next: pending.next,
      reauth: pending.reauth === true,
    };
  }

  /** Address for signing out at the provider (RP-initiated logout); null when it offers none or cannot be reached. */
  async logoutUrl(
    s: Pick<ProviderAccess, "issuer" | "clientId">,
    postLogoutUri: string,
  ): Promise<string | null> {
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
