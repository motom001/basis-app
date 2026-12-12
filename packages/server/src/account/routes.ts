/**
 * JSON routes for one's own account and, for admins, everyone's (#28, #75), on the Web Fetch types (ADR 0001,
 * decision 1). The Workbench's "My account" page and an admin's account list build on them; the server's own
 * pages use the same services. `undefined` = not mine.
 *
 * Own account (`{prefix}`, default `/api/account`):
 *
 * - `GET    {prefix}`                           account, password set?, second factor, open notices
 * - `PATCH  {prefix}`                           `{ name?, locale? }`
 * - `POST   {prefix}/email`                     `{ email, password }`
 * - `POST   {prefix}/password`                  `{ current, password }`; every other session ends
 * - `GET    {prefix}/sessions`                  signed-in devices, `current` marks this one
 * - `DELETE {prefix}/sessions/:id`              sign one out
 * - `POST   {prefix}/sessions/end-others`       sign out everywhere else
 * - `POST   {prefix}/second-factor`             set up, step 1 → `{ secret, uri, qrSvg }` (fresh sign-in)
 * - `POST   {prefix}/second-factor/confirm`     `{ code }` → `{ recoveryCodes }`, shown only now
 * - `POST   {prefix}/second-factor/recovery-codes`  new codes (fresh sign-in)
 * - `DELETE {prefix}/second-factor`             remove (fresh sign-in)
 * - `GET    {prefix}/apps`, `DELETE {prefix}/apps/:id`   connected apps (#24)
 * - `POST   {prefix}/notices/seen`              password-link notices (#41) confirmed
 *
 * Accounts (`{adminPrefix}`, default `/api/accounts`, admins only):
 *
 * - `GET    {adminPrefix}`                      every account with password, second factor and open link
 * - `POST   {adminPrefix}`                      `{ email, name, role?, locale? }` → `{ account, link }` (invitation)
 * - `GET    {adminPrefix}/:id`, `PATCH {adminPrefix}/:id` `{ name?, email?, role?, locale? }`
 * - `POST   {adminPrefix}/:id/lock`, `POST {adminPrefix}/:id/unlock`, `DELETE {adminPrefix}/:id[?force=1]`
 * - `POST   {adminPrefix}/:id/link`             `{ show?, qr? }` invitation or password link (#41)
 * - `DELETE {adminPrefix}/:id/second-factor`    reset (fresh sign-in)
 * - `GET    {adminPrefix}/:id/sessions`, `DELETE {adminPrefix}/:id/sessions`
 *
 * Every change is a JSON request (`Content-Type: application/json`), which a form on another site cannot send.
 * Refusals answer `{ error, code }` with a fixed sentence; `code: "not-fresh"` means: send the person to
 * `/signin/fresh?next=…` and try again.
 */
import { type Accounts, type Actor, isAdmin } from "../accounts/accounts.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import type { OAuthServer } from "../oauth/server.js";
import type { PasswordLinks } from "../signin/links.js";
import type { SecondFactor } from "../signin/second-factor.js";
import type { Sessions } from "../signin/sessions.js";
import { type PasswordSignIn, WeakPassword } from "../signin/signin.js";
import { MIN_LENGTH } from "../signin/password-policy.js";
import type { Account, Session, Store } from "../store/types.js";
import { type Locale, type TextKey, pickLocale, text } from "../pages/texts.js";

export interface AccountRoutesOptions {
  store: Store;
  accounts: Accounts;
  passwords: PasswordSignIn;
  sessions: Sessions;
  secondFactor: SecondFactor;
  oauth?: OAuthServer;
  links?: PasswordLinks;
  /** Who is asking: `sessionOf(...)?.actor`, for example. Only sessions reach these routes. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/account`. */
  prefix?: string;
  /** Default `/api/accounts`. */
  adminPrefix?: string;
}

/** A session as the page shows it: no token hash. */
export interface SessionView {
  id: string;
  createdAt: number;
  lastUsedAt: number;
  expiresAt: number;
  userAgent: string;
  address: string;
  current: boolean;
}

class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly key: TextKey,
    readonly values: Record<string, string | number> = {},
  ) {
    super(code);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function body(request: Request): Promise<Record<string, unknown>> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
    throw new Problem(415, "json-only", "api.json-only");
  try {
    const b: unknown = await request.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {
    // falls through
  }
  throw new Problem(400, "invalid", "api.invalid");
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function sessionView(s: Session, currentId: string | null): SessionView {
  return {
    id: s.id,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    expiresAt: s.expiresAt,
    userAgent: s.userAgent,
    address: s.address,
    current: s.id === currentId,
  };
}

/** The routes as one handler: `Response`, or `undefined` for paths that are not theirs. */
export function accountRoutes(
  options: AccountRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/account").replace(/\/+$/u, "");
  const adminPrefix = (options.adminPrefix ?? "/api/accounts").replace(/\/+$/u, "");
  const { store, accounts, passwords, sessions, secondFactor, oauth, links } = options;

  /** A change of one's own that needs the body to be JSON first; GET needs nothing. */
  const own = async (request: Request, rest: string, actor: Actor & { account: Account }) => {
    const m = request.method;
    const me = actor.account;
    const sessionId = actor.viaId;
    if (rest === "") {
      if (m === "GET") {
        const fresh = await store.accounts.get(me.id);
        return json({
          account: fresh,
          hasPassword: await passwords.hasPassword(me.id),
          secondFactor: await secondFactor.status(me.id),
          notices: links ? await links.unseen(me.id) : [],
          fresh: actor.fresh === true,
        });
      }
      if (m === "PATCH") {
        const b = await body(request);
        const change: { name?: string; locale?: string | null } = {};
        if (b.name !== undefined) change.name = str(b.name) ?? "";
        if (b.locale !== undefined)
          change.locale = b.locale === null ? null : (str(b.locale) ?? "");
        return json({ account: await accounts.update(actor, me.id, change) });
      }
    }
    if (rest === "/email" && m === "POST") {
      const b = await body(request);
      return json({
        account: await passwords.changeOwnEmail(actor, str(b.email) ?? "", str(b.password) ?? ""),
      });
    }
    if (rest === "/password" && m === "POST") {
      const b = await body(request);
      await passwords.setPassword(actor, me.id, str(b.password) ?? "", str(b.current) ?? "");
      const ended = await sessions.endAll(actor, me.id, sessionId ?? undefined);
      return json({ ended });
    }
    if (rest === "/sessions" && m === "GET") {
      const list = await sessions.list(actor, me.id);
      return json({ sessions: list.map((s) => sessionView(s, sessionId)) });
    }
    if (rest === "/sessions/end-others" && m === "POST") {
      await body(request);
      return json({ ended: await sessions.endAll(actor, me.id, sessionId ?? undefined) });
    }
    const oneSession = /^\/sessions\/([^/]+)$/u.exec(rest);
    if (oneSession && m === "DELETE") {
      const id = decodeURIComponent(oneSession[1]!);
      const found = await store.sessions.get(id);
      if (!found || found.accountId !== me.id) throw new Refused("not-found");
      await sessions.end(actor, id);
      return new Response(null, { status: 204 });
    }
    if (rest === "/second-factor") {
      if (m === "POST") {
        await body(request);
        return json(await secondFactor.begin(actor));
      }
      if (m === "DELETE") {
        await secondFactor.remove(actor, me.id);
        return new Response(null, { status: 204 });
      }
    }
    if (rest === "/second-factor/confirm" && m === "POST") {
      const b = await body(request);
      return json({ recoveryCodes: await secondFactor.confirm(actor, str(b.code) ?? "") });
    }
    if (rest === "/second-factor/recovery-codes" && m === "POST") {
      await body(request);
      return json({ recoveryCodes: await secondFactor.renewRecoveryCodes(actor) });
    }
    if (rest === "/apps" && m === "GET") {
      return json({ apps: oauth ? await oauth.connections(actor) : [] });
    }
    const oneApp = /^\/apps\/([^/]+)$/u.exec(rest);
    if (oneApp && m === "DELETE" && oauth) {
      await oauth.disconnect(actor, decodeURIComponent(oneApp[1]!));
      return new Response(null, { status: 204 });
    }
    if (rest === "/notices/seen" && m === "POST") {
      await body(request);
      await links?.markSeen(me.id);
      return new Response(null, { status: 204 });
    }
    throw new Problem(404, "not-found", "api.not-found");
  };

  const admin = async (request: Request, rest: string, actor: Actor) => {
    if (!isAdmin(actor)) throw new Forbidden();
    const m = request.method;
    const url = new URL(request.url);
    const row = async (a: Account) => ({
      ...a,
      hasPassword: await passwords.hasPassword(a.id),
      secondFactor: (await secondFactor.status(a.id)).enabled,
      openLink: links ? await links.open(a.id) : null,
    });
    if (rest === "") {
      if (m === "GET") {
        const list = await accounts.list(actor);
        return json({ accounts: await Promise.all(list.map(row)) });
      }
      if (m === "POST") {
        const b = await body(request);
        const role = str(b.role);
        const locale = str(b.locale);
        const account = await accounts.create(actor, {
          email: str(b.email) ?? "",
          name: str(b.name) ?? "",
          ...(role ? { role } : {}),
          ...(locale ? { locale } : {}),
        });
        const link = links ? await links.issue(actor, account.id) : null;
        return json({ account: await row(account), link }, 201);
      }
    }
    const match = /^\/([^/]+)(\/[a-z-]+)?$/u.exec(rest);
    if (!match) throw new Problem(404, "not-found", "api.not-found");
    const id = decodeURIComponent(match[1]!);
    const sub = match[2] ?? "";
    if (sub === "") {
      if (m === "GET") return json({ account: await row(await accounts.get(actor, id)) });
      if (m === "PATCH") {
        const b = await body(request);
        const change: Parameters<Accounts["update"]>[2] = {};
        for (const k of ["name", "email", "role"] as const) {
          const v = str(b[k]);
          if (v !== undefined) change[k] = v;
        }
        if (b.locale !== undefined)
          change.locale = b.locale === null ? null : (str(b.locale) ?? "");
        return json({ account: await row(await accounts.update(actor, id, change)) });
      }
      if (m === "DELETE") {
        const force = url.searchParams.get("force") === "1";
        await accounts.delete(actor, id, { force });
        return new Response(null, { status: 204 });
      }
    }
    if (sub === "/lock" && m === "POST")
      return json({ account: await row(await accounts.lock(actor, id)) });
    if (sub === "/unlock" && m === "POST")
      return json({ account: await row(await accounts.unlock(actor, id)) });
    if (sub === "/link" && m === "POST" && links) {
      const b = await body(request);
      return json({
        link: await links.issue(actor, id, { show: b.show === true, qr: b.qr === true }),
      });
    }
    if (sub === "/second-factor" && m === "DELETE") {
      await secondFactor.remove(actor, id);
      return new Response(null, { status: 204 });
    }
    if (sub === "/sessions") {
      if (m === "GET") {
        const list = await sessions.list(actor, id);
        return json({ sessions: list.map((s) => sessionView(s, actor.viaId)) });
      }
      if (m === "DELETE") return json({ ended: await sessions.endAll(actor, id) });
    }
    throw new Problem(404, "not-found", "api.not-found");
  };

  return async (request) => {
    const path = new URL(request.url).pathname.replace(/(.)\/+$/u, "$1");
    const mine = path === prefix || path.startsWith(`${prefix}/`);
    const theirs = path === adminPrefix || path.startsWith(`${adminPrefix}/`);
    if (!mine && !theirs) return undefined;
    const actor = await options.authenticate(request);
    const locale: Locale = pickLocale(
      actor?.account?.locale,
      request.headers.get("accept-language"),
    );
    const answer = (status: number, code: string, key: TextKey, values = {}) =>
      json({ error: text(locale, key, values), code }, status);
    try {
      if (!actor?.account || actor.via !== "session")
        throw new Problem(401, "sign-in", "api.sign-in");
      const person = actor as Actor & { account: Account };
      return mine
        ? await own(request, path.slice(prefix.length), person)
        : await admin(request, path.slice(adminPrefix.length), person);
    } catch (error) {
      if (error instanceof Problem)
        return answer(error.status, error.code, error.key, error.values);
      if (error instanceof NotFresh) return answer(403, "not-fresh", "api.not-fresh");
      if (error instanceof WeakPassword)
        return answer(400, `password-${error.problem}`, `password.${error.problem}`, {
          min: MIN_LENGTH,
        });
      if (error instanceof Refused) {
        const [status, key] = refusal(error);
        return answer(status, error.code, key);
      }
      throw error;
    }
  };
}

/** HTTP status and fixed sentence for a refusal; the reason in `message` picks a more precise one. */
export function refusal(error: Refused): [number, TextKey] {
  const byReason: Record<string, [number, TextKey]> = {
    current: [403, "api.current"],
    required: [403, "api.required"],
    code: [400, "api.code"],
    "setup-expired": [400, "api.setup-expired"],
    "provider-only": [400, "api.provider-only"],
    locked: [400, "api.locked"],
  };
  const reason = byReason[error.message];
  if (reason) return reason;
  switch (error.code) {
    case "forbidden":
      return [403, "api.forbidden"];
    case "not-found":
      return [404, "api.not-found"];
    case "conflict":
      return [409, "api.conflict"];
    case "last-admin":
      return [409, "api.last-admin"];
    case "self":
      return [409, "api.self"];
    case "in-use":
      return [409, "api.in-use"];
    default:
      return [400, "api.invalid"];
  }
}
