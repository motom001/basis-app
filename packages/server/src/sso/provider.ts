import { createHash } from "node:crypto";
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { Forbidden, Refused } from "../errors.js";
import { CODE_MS, type OAuthServer, REQUEST_MS, type ScopeInfo } from "../oauth/server.js";
import { hashToken } from "../secrets.js";
import { DEFAULT_FRESH_MS } from "../signin/sessions.js";
import type { Account, OAuthClient, Session, Store } from "../store/types.js";
import { SigningKeys } from "./keys.js";
import { type EventLog, SSO_KEYS, type SecretsPort, type SettingsPort } from "./ports.js";
import { texts } from "./texts.js";

/**
 * The `openid` scope. Add it to the scopes of the `OAuthServer` (`scopes: [...MCP_SCOPES, OPENID_SCOPE]`) so that
 * an app of this home can ask for it; the consent page shows its label. It gives no rights at the MCP endpoint.
 */
export const OPENID_SCOPE: ScopeInfo = {
  name: "openid",
  label: { en: texts.en.scopeOpenId, de: texts.de.scopeOpenId },
};

/** An ID token is redeemed at once by the other app; it works this long. */
export const ID_TOKEN_MS = 10 * 60_000;
/** The longest `nonce` kept. */
const MAX_NONCE = 512;
const NONCE = "sso.nonce";
const NOT_FOR_THIS_APP = "openid:not-for-this-app";

/** The claims both the ID token and `userinfo` carry about the person. */
export interface PersonClaims {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  /** A hint for the other app, which maps it to its own rights: `["admin"]` for admins by default. */
  groups: string[];
  /** The role in this installation, also only a hint. */
  role: Account["role"];
}

export interface IdentityProviderOptions {
  /** The authorization server that issues the codes and tokens; its issuer is the `iss` of the ID tokens. */
  oauth: OAuthServer;
  /** Accounts (claims), sessions (`auth_time`), OAuth clients (the flag) and short-lived state (`nonce`). */
  store: Pick<Store, "accounts" | "sessions" | "oauth" | "short">;
  /** Keys used: `sso.keys`, `sso.apps`. */
  settings: SettingsPort;
  /** Seals the private signing key: `serverKeySecrets(serverKey)` or `encryption.secrets(SIGNING_KEY_PURPOSE)`. */
  secrets: SecretsPort;
  log?: EventLog;
  clock?: () => number;
  /** The groups claim of a person; default `["admin"]` for admins, else none. */
  groups?: (account: Account) => string[];
}

/** A fixed app as the admin page lists it. */
export interface HomeAppView {
  id: string;
  name: string;
  redirectUris: string[];
  homeApp: boolean;
}

const b64sha256Half = (value: string) =>
  createHash("sha256").update(value).digest().subarray(0, 16).toString("base64url");

/**
 * One app as identity provider for the other apps of the home (#32, ADR 0001 decision 10): the OAuth 2.1
 * authorization server also answers OpenID Connect. For apps an admin marked as "app of this home" that ask for
 * the `openid` scope, the token endpoint adds a signed ID token (ES256), and `userinfo` answers for their access
 * tokens. Apps that registered themselves (MCP connectors) never get one. Each app still decides its own rights.
 */
export class IdentityProvider {
  readonly issuer: string;
  readonly keys: SigningKeys;
  private readonly clock: () => number;

  constructor(private readonly options: IdentityProviderOptions) {
    if (!options.oauth.scopes.some((s) => s.name === OPENID_SCOPE.name)) {
      throw new Error("Add OPENID_SCOPE to the scopes of the OAuthServer");
    }
    this.issuer = options.oauth.issuer;
    this.clock = options.clock ?? Date.now;
    this.keys = new SigningKeys(options.settings, options.secrets, this.clock, options.log);
  }

  // ---- metadata --------------------------------------------------------------------------------------------

  /** OpenID Connect Discovery 1.0, at `/.well-known/openid-configuration`: the OAuth metadata plus OIDC. */
  discovery(): Record<string, unknown> {
    const i = this.issuer;
    return {
      ...this.options.oauth.metadata(),
      jwks_uri: `${i}/oauth/jwks`,
      userinfo_endpoint: `${i}/oauth/userinfo`,
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["ES256"],
      claims_supported: [
        "iss",
        "sub",
        "aud",
        "exp",
        "iat",
        "auth_time",
        "nonce",
        "at_hash",
        "email",
        "email_verified",
        "name",
        "groups",
        "role",
      ],
      claims_parameter_supported: false,
      request_parameter_supported: false,
      request_uri_parameter_supported: false,
    };
  }

  jwks() {
    return this.keys.jwks();
  }

  // ---- apps of this home -----------------------------------------------------------------------------------

  private async marked(): Promise<string[]> {
    return (await this.options.settings.get<string[]>(SSO_KEYS.apps)) ?? [];
  }

  /** May this app get ID tokens? Only a fixed app an admin marked. */
  async isHomeApp(clientId: string | null | undefined): Promise<boolean> {
    if (!clientId) return false;
    if (!(await this.marked()).includes(clientId)) return false;
    const client = await this.options.store.oauth.getClient(clientId);
    return client?.source === "fixed";
  }

  /** The fixed apps with their flag, for the admin page. */
  async apps(actor: Actor): Promise<HomeAppView[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    const marked = await this.marked();
    const fixed: OAuthClient[] = await this.options.store.oauth.listClients("fixed");
    return fixed.map((c) => ({
      id: c.id,
      name: c.name,
      redirectUris: c.redirectUris,
      homeApp: marked.includes(c.id),
    }));
  }

  /** Marks a fixed app as "app of this home", or takes the mark away. Needs a fresh sign-in. */
  async setHomeApp(actor: Actor, clientId: string, on: boolean): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    const client = await this.options.store.oauth.getClient(clientId);
    if (!client) throw new Refused("not-found");
    if (client.source !== "fixed") throw new Refused("invalid");
    const fixed = new Set((await this.options.store.oauth.listClients("fixed")).map((c) => c.id));
    const rest = (await this.marked()).filter((id) => id !== clientId && fixed.has(id));
    await this.options.settings.set(SSO_KEYS.apps, on ? [...rest, clientId] : rest);
    await this.options.log?.record({
      action: "sso.app",
      actor: actor.account?.id ?? null,
      details: { client: clientId, homeApp: on },
    });
  }

  /** The keys for the admin page: id and age, never the key itself. */
  async keyInfo(actor: Actor): Promise<{ kid: string; createdAt: number; current: boolean }[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    const ring = await this.keys.ring();
    return [
      { kid: ring.current.kid, createdAt: ring.current.createdAt, current: true },
      ...(ring.previous
        ? [{ kid: ring.previous.kid, createdAt: ring.previous.createdAt, current: false }]
        : []),
    ];
  }

  /** A new signing key; the last one stays published. Needs a fresh sign-in. */
  async rotateKey(actor: Actor): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    const ring = await this.keys.rotate();
    await this.options.log?.record({
      action: "sso.key.rotate",
      actor: actor.account?.id ?? null,
      details: { kid: ring.current.kid },
    });
  }

  /** Forgets the key kept in memory (after a server key change). */
  forget(): void {
    this.keys.forget();
  }

  // ---- the flow --------------------------------------------------------------------------------------------

  /**
   * Before `/oauth/authorize`: for an app of this home that asks for `openid`, keeps the `nonce` with the PKCE
   * challenge, so the token endpoint can put it into the ID token. For every other app `openid` is taken out of
   * the scope, so it neither shows on the consent page nor lands in the connection; asked alone, the app gets
   * `invalid_scope`. Returns the parameters to
   * pass on, or null when they stay as they are.
   */
  async beforeAuthorize(params: URLSearchParams): Promise<URLSearchParams | null> {
    const clientId = params.get("client_id");
    const words = (params.get("scope") ?? "").split(/\s+/u).filter(Boolean);
    if (await this.isHomeApp(clientId)) {
      const nonce = params.get("nonce");
      const challenge = params.get("code_challenge");
      if (words.includes("openid") && nonce && nonce.length <= MAX_NONCE && challenge) {
        await this.options.store.short.set(
          NONCE,
          hashToken(`${clientId} ${challenge}`),
          nonce,
          this.clock() + REQUEST_MS + CODE_MS,
        );
      }
      return null;
    }
    const named = words.filter((w) => w !== "openid" && w !== "offline_access");
    if (named.length > 0 && !words.includes("openid")) return null;
    if (named.length === 0 && words.includes("openid")) {
      // Only `openid`, from an app that may not have it: a scope no server knows, so the app gets `invalid_scope`.
      const out = new URLSearchParams(params);
      out.set("scope", NOT_FOR_THIS_APP);
      return out;
    }
    const others = this.options.oauth.scopes
      .map((s) => s.name)
      .filter((n) => n !== OPENID_SCOPE.name);
    const scope = [
      ...(named.length > 0 ? named : others),
      ...(words.includes("offline_access") ? ["offline_access"] : []),
    ];
    const out = new URLSearchParams(params);
    out.set("scope", scope.join(" "));
    return out;
  }

  /** What the person is, as the other apps see it. */
  claimsOf(account: Account): PersonClaims {
    return {
      sub: account.id,
      email: account.email,
      // Addresses are set by an admin or by the person through an invitation sent to them.
      email_verified: true,
      name: account.name,
      groups: this.options.groups
        ? this.options.groups(account)
        : account.role === "admin"
          ? ["admin"]
          : [],
      role: account.role,
    };
  }

  /**
   * The ID token for a code just redeemed: `codeInfo` read before the token endpoint, `accessToken` from its
   * answer. Null when the code was not for `openid`, the app is no app of this home, or the person is gone.
   */
  async idToken(
    code: NonNullable<Awaited<ReturnType<OAuthServer["codeInfo"]>>>,
    accessToken: string,
  ): Promise<string | null> {
    if (!code.scopes.includes(OPENID_SCOPE.name)) return null;
    if (!(await this.isHomeApp(code.clientId))) return null;
    const account = await this.options.store.accounts.get(code.accountId);
    if (!account || account.locked) return null;
    const nonce = await this.options.store.short.take(
      NONCE,
      hashToken(`${code.clientId} ${code.challenge}`),
    );
    const session = code.sessionId ? await this.options.store.sessions.get(code.sessionId) : null;
    const now = this.clock();
    const s = (ms: number) => Math.floor(ms / 1000);
    const token = await this.keys.sign({
      iss: this.issuer,
      aud: code.clientId,
      exp: s(now + ID_TOKEN_MS),
      iat: s(now),
      auth_time: s(lastSignIn(session, now)),
      ...(typeof nonce?.value === "string" && { nonce: nonce.value }),
      at_hash: b64sha256Half(accessToken),
      ...this.claimsOf(account),
    });
    await this.options.log?.record({
      action: "sso.id-token",
      actor: account.id,
      details: { client: code.clientId },
    });
    return token;
  }

  /** OpenID Connect `userinfo` for an access token of an app of this home with `openid`. */
  async userinfo(
    token: string | null,
  ): Promise<
    | { ok: true; claims: PersonClaims }
    | { ok: false; status: 401 | 403; error: "invalid_token" | "insufficient_scope" }
  > {
    const access = await this.options.oauth.authenticate(token);
    if (!access) return { ok: false, status: 401, error: "invalid_token" };
    if (!access.scopes.includes(OPENID_SCOPE.name) || !(await this.isHomeApp(access.client.id))) {
      return { ok: false, status: 403, error: "insufficient_scope" };
    }
    return { ok: true, claims: this.claimsOf(access.account) };
  }
}

/**
 * When the person last proved who they are in this session: its start, or the last fresh confirmation (#42),
 * which keeps the session fresh for `DEFAULT_FRESH_MS` from then on.
 */
function lastSignIn(session: Session | null, now: number): number {
  if (!session) return now;
  const confirmed = session.freshUntil === null ? 0 : session.freshUntil - DEFAULT_FRESH_MS;
  return Math.min(now, Math.max(session.createdAt, confirmed));
}
