/**
 * JSON routes for one's own account and, for admins, everyone's (#28, #75), on the Web Fetch types (ADR 0001,
 * decision 1). The Workbench's "My account" page and an admin's account list build on them; the server's own
 * pages use the same services. `undefined` = not mine.
 *
 * Own account (`{prefix}`, default `/api/account`):
 *
 * - `GET    {prefix}`                           account, password set?, second factor, open notices
 * - `PATCH  {prefix}`                           `{ name?, locale? }`
 * - `GET    {prefix}/picture`                   the profile picture (#578); its address is `picture` of `GET {prefix}`
 * - `PUT    {prefix}/picture`                   `{ picture }`: PNG, JPEG or WebP in base64 → `{ picture }`
 * - `DELETE {prefix}/picture`
 * - `POST   {prefix}/email`                     `{ email, password }`
 * - `POST   {prefix}/password`                  `{ current, password }`; every other session ends
 * - `GET    {prefix}/sessions`                  signed-in devices, `current` marks this one
 * - `DELETE {prefix}/sessions/:id`              sign one out
 * - `POST   {prefix}/sessions/end-others`       sign out everywhere else
 * - `POST   {prefix}/second-factor`             set up, step 1 → `{ secret, uri, qrSvg }` (fresh sign-in)
 * - `POST   {prefix}/second-factor/confirm`     `{ code }` → `{ recoveryCodes }`, shown only now
 * - `POST   {prefix}/second-factor/recovery-codes`  new codes (fresh sign-in)
 * - `DELETE {prefix}/second-factor`             remove (fresh sign-in)
 * - `GET    {prefix}/second-factor/requirement`  `{ requirement: { admin, person }, own }` (#300); `own`: who asks
 *                                               fulfils it already
 * - `PUT    {prefix}/second-factor/requirement`  `{ admin?, person? }` (fresh sign-in); a passkey fulfils it
 * - `GET    {prefix}/sign-in-protection`        `{ settings: { account, address, exceptions }, blocks, address, fresh }`:
 *                                               failed tries allowed, what is never blocked, the blocks that
 *                                               apply now, the address of who asks, and whether their sign-in
 *                                               is fresh (#719)
 * - `PUT    {prefix}/sign-in-protection`        `{ account?, address?, exceptions? }`; weakening needs a fresh sign-in
 * - `POST   {prefix}/sign-in-protection/unlock` `{ kind, email?, address? }` lifts one block
 *                                               (these five: full administration or the area
 *                                               `sign-in-protection` or `users`)
 * - `GET    {prefix}/apps`, `DELETE {prefix}/apps/:id`   connected apps (#24)
 * - `GET    {prefix}/absence`, `PUT {prefix}/absence`   `{ on, from, to, deputyId }` (with `absences`)
 * - `POST   {prefix}/notices/seen`              notices of password links (#41) and of admins signed in as the
 *                                               person (#347) confirmed; never from such a session
 * - `PUT    {prefix}/password-hint`             `{ hint, current }` → `{ hint }` (with `passwordOff`, #348)
 * - `GET    {prefix}/password-off`              `PasswordOffStatus` (admins, with `passwordOff`, #348)
 * - `PUT    {prefix}/password-off`              `{ off: true, understood: true }` (full administration, fresh
 *                                               sign-in, the only active account) or `{ off: false, password,
 *                                               hint? }` (a new password; every other session ends)
 *
 * With `signInAs` (#347), `GET {prefix}` also names `signedInAs` (`{ by, since, until }` while an admin is signed
 * in as the person, else null) and `signInAsNotices`. In such a session `{adminPrefix}` answers 403 `signed-in-as`.
 *
 * Accounts (`{adminPrefix}`, default `/api/accounts`, admins only):
 *
 * - `GET    {adminPrefix}`                      every account with password, second factor, open link,
 *                                               `lastActiveAt`, `activeNow`, `adminAreas` and `absence`
 * - `POST   {adminPrefix}`                      `{ email, name, role?, locale? }` → `{ account, link }` (invitation)
 * - `GET    {adminPrefix}/:id`, `PATCH {adminPrefix}/:id` `{ name?, email?, role?, locale?, adminAreas?, absence? }`
 * - `POST   {adminPrefix}/:id/lock`, `POST {adminPrefix}/:id/unlock`, `DELETE {adminPrefix}/:id[?force=1]`
 * - `POST   {adminPrefix}/:id/link`             `{ show?, qr? }` invitation or password link (#41)
 * - `DELETE {adminPrefix}/:id/second-factor`    reset (fresh sign-in)
 * - `GET    {adminPrefix}/:id/sessions`, `DELETE {adminPrefix}/:id/sessions` (everywhere),
 *   `DELETE {adminPrefix}/:id/sessions/:sessionId` (one device)
 *
 * Admin rights per area (#174): every admin reads; giving admin rights (`role: "admin"`, `adminAreas`) and
 * changing another admin's account needs full administration (`adminAreas: null`), else 403 `full-admin`.
 *
 * Every change is a JSON request (`Content-Type: application/json`), which a form on another site cannot send.
 * Refusals answer `{ error, code }` with a fixed sentence; `code: "not-fresh"` means: send the person to
 * `/signin/fresh?next=…` and try again.
 */
import { type Accounts, type Actor, isAdmin } from "../accounts/accounts.js";
import type { Absences } from "../accounts/absence.js";
import { AccountPictures, PICTURE_MAX_BYTES, type Picture } from "../accounts/picture.js";
import type { AdminAreas } from "../accounts/admin-areas.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import type { OAuthServer } from "../oauth/server.js";
import type { PasswordLinks } from "../signin/links.js";
import type { PasswordOff } from "../signin/password-off.js";
import type { SecondFactor } from "../signin/second-factor.js";
import type { SignInAs } from "../signin/sign-in-as.js";
import { SignedInAs } from "../accounts/accounts.js";
import type { Sessions } from "../signin/sessions.js";
import { SignInGuard } from "../signin/guard.js";
import { AuditLog } from "../log/audit.js";
import { type PasswordSignIn, WeakPassword } from "../signin/signin.js";
import { MIN_LENGTH } from "../signin/password-policy.js";
import type { Account, Session, Store } from "../store/types.js";
import { type Locale, type TextKey, pickLocale, text } from "../pages/texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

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
  /** Admin rights per Workbench area (#174); without it every admin manages everything. */
  adminAreas?: AdminAreas;
  /** Absence with a deputy (#174); without it `absence` is not served. */
  absences?: Absences;
  /**
   * The password switched off on purpose and the password hint (#348). Without it neither is served, and the
   * account answer carries no `passwordHint`.
   */
  passwordOff?: PasswordOff;
  /** Sign in as another person (#347): its state and the person's notices in `GET {prefix}`. */
  signInAs?: SignInAs;
  /**
   * Sign-in protection (#719): always served. Default a guard on the same store, which shares settings and
   * counters with the one of the sign-in; pass your own when it has `options` (own entries, `seen`, `day`).
   */
  guard?: SignInGuard;
  /** For "active now"; default `Date.now`. */
  clock?: Clock;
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
  /** Used within the last `ACTIVE_MINUTES`. */
  activeNow: boolean;
}

/** Workbench areas whose right opens the sign-in protection (as `SIGN_IN_PROTECTION_AREA` of the Workbench). */
const PROTECTION_AREAS = ["sign-in-protection", "users"];

/** Someone counts as "active now" who did something within this many minutes (as in Ablago). */
export const ACTIVE_MINUTES = 15;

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
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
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

/** The image itself; only its own person gets it, and nothing in it can run. */
function pictureAnswer(picture: Picture | null): Response {
  if (!picture) throw new Problem(404, "not-found", "api.not-found");
  return new Response(Uint8Array.from(Buffer.from(picture.data, "base64")), {
    headers: {
      "content-type": picture.type,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function sessionView(s: Session, currentId: string | null, now: number): SessionView {
  return {
    id: s.id,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    expiresAt: s.expiresAt,
    userAgent: s.userAgent,
    address: s.address,
    current: s.id === currentId,
    activeNow: now - s.lastUsedAt < ACTIVE_MINUTES * 60_000,
  };
}

/** The routes as one handler: `Response`, or `undefined` for paths that are not theirs. */
export function accountRoutes(
  options: AccountRoutesOptions,
): (request: Request, info?: { readonly address: string }) => Promise<Response | undefined> {
  const prefix = withoutSlash(options.prefix ?? "/api/account");
  const adminPrefix = withoutSlash(options.adminPrefix ?? "/api/accounts");
  const {
    store,
    accounts,
    passwords,
    sessions,
    secondFactor,
    oauth,
    links,
    adminAreas,
    absences,
    passwordOff,
    signInAs,
  } = options;
  const clock = options.clock ?? systemClock;
  const guard = options.guard ?? new SignInGuard(store, new AuditLog(store, clock), clock);
  const pictures = new AccountPictures(store);
  /** Where the picture is; the version makes the address new with every change. */
  const pictureAt = (p: Picture | null) => (p ? `${prefix}/picture?v=${p.version}` : null);
  const areasOf = async (a: Account) =>
    adminAreas ? adminAreas.of(a) : a.role === "admin" && !a.locked ? null : [];
  /** Giving admin rights and changing another admin's account needs full administration (#174). */
  const requireFull = async (actor: Actor, target?: Account | null, role?: string) => {
    if (!adminAreas) return;
    const touchesAdmin =
      (target && target.role === "admin" && target.id !== actor.account?.id) || role === "admin";
    if (touchesAdmin) await adminAreas.requireFull(actor);
  };

  /** Who looks after the sign-in protection: full administration, or the right to its area or to Users (#719). */
  const requireProtection = async (actor: Actor) => {
    if (actor.signedInBy) throw new SignedInAs();
    if (!isAdmin(actor)) throw new Forbidden();
    const managed = adminAreas ? await adminAreas.managedAreas(actor) : null;
    if (managed !== null && !PROTECTION_AREAS.some((a) => managed && managed.includes(a)))
      throw new Forbidden();
  };
  const protection = async (actor: Actor, address: string | undefined) => {
    const { account, address: perAddress, exceptions } = await guard.settings();
    return {
      settings: { account, address: perAddress, exceptions },
      blocks: await guard.active(),
      address: address ?? null,
      fresh: actor.account !== null && actor.fresh === true,
    };
  };

  /** A change of one's own that needs the body to be JSON first; GET needs nothing. */
  const own = async (
    request: Request,
    rest: string,
    actor: Actor & { account: Account },
    address: string | undefined,
  ) => {
    const m = request.method;
    const me = actor.account;
    const sessionId = actor.viaId;
    if (rest === "") {
      if (m === "GET") {
        const fresh = await store.accounts.get(me.id);
        // Signed in as the person (#347): who, since and until when; the person's notices stay for the person.
        const session = sessionId ? await store.sessions.get(sessionId) : null;
        const record = actor.signedInBy && signInAs && session ? await signInAs.of(session) : null;
        const own = !actor.signedInBy;
        return json({
          account: fresh,
          picture: pictureAt(await pictures.get(me.id)),
          hasPassword: await passwords.hasPassword(me.id),
          secondFactor: await secondFactor.status(me.id),
          notices: links && own ? await links.unseen(me.id) : [],
          fresh: actor.fresh === true,
          adminAreas: await areasOf(me),
          // Required, but this session ran before: the page shows a notice with the way to set it up.
          setUp: session && own ? (await sessions.toSetUp({ session, account: me })).needs : null,
          ...(passwordOff
            ? {
                passwordHint: await passwordOff.hint(me.id),
                passwordOff: await passwordOff.isOff(),
              }
            : {}),
          ...(signInAs
            ? {
                signedInAs:
                  record && session
                    ? { by: record.adminName, since: record.startedAt, until: session.expiresAt }
                    : null,
                signInAsNotices: own ? await signInAs.unseen(me.id) : [],
              }
            : {}),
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
    if (rest === "/picture") {
      if (m === "GET") return pictureAnswer(await pictures.get(me.id));
      if (m === "PUT") {
        if (Number(request.headers.get("content-length") ?? 0) > PICTURE_MAX_BYTES * 2)
          throw new Refused("invalid", "picture-size");
        const data = str((await body(request)).picture) ?? "";
        return json({
          picture: pictureAt(await pictures.setOwn(actor, Buffer.from(data, "base64"))),
        });
      }
      if (m === "DELETE") {
        await pictures.setOwn(actor, null);
        return new Response(null, { status: 204 });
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
      return json({ sessions: list.map((s) => sessionView(s, sessionId, clock())) });
    }
    if (rest === "/absence" && absences) {
      if (m === "GET") return json({ absence: await absences.get(me.id) });
      if (m === "PUT") {
        const b = await body(request);
        return json({ absence: await absences.set(actor, me.id, b) });
      }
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
    // Whom a second factor is required of (#300): admins only. A passkey fulfils it too.
    if (rest === "/second-factor/requirement") {
      await requireProtection(actor);
      if (m === "GET")
        return json({
          requirement: await secondFactor.requirement(),
          own: await secondFactor.fulfils(me.id),
        });
      if (m === "PUT") {
        const b = await body(request);
        const change = {
          ...(typeof b.admin === "boolean" ? { admin: b.admin } : {}),
          ...(typeof b.person === "boolean" ? { person: b.person } : {}),
        };
        return json({ requirement: await secondFactor.setRequirement(actor, change) });
      }
    }
    if (rest === "/sign-in-protection" || rest === "/sign-in-protection/unlock") {
      await requireProtection(actor);
      if (rest === "/sign-in-protection" && m === "GET")
        return json(await protection(actor, address));
      if (rest === "/sign-in-protection" && m === "PUT") {
        const b = await body(request);
        await guard.saveSettings(
          { account: b.account, address: b.address, exceptions: b.exceptions },
          me.id,
          () => {
            if (!actor.fresh) throw new NotFresh();
          },
        );
        return json(await protection(actor, address));
      }
      if (rest === "/sign-in-protection/unlock" && m === "POST") {
        const b = await body(request);
        const email = str(b.email) ?? "";
        const from = str(b.address) ?? "";
        if (b.kind === "account" && email) await guard.unlockAccount(email, me.id);
        else if (b.kind === "pair" && email && from) await guard.unlockPair(email, from, me.id);
        else if (b.kind === "address" && from) await guard.unlockAddress(from, me.id);
        else throw new Problem(400, "invalid", "api.invalid");
        return json(await protection(actor, address));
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
    if (rest === "/password-hint" && m === "PUT" && passwordOff) {
      const b = await body(request);
      return json({
        hint: await passwordOff.setHint(actor, { hint: b.hint, current: b.current }, (id, p) =>
          passwords.isCurrent(id, p),
        ),
      });
    }
    if (rest === "/password-off" && passwordOff) {
      if (m === "GET") return json(await passwordOff.status(actor));
      if (m === "PUT") {
        const b = await body(request);
        if (b.off === true) return json(await passwordOff.switchOff(actor, b));
        if (b.off === false) return json(await passwordOff.switchOn(actor, b));
        throw new Problem(400, "invalid", "api.invalid");
      }
    }
    if (rest === "/notices/seen" && m === "POST") {
      await body(request);
      if (!actor.signedInBy) await links?.markSeen(me.id);
      await signInAs?.markSeen(actor, me.id);
      return new Response(null, { status: 204 });
    }
    throw new Problem(404, "not-found", "api.not-found");
  };

  const admin = async (request: Request, rest: string, actor: Actor) => {
    if (actor.signedInBy) throw new SignedInAs();
    if (!isAdmin(actor)) throw new Forbidden();
    const m = request.method;
    const url = new URL(request.url);
    const now = clock();
    const row = async (a: Account) => {
      const lastActiveAt = (await store.sessions.listByAccount(a.id)).reduce<number | null>(
        (last, s) => (last === null || s.lastUsedAt > last ? s.lastUsedAt : last),
        null,
      );
      return {
        ...a,
        hasPassword: await passwords.hasPassword(a.id),
        secondFactor: (await secondFactor.status(a.id)).enabled,
        openLink: links ? await links.open(a.id) : null,
        lastActiveAt,
        activeNow: lastActiveAt !== null && now - lastActiveAt < ACTIVE_MINUTES * 60_000,
        adminAreas: await areasOf(a),
        ...(absences ? { absence: await absences.get(a.id) } : {}),
      };
    };
    if (rest === "") {
      if (m === "GET") {
        const list = await accounts.list(actor);
        return json({ accounts: await Promise.all(list.map(row)) });
      }
      if (m === "POST") {
        const b = await body(request);
        const role = str(b.role);
        const locale = str(b.locale);
        await requireFull(actor, null, role);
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
    const oneSession = /^\/([^/]+)\/sessions\/([^/]+)$/u.exec(rest);
    if (oneSession && m === "DELETE") {
      const id = decodeURIComponent(oneSession[1]!);
      const sid = decodeURIComponent(oneSession[2]!);
      await requireFull(actor, await store.accounts.get(id));
      const found = await store.sessions.get(sid);
      if (!found || found.accountId !== id) throw new Refused("not-found");
      await sessions.end(actor, sid);
      return new Response(null, { status: 204 });
    }
    const match = /^\/([^/]+)(\/[a-z-]+)?$/u.exec(rest);
    if (!match) throw new Problem(404, "not-found", "api.not-found");
    const id = decodeURIComponent(match[1]!);
    const sub = match[2] ?? "";
    // Reading is open to every admin; every change to another admin's account needs full administration.
    if (m !== "GET") await requireFull(actor, await store.accounts.get(id));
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
        if (change.role !== undefined) await requireFull(actor, null, change.role);
        if (b.adminAreas !== undefined && !adminAreas)
          throw new Problem(400, "invalid", "api.invalid");
        let account = await accounts.get(actor, id);
        if (Object.keys(change).length) account = await accounts.update(actor, id, change);
        if (b.adminAreas !== undefined && adminAreas)
          await adminAreas.set(actor, id, b.adminAreas as string[] | null);
        if (b.absence !== undefined) {
          if (!absences) throw new Problem(400, "invalid", "api.invalid");
          await absences.set(actor, id, b.absence);
        }
        return json({ account: await row(account) });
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
        return json({ sessions: list.map((s) => sessionView(s, actor.viaId, now)) });
      }
      if (m === "DELETE") return json({ ended: await sessions.endAll(actor, id) });
    }
    throw new Problem(404, "not-found", "api.not-found");
  };

  return async (request, info) => {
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
        ? await own(request, path.slice(prefix.length), person, info?.address)
        : await admin(request, path.slice(adminPrefix.length), person);
    } catch (error) {
      if (error instanceof Problem)
        return answer(error.status, error.code, error.key, error.values);
      if (error instanceof NotFresh) return answer(403, "not-fresh", "api.not-fresh");
      if (error instanceof WeakPassword)
        return answer(400, `password-${error.problem}`, `password.${error.problem}`, {
          min: MIN_LENGTH,
        });
      if (error instanceof SignedInAs) return answer(403, "signed-in-as", "api.signed-in-as");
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
    "full-admin": [403, "api.full-admin"],
    "signed-in-as": [403, "api.signed-in-as"],
    "sign-in-as-admin": [403, "api.sign-in-as-admin"],
    "not-admin": [400, "api.not-admin"],
    absence: [400, "api.absence"],
    "picture-type": [400, "api.picture-type"],
    "picture-size": [400, "api.picture-size"],
    "one-account": [409, "api.one-account"],
    "password-off": [409, "api.password-off"],
    hint: [400, "api.hint"],
    "hint-reveals": [400, "api.hint-reveals"],
    understood: [400, "api.understood"],
  };
  // The guard names the entries it does not understand; the sentence says what is allowed.
  if (error.message.startsWith("exceptions:")) return [400, "api.exceptions"];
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
