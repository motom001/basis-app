// From Ablago (motom001/dms), server/src/konten/konten.routen.ts (routes of the admin mode).
import type { Actor } from "../accounts/accounts.js";
import { Forbidden, NotFresh } from "../errors.js";
import { freshSignIn } from "../pages/routes.js";
import { type AdminMode, AdminModeRefused, type AdminModeStatus } from "./admin-mode.js";
import { type Locale, type TextKey, localeOf, text } from "./texts.js";

export interface AdminModeRoutesOptions {
  /**
   * Who is asking, **as signed in** (not passed through `AdminMode.effective`): the routes must see the admin
   * role to offer the switch. Null when not signed in.
   */
  authenticate(request: Request): Promise<Actor | null>;
  /** The asker's language; default from `Accept-Language`. */
  locale?(request: Request): Locale;
  /** Name of the app in texts ("Administer Ablago"); default "the app". */
  app?: string;
  /** Where the fresh sign-in leads back to; default `/`. */
  returnTo?(request: Request): string;
  /** Time zone for "since 10:42"; default the server's. */
  timeZone?: string;
  /** Prefix of the routes; default `/api/admin-mode`. */
  prefix?: string;
}

/**
 * The JSON routes of the admin mode, on Web `Request` → `Response` (ADR 0001). Returns undefined for requests
 * that are not its own.
 *
 * - `GET  {prefix}`: status with the quiet line and, in the mode, who else is administering; not activity
 * - `POST {prefix}/on`: switch on; 403 `notFresh` with `fresh` (the confirm page) when a sign-in is needed
 * - `POST {prefix}/off`: switch off
 */
export function adminModeRoutes(
  mode: AdminMode,
  options: AdminModeRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = (options.prefix ?? "/api/admin-mode").replace(/\/$/, "");
  const localeFor = options.locale ?? localeOf;
  const app = options.app ? { app: options.app } : {};

  return async (request) => {
    const path = new URL(request.url).pathname.replace(/(.)\/$/, "$1");
    const sub =
      path === prefix ? "" : path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
    if (sub === null) return undefined;
    const allowed: Record<string, string> = { "": "GET", "/on": "POST", "/off": "POST" };
    const allow = allowed[sub];
    if (!allow) return undefined;
    const method = request.method.toUpperCase();
    if (method !== allow) return new Response(null, { status: 405, headers: { allow } });

    const locale = localeFor(request);
    const fail = (status: number, key: TextKey, extra: Record<string, unknown> = {}) =>
      json({ error: key, message: text(locale, key, app), ...extra }, status);
    const actor = await options.authenticate(request);
    if (!actor || actor.account === null) return fail(401, "signInRequired");

    const answer = async (status: AdminModeStatus) => {
      const others = status.on ? await mode.others(actor) : [];
      const time = new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        ...(options.timeZone ? { timeZone: options.timeZone } : {}),
      });
      const names = others
        .map((o) => text(locale, "otherPerson", { name: o.name, time: time.format(o.since) }))
        .join(", ");
      return json({
        ...status,
        line: status.on
          ? `${text(locale, "line")} · ${text(locale, "minutesLeft", { minutes: status.minutesLeft ?? 0 })}`
          : null,
        others: others.map((o) => ({ name: o.name, since: new Date(o.since).toISOString() })),
        othersText: others.length ? text(locale, "others", { names }) : null,
        action: status.on ? text(locale, "end") : status.may ? text(locale, "start", app) : null,
        hint:
          status.may && !status.on && !status.oneClick
            ? text(locale, "confirmText", { minutes: status.minutes })
            : null,
      });
    };

    try {
      if (sub === "") return await answer(await mode.status(actor));
      if (sub === "/off") return await answer(await mode.switchOff(actor));
      return await answer(await mode.switchOn(actor));
    } catch (e) {
      if (e instanceof NotFresh) {
        const next = options.returnTo?.(request) ?? "/";
        return fail(403, "notFresh", { fresh: freshSignIn(next).headers.get("location") });
      }
      if (e instanceof AdminModeRefused) return fail(403, "actingFor");
      if (e instanceof Forbidden) return fail(403, "notAdmin");
      throw e;
    }
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
