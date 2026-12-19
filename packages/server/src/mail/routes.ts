import type { Discovery } from "./discovery.js";
import { MailError } from "./mail-error.js";
import type { MailService } from "./mail.js";
import type { Actor } from "./ports.js";
import { MAIL_PROVIDERS } from "./providers.js";
import { localeOf, text, type Locale } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

export interface MailRoutesOptions {
  service: MailService;
  /** Who is asking; null = nobody signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Path prefix, default `/api/mail`. */
  prefix?: string;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

/** The language of the answer: the account's, then the browser's. */
function localeFor(actor: Actor | null, request: Request): Locale {
  return localeOf(actor?.locale ?? request.headers.get("accept-language"));
}

/** Discovery with the texts a page shows: where the suggestion comes from, whom it asked, the provider's notes. */
function explainDiscovery(d: Discovery, locale: Locale, app: string) {
  const provider = d.found?.provider
    ? MAIL_PROVIDERS.find((p) => p.id === d.found?.provider)
    : null;
  return {
    ...d,
    source: d.found ? text(locale, `discovery.source.${d.found.source}`) : null,
    leftDevice: d.asked.length
      ? text(locale, "discovery.asked", { who: d.asked.join(", ") })
      : text(locale, "discovery.offline"),
    notFound: d.found
      ? null
      : {
          title: text(locale, "discovery.notFound", { app, domain: d.domain }),
          text: text(locale, "discovery.notFoundText"),
          thunderbird: text(locale, "discovery.thunderbird", { domain: d.domain }),
        },
    provider: provider
      ? {
          id: provider.id,
          name: provider.name,
          oauth: provider.oauth ?? null,
          hints: provider.hints.map((h) => ({
            text: text(locale, h.text, { provider: provider.name }),
            ...(h.link
              ? { link: h.link, linkText: text(locale, "hint.help", { provider: provider.name }) }
              : {}),
          })),
        }
      : null,
  };
}

/**
 * The JSON routes of "E-mail and address", for admins only:
 *
 * - `GET  {prefix}/settings`: address and sending settings, never the password
 * - `PUT  {prefix}/settings`: `{ publicUrl?, mail? }`, each part optional
 * - `POST {prefix}/suggest`: `{ email, thunderbird? }`, suggests server, port and connection type
 * - `POST {prefix}/test-connection`: the form's values, signs in without sending
 * - `POST {prefix}/test-mail`: `{ mail, to }`, sends a test mail
 *
 * Returns undefined for every other path, so the app goes on with its own routes.
 */
export function mailRoutes(
  o: MailRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = withoutSlash(o.prefix ?? "/api/mail");
  const routes: Record<string, string> = {
    "GET /settings": "view",
    "PUT /settings": "save",
    "POST /suggest": "suggest",
    "POST /test-connection": "testConnection",
    "POST /test-mail": "testMail",
  };
  return async (request) => {
    const path = new URL(request.url).pathname;
    if (path !== prefix && !path.startsWith(`${prefix}/`)) return undefined;
    const route = routes[`${request.method} ${path.slice(prefix.length)}`];
    if (!route) return undefined;

    const actor = await o.authenticate(request);
    const locale = localeFor(actor, request);
    if (!actor) return json(401, { error: text(locale, "http.forbidden") });
    if (actor.role !== "admin") return json(403, { error: text(locale, "http.forbidden") });

    let body: Record<string, unknown> = {};
    if (request.method !== "GET") {
      try {
        const raw = await request.text();
        const parsed: unknown = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
        body = parsed as Record<string, unknown>;
      } catch {
        return json(400, { error: text(locale, "http.badRequest") });
      }
    }

    const s = o.service;
    try {
      switch (route) {
        case "view":
          return json(200, await s.view(locale));
        case "save":
          // Address first: if the mail settings are refused, the address is still saved and the answer says why.
          if ("publicUrl" in body) await s.savePublicUrl(body.publicUrl, actor.id);
          if ("mail" in body) await s.saveSettings(body.mail, actor.id);
          return json(200, { ...(await s.view(locale)), message: text(locale, "settings.saved") });
        case "suggest": {
          const d = await s.suggestServer(body);
          return json(200, explainDiscovery(d, locale, s.appName));
        }
        case "testConnection":
          return json(200, await s.testConnection(body, locale, actor.id));
        default:
          return json(200, await s.sendTestMail(body.mail, body.to, locale, actor.id));
      }
    } catch (e) {
      if (e instanceof MailError)
        return json(e.status, {
          error: e.messageIn(locale),
          ...(e.technical ? { technical: e.technical } : {}),
        });
      throw e;
    }
  };
}
