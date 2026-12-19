import { type Actor, isAdmin, refuseSignedInAs, requireFresh } from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newId, newToken, sameSecret } from "../secrets.js";
import type { Account, OAuthAuthMethod, OAuthClient, OAuthGrant, Store } from "../store/types.js";
import {
  type FetchDocument,
  fetchDocument,
  isDocumentId,
  readDocument,
} from "./client-document.js";
import { CHALLENGE, pkceMatches } from "./pkce.js";
import { goodRedirect, hostOf, isLoopback, redirectAllowed, withParams } from "./redirects.js";
import { withoutSlash } from "../trim.js";

/**
 * The OAuth 2.1 authorization server for MCP connectors (#20, #21, #22), taken over from DomusVox
 * (`packages/hub/src/oauth.ts`) and adapted to the store, the accounts and the log of this package.
 *
 * An app such as Claude adds the installation as a connector by its address alone. It finds the endpoints
 * through the metadata (RFC 9728, RFC 8414), registers itself (RFC 7591) or names a metadata document as its
 * client id, and sends the person's browser to `/oauth/authorize` with PKCE. The person signs in, sees the
 * consent page and says what the app may do. The app then gets an access token that acts as that person, never
 * with more than the person may do, and a refresh token that is replaced on every use.
 *
 * Only hashes of codes and tokens are kept. Codes and open requests live in the short-lived state; apps and
 * connections in the store. A person who is locked or deleted takes every connection along (`endAccount`).
 */

export const ACCESS_PREFIX = "bas_at_";
export const REFRESH_PREFIX = "bas_rt_";
const CODE_PREFIX = "bas_c_";
const CLIENT_PREFIX = "bas_cl_";
const SECRET_PREFIX = "bas_cs_";

/** An access token works one hour. */
export const ACCESS_MS = 3600_000;
/** A refresh token ends after 90 days without use. */
export const REFRESH_MS = 90 * 24 * 3600_000;
/** The code goes back to the app at once; it works once and this long. */
export const CODE_MS = 2 * 60_000;
/** The person has this long to sign in and say yes. */
export const REQUEST_MS = 15 * 60_000;
/** Self-registered apps kept; the oldest without a connection go first. */
export const MAX_CLIENTS = 200;
/** A metadata document is read again after this long. */
export const DOCUMENT_MS = 24 * 3600_000;
/** `lastUsedAt` is written at most this often. */
const TOUCH_MS = 5 * 60_000;

const AUTH_METHODS: readonly OAuthAuthMethod[] = [
  "none",
  "client_secret_post",
  "client_secret_basic",
];

/** A right an app can ask for. The label is shown on the consent page. */
export interface ScopeInfo {
  name: string;
  label: { en: string; de: string };
  /** Lets an app change things: giving it needs a fresh sign-in (#42). */
  writes?: boolean;
}

/** The default scopes of an MCP endpoint; rights per tool (#25) build on them. */
export const MCP_SCOPES: readonly ScopeInfo[] = [
  { name: "mcp:read", label: { en: "Read your data", de: "Deine Daten lesen" } },
  {
    name: "mcp:write",
    label: { en: "Make changes on your behalf", de: "In deinem Namen Änderungen vornehmen" },
    writes: true,
  },
];

export interface OAuthOptions {
  /** The public address of the installation, for example `https://demo.example`. */
  issuer: string;
  /** Path of the MCP endpoint, the protected resource. Default `/mcp`. */
  resourcePath?: string;
  /** Name of the resource in its metadata. */
  resourceName?: string;
  scopes?: readonly ScopeInfo[];
  /** The scopes this person may give an app. Default: every scope. */
  scopesFor?: (account: Account) => readonly string[];
  /** The consent page; `/oauth/authorize` sends the browser there with `?request=…`. Default `/oauth/consent`. */
  consentPath?: string;
  /** Accept client ID metadata documents. Off by default; `fetch` replaces the network in tests. */
  metadataDocuments?: boolean | { fetch: FetchDocument };
  /**
   * New AI assistants (#299): `window` (default) accepts a new one only while an admin has opened pairing, like
   * pairing a Zigbee device; `open` accepts every one, as before. An AI assistant a person has already approved
   * (same app, same return address) and one an admin set up always connect.
   */
  pairing?: "window" | "open";
  clock?: Clock;
}

/** How long pairing stays open by default, and the most an admin may choose (#299). */
export const PAIRING_SECONDS = 120;
export const PAIRING_MAX_SECONDS = 600;
const PAIRING_KEY = "oauth.pairing-until";

/** Whether new AI assistants are accepted now (#299). */
export interface PairingState {
  mode: "window" | "open";
  /** Until when pairing is open (ms); null when closed. Always null in mode `open`. */
  until: number | null;
}

/** An OAuth error with its code (RFC 6749 5.2) and a short description in English. */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly status = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}

interface OpenRequest {
  clientId: string;
  redirectUri: string;
  state?: string;
  challenge: string;
  scopes: string[];
  resource: string;
  /** `prompt=login` or `max_age=0` (OpenID Connect): the person must have signed in just now (#42). */
  reauth?: boolean;
}

interface OpenCode extends OpenRequest {
  accountId: string;
  /** The session that said yes. */
  sessionId: string | null;
}

/** What the consent page shows before the person says yes. */
export interface ConsentInfo {
  app: string;
  /** Where the app takes its sign-in back to, for example `claude.ai`. */
  host: string;
  /** The app takes the sign-in to this computer only. */
  loopback: boolean;
  /** How the app is known: set up by an admin, or registered itself. */
  source: OAuthClient["source"];
  /** The scopes the app asked for and this person may give, in the order of the options. */
  scopes: ScopeInfo[];
  /** A new AI assistant while pairing is closed (#299): the page offers no "Allow". */
  blocked: boolean;
}

export type TokenAnswer =
  | {
      ok: true;
      body: {
        access_token: string;
        token_type: "Bearer";
        expires_in: number;
        refresh_token: string;
        scope: string;
      };
    }
  | { ok: false; status: number; error: string; description: string };

/** The access a bearer token gives at the MCP endpoint. */
export interface OAuthAccess {
  account: Account;
  grant: OAuthGrant;
  client: OAuthClient;
  /** The scopes in force now: agreed to, and still allowed for the person. */
  scopes: string[];
  /** For services and the log: acting through this connection. */
  actor: Actor;
}

/** A connected app as the person (or an admin) sees it. */
export interface Connection {
  id: string;
  app: string;
  host: string;
  accountId: string;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

export class OAuthServer {
  readonly issuer: string;
  readonly resource: string;
  readonly scopes: readonly ScopeInfo[];
  private readonly clock: Clock;
  private readonly fetchDoc: FetchDocument | null;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly options: OAuthOptions,
  ) {
    this.issuer = withoutSlash(options.issuer);
    this.resource = this.issuer + (options.resourcePath ?? "/mcp");
    this.scopes = options.scopes ?? MCP_SCOPES;
    this.clock = options.clock ?? systemClock;
    const docs = options.metadataDocuments;
    this.fetchDoc = docs === true ? fetchDocument : docs ? docs.fetch : null;
  }

  // ---- metadata --------------------------------------------------------------------------------------------

  /** RFC 8414, at `/.well-known/oauth-authorization-server`. */
  metadata(): Record<string, unknown> {
    const i = this.issuer;
    return {
      issuer: i,
      authorization_endpoint: `${i}/oauth/authorize`,
      token_endpoint: `${i}/oauth/token`,
      registration_endpoint: `${i}/oauth/register`,
      revocation_endpoint: `${i}/oauth/revoke`,
      scopes_supported: [...this.scopes.map((s) => s.name), "offline_access"],
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: AUTH_METHODS,
      revocation_endpoint_auth_methods_supported: AUTH_METHODS,
      authorization_response_iss_parameter_supported: true,
      ...(this.fetchDoc && { client_id_metadata_document_supported: true }),
    };
  }

  /** Where the resource metadata is, for `WWW-Authenticate` (RFC 9728 5.1). */
  get resourceMetadataUrl(): string {
    return `${this.issuer}/.well-known/oauth-protected-resource${new URL(this.resource).pathname}`;
  }

  /** RFC 9728, at `/.well-known/oauth-protected-resource/mcp`. */
  resourceMetadata(): Record<string, unknown> {
    return {
      resource: this.resource,
      authorization_servers: [this.issuer],
      scopes_supported: this.scopes.map((s) => s.name),
      bearer_methods_supported: ["header"],
      ...(this.options.resourceName && { resource_name: this.options.resourceName }),
    };
  }

  /** The `WWW-Authenticate` value for a 401 (no or bad token) or a 403 (`insufficient_scope`). */
  challenge(error?: "invalid_token" | "insufficient_scope", scope?: readonly string[]): string {
    const parts = [`resource_metadata="${this.resourceMetadataUrl}"`];
    if (error) parts.push(`error="${error}"`);
    if (scope?.length) parts.push(`scope="${scope.join(" ")}"`);
    return `Bearer ${parts.join(", ")}`;
  }

  // ---- apps ------------------------------------------------------------------------------------------------

  /** Return addresses an admin allows; null allows every good address. */
  async allowedRedirects(): Promise<string[] | null> {
    return this.store.settings.get<string[]>("oauth.redirects");
  }

  async setAllowedRedirects(actor: Actor, list: readonly string[] | null): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    if (list !== null && !list.every(goodRedirect)) throw new Refused("invalid");
    await this.store.settings.set("oauth.redirects", list === null ? null : [...new Set(list)]);
    await this.record(actor, "oauth.redirects", null, "ok", { count: list?.length ?? null });
  }

  /** RFC 7591: an app registers itself. Throws `OAuthError` for a bad request. */
  async register(data: unknown): Promise<Record<string, unknown>> {
    const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    const uris = d.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) {
      throw new OAuthError("invalid_redirect_uri", "redirect_uris: one to ten addresses");
    }
    const allowed = await this.allowedRedirects();
    if (!uris.every((u) => typeof u === "string" && redirectAllowed(u, allowed))) {
      throw new OAuthError(
        "invalid_redirect_uri",
        "redirect_uris: https, a loopback or an app's own scheme that this installation allows",
      );
    }
    const method = d.token_endpoint_auth_method ?? "client_secret_basic";
    if (!(AUTH_METHODS as readonly unknown[]).includes(method)) {
      throw new OAuthError("invalid_client_metadata", "token_endpoint_auth_method not supported");
    }
    const grantTypes = d.grant_types ?? ["authorization_code"];
    if (
      !Array.isArray(grantTypes) ||
      !grantTypes.every((g) => g === "authorization_code" || g === "refresh_token")
    ) {
      throw new OAuthError("invalid_client_metadata", "Only authorization_code and refresh_token");
    }
    const responseTypes = d.response_types ?? ["code"];
    if (!Array.isArray(responseTypes) || !responseTypes.every((r) => r === "code")) {
      throw new OAuthError("invalid_client_metadata", "Only response type code");
    }
    const auth = method as OAuthAuthMethod;
    const secret = auth === "none" ? null : newToken(SECRET_PREFIX);
    const now = this.clock();
    const client: OAuthClient = {
      id: newToken(CLIENT_PREFIX).slice(0, CLIENT_PREFIX.length + 22),
      name: cleanAppName(d.client_name),
      redirectUris: uris as string[],
      auth,
      secretHash: secret === null ? null : hashToken(secret),
      source: "registered",
      createdAt: now,
      fetchedAt: null,
    };
    await this.store.oauth.putClient(client);
    await this.store.oauth.pruneClients(MAX_CLIENTS);
    await this.log.record({
      actor: null,
      via: "api",
      viaId: null,
      action: "oauth.register",
      target: client.id,
      result: "ok",
      details: { name: client.name, hosts: client.redirectUris.map(hostOf), auth },
    });
    return {
      client_id: client.id,
      client_id_issued_at: Math.floor(now / 1000),
      ...(secret !== null && { client_secret: secret, client_secret_expires_at: 0 }),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: auth,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    };
  }

  /**
   * An app set up by an admin, for apps that take a fixed client ID and secret (Claude: "Advanced settings" of
   * a custom connector). The secret is shown once; `confidential: false` makes a public app without secret.
   */
  async createFixedClient(
    actor: Actor,
    input: { name: string; redirectUris: readonly string[]; confidential?: boolean },
  ): Promise<{ client: OAuthClient; secret: string | null }> {
    if (!isAdmin(actor)) throw new Forbidden();
    const uris = [...new Set(input.redirectUris)];
    if (uris.length === 0 || uris.length > 10 || !uris.every(goodRedirect)) {
      throw new Refused("invalid");
    }
    const secret = input.confidential === false ? null : newToken(SECRET_PREFIX);
    const client: OAuthClient = {
      id: newToken(CLIENT_PREFIX).slice(0, CLIENT_PREFIX.length + 22),
      name: cleanAppName(input.name),
      redirectUris: uris,
      auth: secret === null ? "none" : "client_secret_post",
      secretHash: secret === null ? null : hashToken(secret),
      source: "fixed",
      createdAt: this.clock(),
      fetchedAt: null,
    };
    await this.store.oauth.putClient(client);
    await this.record(actor, "oauth.client.create", client.id, "ok", { name: client.name });
    return { client, secret };
  }

  async listClients(actor: Actor): Promise<OAuthClient[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    return this.store.oauth.listClients();
  }

  /** Removes an app and every connection of it. */
  async deleteClient(actor: Actor, id: string): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    if (!(await this.store.oauth.deleteClient(id))) throw new Refused("not-found");
    await this.record(actor, "oauth.client.delete", id, "ok", {});
  }

  /** The app behind a client id: stored, or read from its metadata document. Null when unknown. */
  private async client(id: string | null | undefined): Promise<OAuthClient | null> {
    if (!id || id.length > 500) return null;
    const known = await this.store.oauth.getClient(id);
    const now = this.clock();
    if (known && (known.source !== "metadata" || now - (known.fetchedAt ?? 0) < DOCUMENT_MS)) {
      return known;
    }
    if (!this.fetchDoc || !isDocumentId(id)) return known?.source === "metadata" ? null : known;
    let doc;
    try {
      doc = readDocument(id, await this.fetchDoc(id));
    } catch (error) {
      await this.log.record({
        actor: null,
        via: "api",
        viaId: null,
        action: "oauth.document",
        target: id,
        result: "failed",
        details: { reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" },
      });
      return null;
    }
    const client: OAuthClient = {
      id,
      name: cleanAppName(doc.name),
      redirectUris: doc.redirectUris,
      auth: "none",
      secretHash: null,
      source: "metadata",
      createdAt: known?.createdAt ?? now,
      fetchedAt: now,
    };
    await this.store.oauth.putClient(client);
    if (!known) await this.store.oauth.pruneClients(MAX_CLIENTS);
    return client;
  }

  // ---- authorization ---------------------------------------------------------------------------------------

  /**
   * Checks an authorization request and returns where the browser goes: the consent page with the request's
   * id, or back to the app with an error. Throws `OAuthError` for an unknown app or return address, which must
   * not be redirected to.
   */
  async authorize(params: URLSearchParams): Promise<{ redirect: string }> {
    const client = await this.client(params.get("client_id"));
    if (!client) throw new OAuthError("invalid_client", "This app is not known.");
    const asked = params.get("redirect_uri");
    if (asked === null && client.redirectUris.length !== 1) {
      throw new OAuthError("invalid_request", "redirect_uri is missing.");
    }
    const redirectUri = asked ?? client.redirectUris[0]!;
    const allowed = await this.allowedRedirects();
    if (
      !redirectAllowed(redirectUri, client.redirectUris) ||
      (client.source !== "fixed" && !redirectAllowed(redirectUri, allowed))
    ) {
      throw new OAuthError("invalid_request", "This return address is not registered for the app.");
    }
    const state = params.get("state") ?? undefined;
    const back = (error: string, description: string) => ({
      redirect: withParams(redirectUri, {
        error,
        error_description: description,
        state,
        iss: this.issuer,
      }),
    });
    if (params.get("response_type") !== "code") {
      return back("unsupported_response_type", "Only code");
    }
    const challenge = params.get("code_challenge") ?? "";
    if (params.get("code_challenge_method") !== "S256" || !CHALLENGE.test(challenge)) {
      return back("invalid_request", "PKCE with S256 is required");
    }
    const target = params.get("resource");
    if (target !== null && !sameResource(target, this.resource)) {
      return back("invalid_target", "This server is not that resource");
    }
    const scopes = this.askedScopes(params.get("scope"));
    if (scopes.length === 0) return back("invalid_scope", "None of these scopes is known");
    const id = newToken("").slice(0, 32);
    const request: OpenRequest = {
      clientId: client.id,
      redirectUri,
      ...(state !== undefined && { state }),
      challenge,
      scopes,
      resource: this.resource,
      ...((params.get("prompt") ?? "").split(" ").includes("login") || params.get("max_age") === "0"
        ? { reauth: true }
        : {}),
    };
    await this.store.short.set("oauth.request", id, request, this.clock() + REQUEST_MS);
    const consent = new URL(this.options.consentPath ?? "/oauth/consent", this.issuer);
    consent.searchParams.set("request", id);
    return { redirect: consent.href };
  }

  /** The known scopes a scope string asks for, in the order of the options; none named means all. */
  private askedScopes(scope: string | null): string[] {
    const words = (scope ?? "").split(/\s+/u).filter(Boolean);
    const known = this.scopes.map((s) => s.name);
    const named = words.filter((w) => w !== "offline_access");
    if (named.length === 0) return known;
    return known.filter((k) => named.includes(k));
  }

  private scopesOf(account: Account): string[] {
    if (account.locked) return [];
    const all = this.scopes.map((s) => s.name);
    const may = this.options.scopesFor ? this.options.scopesFor(account) : all;
    return all.filter((s) => may.includes(s));
  }

  /** A signed-in person in their browser; connections are never made through other connections. */
  private person(actor: Actor): Account {
    if (actor.account === null || actor.via !== "session") throw new Forbidden();
    // Connected apps belong to the person, never to an admin signed in as them (#347).
    refuseSignedInAs(actor);
    return actor.account;
  }

  /** What an open request asks of this person; null once it is gone. */
  async request(actor: Actor, id: string): Promise<ConsentInfo | null> {
    const account = this.person(actor);
    const entry = await this.store.short.get("oauth.request", id);
    if (!entry) return null;
    const r = entry.value as OpenRequest;
    const client = await this.store.oauth.getClient(r.clientId);
    if (!client) return null;
    const may = this.scopesOf(account);
    return {
      app: client.name,
      host: hostOf(r.redirectUri),
      loopback: isLoopback(r.redirectUri),
      source: client.source,
      scopes: this.scopes.filter((s) => r.scopes.includes(s.name) && may.includes(s.name)),
      blocked: !(await this.mayConnect(account.id, client, r.redirectUri)),
    };
  }

  // ---- pairing (#299) ---------------------------------------------------------------------------------------

  async pairing(): Promise<PairingState> {
    if (this.options.pairing === "open") return { mode: "open", until: null };
    const until = await this.store.settings.get<number>(PAIRING_KEY);
    return { mode: "window", until: until && until > this.clock() ? until : null };
  }

  /** Opens pairing for `seconds` (default 2 minutes, at most 10). Admins with a fresh sign-in. */
  async openPairing(actor: Actor, seconds = PAIRING_SECONDS): Promise<PairingState> {
    if (!isAdmin(actor)) throw new Forbidden();
    requireFresh(actor);
    if (!Number.isInteger(seconds) || seconds < 10 || seconds > PAIRING_MAX_SECONDS)
      throw new Refused("invalid");
    if (this.options.pairing === "open") return this.pairing();
    await this.store.settings.set(PAIRING_KEY, this.clock() + seconds * 1000);
    await this.record(actor, "oauth.pairing", null, "ok", { open: true, seconds });
    return this.pairing();
  }

  /** Closes pairing before its time. Admins. */
  async closePairing(actor: Actor): Promise<PairingState> {
    if (!isAdmin(actor)) throw new Forbidden();
    if ((await this.pairing()).until !== null) {
      await this.store.settings.set(PAIRING_KEY, null);
      await this.record(actor, "oauth.pairing", null, "ok", { open: false });
    }
    return this.pairing();
  }

  /**
   * Has this person approved this AI assistant before? The same client, or the same app name with the same
   * return address (Claude registers itself anew each time, #285). One an admin set up counts as known.
   */
  private async known(
    accountId: string,
    client: OAuthClient,
    redirectUri: string,
  ): Promise<boolean> {
    if (client.source === "fixed") return true;
    for (const g of await this.store.oauth.listGrants(accountId)) {
      if (g.clientId === client.id) return true;
      const other = await this.store.oauth.getClient(g.clientId);
      if (other && other.name === client.name && other.redirectUris.includes(redirectUri))
        return true;
    }
    return false;
  }

  private async mayConnect(
    accountId: string,
    client: OAuthClient,
    redirectUri: string,
  ): Promise<boolean> {
    if ((await this.pairing()).mode === "open") return true;
    if (await this.known(accountId, client, redirectUri)) return true;
    return (await this.pairing()).until !== null;
  }

  /**
   * The person's answer. `scopes` may narrow what the app asked for. Returns where the browser goes back to
   * the app, or null when the request is gone. Each request is answered once.
   */
  async decide(
    actor: Actor,
    id: string,
    answer: { allow: boolean; scopes?: readonly string[] },
  ): Promise<string | null> {
    const account = this.person(actor);
    const peeked = await this.store.short.get("oauth.request", id);
    if (!peeked) return null;
    const asked = peeked.value as OpenRequest;
    const may = this.scopesOf(account).filter((s) => asked.scopes.includes(s));
    const scopes = answer.scopes ? may.filter((s) => answer.scopes!.includes(s)) : may;
    // A new AI assistant needs open pairing (#299); the request stays open, so the page works once it is.
    let pairs = false;
    if (answer.allow && scopes.length > 0) {
      const c = await this.store.oauth.getClient(asked.clientId);
      if (c && !(await this.known(account.id, c, asked.redirectUri))) {
        if (!(await this.mayConnect(account.id, c, asked.redirectUri)))
          throw new Refused("pairing-closed");
        pairs = (await this.pairing()).mode === "window";
      }
    }
    // Giving an app write rights needs a fresh sign-in (#42), and so does an app that asks for one
    // (`prompt=login`); the request stays open for after it.
    if (
      answer.allow &&
      (asked.reauth || scopes.some((s) => this.scopes.find((x) => x.name === s)?.writes))
    ) {
      try {
        requireFresh(actor);
      } catch (error) {
        // The answer waits for the fresh sign-in, so the person does not have to give it twice (#285).
        await this.store.short.set(
          "oauth.answer",
          id,
          { accountId: account.id, scopes },
          this.clock() + REQUEST_MS,
        );
        throw error;
      }
    }
    const entry = await this.store.short.take("oauth.request", id);
    if (!entry) return null;
    const r = entry.value as OpenRequest;
    const client = await this.store.oauth.getClient(r.clientId);
    if (!client) return null;
    if (!answer.allow || scopes.length === 0) {
      await this.record(actor, "oauth.consent", client.id, "refused", {
        app: client.name,
        asked: r.scopes,
      });
      return withParams(r.redirectUri, {
        error: "access_denied",
        error_description: "The person said no.",
        state: r.state,
        iss: this.issuer,
      });
    }
    const code = newToken(CODE_PREFIX);
    const open: OpenCode = { ...r, scopes, accountId: account.id, sessionId: actor.viaId };
    await this.store.short.set("oauth.code", hashToken(code), open, this.clock() + CODE_MS);
    await this.record(actor, "oauth.consent", client.id, "ok", { app: client.name, scopes });
    // Pairing admits one new AI assistant, then closes, as a Zigbee network does after a device joined.
    if (pairs && (await this.pairing()).until !== null) {
      await this.store.settings.set(PAIRING_KEY, null);
      await this.record(actor, "oauth.pairing", null, "ok", { open: false, paired: client.name });
    }
    return withParams(r.redirectUri, { code, state: r.state, iss: this.issuer });
  }

  /**
   * After the fresh sign-in that `decide` asked for: gives the answer the person had given, once, only to the same
   * person (#285). Null when there is none; then the consent page shows again.
   */
  async resume(actor: Actor, id: string): Promise<string | null> {
    const account = this.person(actor);
    const held = await this.store.short.take("oauth.answer", id);
    if (!held) return null;
    const answer = held.value as { accountId: string; scopes: string[] };
    if (answer.accountId !== account.id) return null;
    return this.decide(actor, id, { allow: true, scopes: answer.scopes });
  }

  // ---- tokens ----------------------------------------------------------------------------------------------

  /** The client of a token or revocation request, checked with its secret when it has one. */
  private async caller(
    form: URLSearchParams,
    basic: { id: string; secret: string } | undefined,
  ): Promise<OAuthClient | null> {
    const id = basic?.id ?? form.get("client_id");
    const client = await this.client(id);
    if (!client) return null;
    if (client.secretHash === null) return client;
    const secret = basic?.secret ?? form.get("client_secret") ?? "";
    return sameSecret(hashToken(secret), client.secretHash) ? client : null;
  }

  /** The token endpoint for both grants (form encoded, RFC 6749 3.2). */
  async token(form: URLSearchParams, basic?: { id: string; secret: string }): Promise<TokenAnswer> {
    const fail = (status: number, error: string, description: string): TokenAnswer => ({
      ok: false,
      status,
      error,
      description,
    });
    const client = await this.caller(form, basic);
    if (!client) return fail(401, "invalid_client", "Unknown app or wrong secret");
    const target = form.get("resource");
    if (target !== null && !sameResource(target, this.resource)) {
      return fail(400, "invalid_target", "This server is not that resource");
    }
    const type = form.get("grant_type");
    if (type === "authorization_code") return this.exchange(client, form, fail);
    if (type === "refresh_token") return this.refresh(client, form, fail);
    return fail(400, "unsupported_grant_type", "authorization_code or refresh_token");
  }

  private async exchange(
    client: OAuthClient,
    form: URLSearchParams,
    fail: (status: number, error: string, description: string) => TokenAnswer,
  ): Promise<TokenAnswer> {
    const hash = hashToken(form.get("code") ?? "");
    const entry = await this.store.short.take("oauth.code", hash);
    if (!entry) {
      // A code used twice was stolen: the connection made with it ends (RFC 6749 4.1.2).
      const used = await this.store.short.take("oauth.code-used", hash);
      if (used) {
        const grantId = String(used.value);
        await this.store.oauth.deleteGrant(grantId);
        await this.log.record({
          actor: null,
          via: "connection",
          viaId: grantId,
          action: "oauth.code-reuse",
          target: client.id,
          result: "refused",
          details: { app: client.name },
        });
      }
      return fail(400, "invalid_grant", "Unknown, used or expired code");
    }
    const code = entry.value as OpenCode;
    if (code.clientId !== client.id) return fail(400, "invalid_grant", "Unknown code");
    const redirect = form.get("redirect_uri");
    if (redirect !== null && redirect !== code.redirectUri) {
      return fail(400, "invalid_grant", "Other return address than at the start");
    }
    if (!pkceMatches(form.get("code_verifier"), code.challenge)) {
      return fail(400, "invalid_grant", "code_verifier does not match");
    }
    const account = await this.store.accounts.get(code.accountId);
    const scopes = account ? this.scopesOf(account).filter((s) => code.scopes.includes(s)) : [];
    if (!account || scopes.length === 0) {
      return fail(400, "invalid_grant", "The person may not do this any more");
    }
    const now = this.clock();
    const access = newToken(ACCESS_PREFIX);
    const refresh = newToken(REFRESH_PREFIX);
    // The same AI assistant of the same person connecting anew replaces its old connection and keeps its id, so
    // the levels set for it in the rights matrix stay (#285). Claude registers itself anew each time; it is the
    // same when name and return address are the same.
    const same: OAuthGrant[] = [];
    for (const g of await this.store.oauth.listGrants(account.id)) {
      if (g.clientId === client.id) {
        same.push(g);
        continue;
      }
      const other = await this.store.oauth.getClient(g.clientId);
      if (other && other.name === client.name && other.redirectUris.includes(code.redirectUri))
        same.push(g);
    }
    same.sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt));
    for (const g of same) await this.store.oauth.deleteGrant(g.id);
    const grant: OAuthGrant = {
      id: same[0]?.id ?? newId(),
      clientId: client.id,
      accountId: account.id,
      scopes,
      resource: code.resource,
      createdAt: now,
      lastUsedAt: null,
      accessHash: hashToken(access),
      accessUntil: now + ACCESS_MS,
      refreshHash: hashToken(refresh),
      refreshUntil: now + REFRESH_MS,
      previousRefreshHash: null,
    };
    // One connection per app and person: a new sign-in replaces the old one.
    await this.store.oauth.createGrant(grant);
    await this.store.short.set("oauth.code-used", hash, grant.id, now + REQUEST_MS);
    await this.log.record({
      actor: account.id,
      via: "connection",
      viaId: grant.id,
      action: "oauth.connect",
      target: client.id,
      result: "ok",
      details: { app: client.name, scopes, session: code.sessionId },
    });
    return { ok: true, body: tokenBody(access, refresh, scopes) };
  }

  private async refresh(
    client: OAuthClient,
    form: URLSearchParams,
    fail: (status: number, error: string, description: string) => TokenAnswer,
  ): Promise<TokenAnswer> {
    const presented = hashToken(form.get("refresh_token") ?? "");
    const found = await this.store.oauth.findGrantByRefresh(presented);
    const now = this.clock();
    if (!found || found.grant.clientId !== client.id) {
      return fail(400, "invalid_grant", "Unknown or expired refresh token");
    }
    const { grant } = found;
    if (found.previous) {
      // A refresh token that was already replaced: someone else has a copy (OAuth 2.1 4.3.1).
      await this.store.oauth.deleteGrant(grant.id);
      await this.log.record({
        actor: grant.accountId,
        via: "connection",
        viaId: grant.id,
        action: "oauth.refresh-reuse",
        target: client.id,
        result: "refused",
        details: { app: client.name },
      });
      return fail(400, "invalid_grant", "Unknown or expired refresh token");
    }
    if (grant.refreshUntil <= now) {
      await this.store.oauth.deleteGrant(grant.id);
      return fail(400, "invalid_grant", "Unknown or expired refresh token");
    }
    const account = await this.store.accounts.get(grant.accountId);
    const scopes = account ? this.scopesOf(account).filter((s) => grant.scopes.includes(s)) : [];
    if (!account || scopes.length === 0) {
      await this.store.oauth.deleteGrant(grant.id);
      return fail(400, "invalid_grant", "The person may not do this any more");
    }
    const access = newToken(ACCESS_PREFIX);
    const refresh = newToken(REFRESH_PREFIX);
    const rotated = await this.store.oauth.rotate(
      grant.id,
      presented,
      {
        accessHash: hashToken(access),
        accessUntil: now + ACCESS_MS,
        refreshHash: hashToken(refresh),
        refreshUntil: now + REFRESH_MS,
      },
      now,
    );
    if (!rotated) return fail(400, "invalid_grant", "Unknown or expired refresh token");
    return { ok: true, body: tokenBody(access, refresh, scopes) };
  }

  /** RFC 7009: ends the connection of an access or refresh token of this app. Unknown tokens are no error. */
  async revoke(
    form: URLSearchParams,
    basic?: { id: string; secret: string },
  ): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    const client = await this.caller(form, basic);
    if (!client) return { ok: false, status: 401, error: "invalid_client" };
    const hash = hashToken(form.get("token") ?? "");
    const grant =
      (await this.store.oauth.findGrantByAccess(hash)) ??
      (await this.store.oauth.findGrantByRefresh(hash))?.grant ??
      null;
    if (grant?.clientId === client.id && (await this.store.oauth.deleteGrant(grant.id))) {
      await this.log.record({
        actor: grant.accountId,
        via: "connection",
        viaId: grant.id,
        action: "oauth.revoke",
        target: client.id,
        result: "ok",
        details: { app: client.name },
      });
    }
    return { ok: true };
  }

  /** The access of a bearer token at the MCP endpoint, or null. Notes its use. */
  async authenticate(token: string | null | undefined): Promise<OAuthAccess | null> {
    if (!token?.startsWith(ACCESS_PREFIX)) return null;
    const grant = await this.store.oauth.findGrantByAccess(hashToken(token));
    const now = this.clock();
    if (!grant || grant.accessUntil <= now || grant.resource !== this.resource) return null;
    const [account, client] = await Promise.all([
      this.store.accounts.get(grant.accountId),
      this.store.oauth.getClient(grant.clientId),
    ]);
    if (!account || !client) return null;
    const scopes = this.scopesOf(account).filter((s) => grant.scopes.includes(s));
    if (scopes.length === 0) return null;
    if (grant.lastUsedAt === null || now - grant.lastUsedAt >= TOUCH_MS) {
      await this.store.oauth.touch(grant.id, now);
      grant.lastUsedAt = now;
    }
    return {
      account,
      grant,
      client,
      scopes,
      actor: { account, via: "connection", viaId: grant.id },
    };
  }

  // ---- connected apps --------------------------------------------------------------------------------------

  /** The connected apps of the actor; admins may ask for everyone's (`all`). */
  async connections(actor: Actor, options: { all?: boolean } = {}): Promise<Connection[]> {
    const all = options.all === true;
    refuseSignedInAs(actor);
    if (all && !isAdmin(actor)) throw new Forbidden();
    if (!all && actor.account === null) return [];
    const grants = await this.store.oauth.listGrants(all ? undefined : actor.account!.id);
    const now = this.clock();
    const out: Connection[] = [];
    for (const g of grants) {
      if (g.refreshUntil <= now) continue;
      const client = await this.store.oauth.getClient(g.clientId);
      out.push({
        id: g.id,
        app: client?.name ?? "AI app",
        host: hostOf(client?.redirectUris[0] ?? ""),
        accountId: g.accountId,
        scopes: g.scopes,
        createdAt: g.createdAt,
        lastUsedAt: g.lastUsedAt,
      });
    }
    return out;
  }

  /** How many AI assistants are connected, of every person: for the count in the navigation. */
  async connectionCount(): Promise<number> {
    const now = this.clock();
    return (await this.store.oauth.listGrants(undefined)).filter((g) => g.refreshUntil > now)
      .length;
  }

  /** Ends a connection; its tokens stop working at once. Own connections, or any for an admin. */
  async disconnect(actor: Actor, id: string): Promise<void> {
    refuseSignedInAs(actor);
    const grant = await this.store.oauth.getGrant(id);
    if (!grant) throw new Refused("not-found");
    if (!isAdmin(actor) && actor.account?.id !== grant.accountId) throw new Refused("not-found");
    if (actor.via === "connection" && actor.viaId !== id) throw new Forbidden();
    await this.store.oauth.deleteGrant(id);
    await this.record(actor, "oauth.disconnect", grant.clientId, "ok", {
      connection: id,
      account: grant.accountId,
    });
  }

  /** For `Accounts.onAccessEnded`: every connection of the account ends (the lock or delete is logged). */
  async endAccount(accountId: string): Promise<void> {
    await this.store.oauth.deleteGrantsOfAccount(accountId);
  }

  /** Removes connections whose refresh token ended. */
  cleanUp(): Promise<number> {
    return this.store.oauth.deleteExpired(this.clock());
  }

  /**
   * What an authorization code stands for, without using it up (#32, single sign-on): the identity provider in
   * `src/sso/` reads it before the token endpoint redeems the code, to put an ID token next to the tokens. Null
   * for an unknown, used or expired code.
   */
  async codeInfo(code: string): Promise<{
    clientId: string;
    accountId: string;
    sessionId: string | null;
    scopes: string[];
    challenge: string;
  } | null> {
    if (!code) return null;
    const entry = await this.store.short.get("oauth.code", hashToken(code));
    if (!entry) return null;
    const c = entry.value as OpenCode;
    return {
      clientId: c.clientId,
      accountId: c.accountId,
      sessionId: c.sessionId,
      scopes: [...c.scopes],
      challenge: c.challenge,
    };
  }

  private async record(
    actor: Actor,
    action: string,
    target: string | null,
    result: "ok" | "refused",
    details: Record<string, unknown>,
  ): Promise<void> {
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

function tokenBody(access: string, refresh: string, scopes: readonly string[]) {
  return {
    access_token: access,
    token_type: "Bearer" as const,
    expires_in: ACCESS_MS / 1000,
    refresh_token: refresh,
    scope: scopes.join(" "),
  };
}

/** Same server: the resource an app names may differ in a trailing slash only. */
function sameResource(given: string, resource: string): boolean {
  const strip = withoutSlash;
  return strip(given) === strip(resource);
}

/** The name an app gave itself, without control characters, at most 60 characters. */
export function cleanAppName(value: unknown): string {
  const name = typeof value === "string" ? value.replace(/[\s\p{C}]+/gu, " ").trim() : "";
  return name.slice(0, 60) || "AI app";
}
