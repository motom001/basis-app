// From Ablago (motom001/dms), server/src/anmeldung/apischluessel.ts.
/**
 * API keys for scripts and home automation (#45). A key belongs to one person and has at most their rights,
 * cut down to its level: `read` (read only), `write` (read and write) or `tool` (one narrow tool the app offers,
 * for example a counter for a wall display). It may have an expiry date. The full key is visible only once,
 * when it is made; afterwards only its start. Only its SHA-256 hash is stored.
 *
 * Rules taken over from Ablago: at most 50 keys a person; a key never carries admin rights (its actor comes
 * `via: "api"`, so `isAdmin` is false and `Rights.authorize` uses the person's everyday rights); making a key
 * that reads or writes, or giving it a later end, needs a fresh sign-in and notifies the person; "last used"
 * is written at most once a minute. A key ends with its account (the store cascades) and stops working as soon
 * as the account is locked; wire `accounts.onAccessEnded((id) => apiKeys.endAccount(id))` to delete the keys
 * of a locked account too.
 *
 * Use: header `Authorization: Bearer bas_key_…`.
 */
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { bearerOf } from "../oauth/http.js";
import type { Level, Through } from "../rights/rights.js";
import { hashToken, newId, newToken } from "../secrets.js";
import type { Account, ApiKey, ApiKeyLevel, Store } from "../store/types.js";
import { type ApiKeyTextKey, text } from "./texts.js";

export const API_KEY_PREFIX = "bas_key_";
/** At most this many keys a person (Ablago). */
export const MAX_API_KEYS = 50;
/** "Last used" is written at most this often. */
export const API_KEY_TOUCH_MS = 60_000;
export const API_KEY_LEVELS: readonly ApiKeyLevel[] = ["read", "write", "tool"];
const NAME_MAX = 80;

/** A narrow tool the app offers for keys of the level `tool` (Ablago: "counters only", "system status"). */
export interface NarrowTool {
  /** The tool's name as registered in `Rights`, for example `counters.read`. */
  name: string;
  title: { en: string; de: string };
  /** A tool that changes something: keys for it need a fresh sign-in like `write` keys. */
  writes?: boolean;
}

/** Sent to the person when a key that reads or writes was made or got a later end (Ablago: a mail). */
export interface ApiKeyNotice {
  event: "created" | "extended";
  account: Account;
  key: ApiKey;
}

/** The log of events (no names or contents of user data in it). */
export interface ApiKeyEventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

export interface ApiKeysOptions {
  store: Pick<Store, "apiKeys" | "accounts">;
  clock?: Clock;
  log?: ApiKeyEventLog;
  /** Tells the person about a new or extended key, for example by mail (`noticeText`). */
  notify?: (notice: ApiKeyNotice) => void | Promise<void>;
  /** The tools offered for keys of the level `tool`; without any, that level is not offered. */
  narrowTools?: readonly NarrowTool[];
  /** Default 50. */
  max?: number;
  /**
   * Prefixes of keys from the app's earlier version that keep working after an import (#346), for example
   * Ablago's `dms_`. Only their hash is looked up, as for `bas_key_`; new keys always get `bas_key_`. A prefix
   * starting with `bas_` is refused, so that the package's own tokens never pass for an API key.
   */
  earlierPrefixes?: readonly string[];
}

export interface NewApiKeyInput {
  name?: unknown;
  level?: unknown;
  tool?: unknown;
  /** Milliseconds since 1970, an ISO date, or null/absent for no end. */
  expiresAt?: unknown;
}

export interface ApiKeyChange {
  name?: unknown;
  /** A new end; null removes it. Absent keeps it. */
  expiresAt?: unknown;
}

/** The app an API key is in read rules: `key:<id>`. */
export const apiKeyApp = (id: string): string => `key:${id}`;

/** What a valid key gives: the account, the key, the cap for `Rights.authorize` and an actor for the log. */
export interface ApiKeyAccess {
  ok: true;
  account: Account;
  key: ApiKey;
  through: Through;
  actor: Actor;
}

/** Why a key was refused; answer 401 with `text(locale, reason…)` (see `apiKeyRefusal`). */
export interface ApiKeyDenied {
  ok: false;
  reason: "invalidKey" | "expiredKey" | "accountLocked";
  expiresAt?: number;
}

/** A refusal with a text key; routes answer `status` with the text in the person's language. */
export class ApiKeyError extends Error {
  constructor(
    public readonly status: number,
    public readonly key: ApiKeyTextKey,
    public readonly values: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "ApiKeyError";
  }
}

const visible = (token: string) => `${token.slice(0, API_KEY_PREFIX.length + 6)}…`;

export class ApiKeys {
  private readonly store: Pick<Store, "apiKeys" | "accounts">;
  private readonly clock: Clock;
  readonly max: number;
  readonly narrowTools: readonly NarrowTool[];
  /** `bas_key_` and the prefixes of the earlier version (`earlierPrefixes`). */
  readonly prefixes: readonly string[];

  constructor(private readonly options: ApiKeysOptions) {
    this.store = options.store;
    this.clock = options.clock ?? Date.now;
    this.max = options.max ?? MAX_API_KEYS;
    this.narrowTools = options.narrowTools ?? [];
    for (const p of options.earlierPrefixes ?? [])
      if (!/^[A-Za-z0-9]{2,}_$/u.test(p) || p.startsWith("bas_"))
        throw new Error(`Not a usable earlier prefix for API keys: ${p}`);
    this.prefixes = [API_KEY_PREFIX, ...(options.earlierPrefixes ?? [])];
  }

  /** Does this bearer token look like an API key of this app (any prefix it accepts)? */
  isApiKey(token: string): boolean {
    return this.prefixes.some((p) => token.startsWith(p));
  }

  /** The levels offered here: `tool` only when the app offers narrow tools. */
  levels(): ApiKeyLevel[] {
    return API_KEY_LEVELS.filter((l) => l !== "tool" || this.narrowTools.length > 0);
  }

  /**
   * The actor's own keys; with `all` (admins) everyone's, with `accountId` (admins) one person's. Keys are
   * managed in the browser, never with a key.
   */
  async list(actor: Actor, options: { all?: boolean; accountId?: string } = {}): Promise<ApiKey[]> {
    this.browserOnly(actor);
    const own = actor.account?.id;
    if (options.all || (options.accountId !== undefined && options.accountId !== own)) {
      if (!isAdmin(actor)) throw new ApiKeyError(403, "adminOnly");
      return this.store.apiKeys.list(options.all ? undefined : options.accountId);
    }
    if (!own) return [];
    return this.store.apiKeys.list(own);
  }

  /** Names of the people the keys belong to (#319), for the list of all keys; admins only. */
  async owners(actor: Actor, keys: readonly ApiKey[]): Promise<Record<string, { name: string }>> {
    this.browserOnly(actor);
    if (!isAdmin(actor)) throw new ApiKeyError(403, "adminOnly");
    const out: Record<string, { name: string }> = {};
    for (const id of new Set(keys.map((k) => k.accountId))) {
      const account = await this.store.accounts.get(id);
      if (account) out[id] = { name: account.name };
    }
    return out;
  }

  /** Makes a key for the actor. Returns the key itself (`token`) – this one time only. */
  async create(actor: Actor, input: NewApiKeyInput): Promise<{ key: ApiKey; token: string }> {
    this.browserOnly(actor);
    const account = actor.account;
    if (!account) throw new ApiKeyError(403, "sessionOnly");
    const name = this.name(input.name);
    const level = this.level(input.level);
    const tool = level === "tool" ? this.narrow(input.tool).name : null;
    const expiresAt = this.expiry(input.expiresAt);
    const draft = { level, tool };
    if (this.strong(draft)) requireFresh(actor);
    const token = newToken(API_KEY_PREFIX);
    const key: ApiKey = {
      id: newId(),
      accountId: account.id,
      name,
      prefix: visible(token),
      level,
      tool,
      expiresAt,
      createdAt: this.clock(),
      lastUsedAt: null,
    };
    if (!(await this.store.apiKeys.create(key, hashToken(token), this.max)))
      throw new ApiKeyError(409, "tooMany", { max: this.max });
    await this.record(actor, "api-key.create", key, { expiresAt });
    if (this.strong(key)) await this.options.notify?.({ event: "created", account, key });
    return { key, token };
  }

  /**
   * Renames a key or changes its end; only its owner. A later end (or none) for a key that reads or writes
   * needs a fresh sign-in and notifies the person; an earlier end never does.
   */
  async update(actor: Actor, id: string, change: ApiKeyChange): Promise<ApiKey> {
    this.browserOnly(actor);
    const current = await this.own(actor, id);
    const patch: { name?: string; expiresAt?: number | null } = {};
    if (change.name !== undefined) patch.name = this.name(change.name);
    if (change.expiresAt !== undefined) patch.expiresAt = this.expiry(change.expiresAt);
    const later =
      patch.expiresAt !== undefined &&
      current.expiresAt !== null &&
      (patch.expiresAt === null || patch.expiresAt > current.expiresAt);
    const extended = later && this.strong(current);
    if (extended) requireFresh(actor);
    const updated = await this.store.apiKeys.update(id, patch);
    if (!updated) throw new ApiKeyError(404, "notFound");
    await this.record(actor, "api-key.update", updated, {
      fields: Object.keys(patch).sort(),
      ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt } : {}),
    });
    if (extended)
      await this.options.notify?.({ event: "extended", account: actor.account!, key: updated });
    return updated;
  }

  /** Deletes a key: its owner, or an admin anyone's. */
  async revoke(actor: Actor, id: string): Promise<void> {
    this.browserOnly(actor);
    const key = await this.store.apiKeys.get(id);
    const mine = key !== null && actor.account !== null && key.accountId === actor.account.id;
    if (!key || (!mine && !isAdmin(actor))) throw new ApiKeyError(404, "notFound");
    await this.store.apiKeys.delete(id);
    await this.record(actor, "api-key.revoke", key, { owner: key.accountId });
  }

  /** Deletes every key of an account, for `accounts.onAccessEnded` (locked or deleted). */
  async endAccount(accountId: string): Promise<number> {
    const n = await this.store.apiKeys.deleteByAccount(accountId);
    if (n > 0)
      await this.options.log?.record({
        action: "api-key.end-account",
        actor: null,
        details: { account: accountId, count: n },
      });
    return n;
  }

  /**
   * Checks the key in `Authorization: Bearer bas_key_…` (or an earlier prefix, `earlierPrefixes`). Null when the request carries no API key (another
   * bearer or none), so that other ways of signing in can try; otherwise access or the reason for a 401.
   */
  async access(request: Request): Promise<ApiKeyAccess | ApiKeyDenied | null> {
    const token = bearerOf(request);
    if (token === null) return null;
    if (!this.isApiKey(token)) return null;
    const key = await this.store.apiKeys.findByHash(hashToken(token));
    if (!key) return { ok: false, reason: "invalidKey" };
    const now = this.clock();
    if (key.expiresAt !== null && key.expiresAt <= now)
      return { ok: false, reason: "expiredKey", expiresAt: key.expiresAt };
    const account = await this.store.accounts.get(key.accountId);
    if (!account || account.locked) return { ok: false, reason: "accountLocked" };
    if (key.lastUsedAt === null || now - key.lastUsedAt >= API_KEY_TOUCH_MS) {
      await this.store.apiKeys.touch(key.id, now);
      key.lastUsedAt = now;
    }
    return {
      ok: true,
      account,
      key,
      through: this.throughOf(key),
      actor: { account, via: "api", viaId: key.id },
    };
  }

  /**
   * The cap of a key for `Rights.authorize`: its level, and for `tool` only that one tool. With its id, the key is
   * also an app of the read rules (`key:<id>`, ADR 0003, #321).
   */
  throughOf(key: Pick<ApiKey, "level" | "tool"> & { id?: string }): Through {
    const app = key.id ? { app: apiKeyApp(key.id) } : {};
    if (key.level === "read") return { scopes: [], cap: "read", ...app };
    if (key.level === "write") return { scopes: [], cap: "write", ...app };
    const narrow = this.narrowTools.find((t) => t.name === key.tool);
    const cap: Level = !narrow ? "none" : narrow.writes ? "write" : "read";
    return { scopes: [], cap, tools: narrow ? [narrow.name] : [], ...app };
  }

  /** Reads, writes or changes something: needs a fresh sign-in and a notice (Ablago #1352). */
  private strong(key: Pick<ApiKey, "level" | "tool">): boolean {
    if (key.level !== "tool") return true;
    return this.narrowTools.find((t) => t.name === key.tool)?.writes === true;
  }

  private browserOnly(actor: Actor): void {
    if (actor.account !== null && actor.via !== "session")
      throw new ApiKeyError(403, "sessionOnly");
  }

  private async own(actor: Actor, id: string): Promise<ApiKey> {
    const key = await this.store.apiKeys.get(id);
    if (!key || !actor.account || key.accountId !== actor.account.id)
      throw new ApiKeyError(404, "notFound");
    return key;
  }

  private name(value: unknown): string {
    const name = typeof value === "string" ? value.trim().slice(0, NAME_MAX) : "";
    if (!name) throw new ApiKeyError(422, "nameRequired");
    return name;
  }

  private level(value: unknown): ApiKeyLevel {
    if (value === undefined) return "read";
    if (typeof value === "string" && (this.levels() as string[]).includes(value))
      return value as ApiKeyLevel;
    throw new ApiKeyError(422, "invalidLevel");
  }

  private narrow(value: unknown): NarrowTool {
    const tool = this.narrowTools.find((t) => t.name === value);
    if (!tool) throw new ApiKeyError(422, "unknownTool");
    return tool;
  }

  private expiry(value: unknown): number | null {
    if (value === null || value === undefined || value === "") return null;
    const at =
      typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(at)) throw new ApiKeyError(422, "invalidExpiry");
    if (at <= this.clock()) throw new ApiKeyError(422, "expiryPast");
    return at;
  }

  private async record(
    actor: Actor,
    action: string,
    key: ApiKey,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.options.log?.record({
      action,
      actor: actor.account?.id ?? null,
      details: {
        via: actor.via,
        viaId: actor.viaId,
        key: key.id,
        level: key.level,
        ...(key.tool ? { tool: key.tool } : {}),
        ...details,
      },
    });
  }
}

/** The actor of a request with a valid API key, or null (no key, or a refused one). */
export async function authenticateApiKey(keys: ApiKeys, request: Request): Promise<Actor | null> {
  const access = await keys.access(request);
  return access?.ok ? access.actor : null;
}

/** The title of a key's level in this language, for lists and notices. */
export function levelTitle(
  locale: string,
  key: Pick<ApiKey, "level" | "tool">,
  narrowTools: readonly NarrowTool[] = [],
): string {
  if (key.level === "read") return text(locale, "levelRead");
  if (key.level === "write") return text(locale, "levelWrite");
  const tool = narrowTools.find((t) => t.name === key.tool);
  const title = tool
    ? locale.toLowerCase().startsWith("de")
      ? tool.title.de
      : tool.title.en
    : null;
  return title ? `${text(locale, "levelTool")}: ${title}` : text(locale, "levelTool");
}

/** Subject and first sentence of the notice to the person (after "Hello {name},"), for the app's mail. */
export function noticeText(
  locale: string,
  notice: ApiKeyNotice,
  app: string,
  narrowTools: readonly NarrowTool[] = [],
): { subject: string; body: string } {
  const values = { app, name: notice.key.name, level: levelTitle(locale, notice.key, narrowTools) };
  return {
    subject: text(locale, "noticeSubject", values),
    body: text(locale, notice.event === "created" ? "noticeCreated" : "noticeExtended", values),
  };
}

/** The 401 answer for a refused key, as JSON with a sentence in the person's language. */
export function apiKeyRefusal(denied: ApiKeyDenied, locale: string): Response {
  const values: Record<string, string> =
    denied.expiresAt !== undefined
      ? { date: new Date(denied.expiresAt).toISOString().slice(0, 10) }
      : {};
  return new Response(
    JSON.stringify({ error: text(locale, denied.reason, values), code: denied.reason }),
    {
      status: 401,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "www-authenticate": 'Bearer error="invalid_token"',
      },
    },
  );
}
