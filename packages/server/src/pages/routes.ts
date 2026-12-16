import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { Actor } from "../accounts/accounts.js";
import type { Handler, RequestInfo } from "../http/node.js";
import type { OAuthServer } from "../oauth/server.js";
import type { Rescue } from "../rescue/rescue.js";
import type { PasswordLinks } from "../signin/links.js";
import type { SignInFlow, SignInIdentifier } from "../signin/flow.js";
import { NotFresh, Refused } from "../errors.js";
import { Blocked } from "../signin/guard.js";
import { HashBusy } from "../signin/password-hash.js";
import type { Sessions } from "../signin/sessions.js";
import { WeakPassword } from "../signin/signin.js";
import { MIN_LENGTH } from "../signin/password-policy.js";
import type { Account, Session } from "../store/types.js";
import {
  ASSETS,
  type Brand,
  PAGES_CSS,
  type Safe,
  brandCss,
  brandLogo,
  button,
  html,
  layout,
  notice,
} from "./html.js";
import { ACCOUNT_PAGES, type AccountPageServices, accountPages } from "./account-pages.js";
import { type Locale, type TextKey, pickLocale, text } from "./texts.js";
import { text as passkeyText } from "../passkeys/texts.js";
import type { Oidc } from "../oidc/oidc.js";
import { START_PATH, afterSignOut } from "../oidc/routes.js";
import {
  cookieName,
  localPath,
  normalBase,
  page,
  readCookie,
  readForm,
  redirect,
  sameOrigin,
  sessionCookie,
  withinBase,
} from "./respond.js";
export { normalBase, withinBase } from "./respond.js";

/**
 * The server's own pages (#28, #23, #24): sign-in with password and second factor, sign-out, the consent page
 * for connecting an app, and the connected apps. Server-rendered HTML without script (ADR 0001, decision 8),
 * styled with `@basis-app/ui`, in English and German.
 *
 *   GET/POST /signin            password, then the second factor if one is set up
 *   POST     /signin/code       the code from the authenticator app or a recovery code
 *   POST     /signout
 *   GET/POST /signin/fresh      password (and code) again before a sensitive action (#42)
 *   GET/POST /oauth/consent     what an app asks for; allow or deny (the target of `/oauth/authorize`)
 *   GET      /account/apps      connected apps
 *   POST     /account/apps      disconnect one
 *   GET/POST /rescue/<token>    set a password with a link from the emergency access (#18)
 *   GET/POST /password/<token>  set a password with an invitation or password link (#41)
 *   GET/POST /account/notices   after sign-in: a password link for this account was shown to an admin
 *   GET/POST /account, /account/second-factor, /admin/accounts   with `account`: see `account-pages.ts`
 *   GET      /_basis/…          styles
 *
 * With `provider` (#39) the sign-in page offers the sign-in provider too (`/signin/provider`, served by
 * `oidcRoutes`), the password is refused for accounts that may sign in only through the provider, and sign-out
 * also signs out at the provider when its settings say so.
 *
 * Forms are accepted only from the same origin (`Origin`, else `Sec-Fetch-Site`); the session cookie is
 * `HttpOnly`, `SameSite=Lax` and, over https, `__Host-` and `Secure`.
 */

export interface PageOptions {
  /** The name of the installation, shown on every page. */
  site: string;
  flow: SignInFlow;
  sessions: Sessions;
  oauth?: OAuthServer;
  /** The emergency access; without it `/rescue/…` is not served. */
  rescue?: Rescue;
  /** Invitations and password links; without them `/password/…` is not served. */
  links?: PasswordLinks;
  /** Where to go after sign-in when nothing else was asked for. Default `/`. */
  home?: string;
  /** Offer passkeys (#44) on the sign-in, code and confirm pages; the app serves `passkeyRoutes` too. */
  passkeys?: boolean;
  /**
   * Sign-in through an OpenID Connect provider (#39). When it is on and complete, the sign-in page shows its
   * button, the password step asks `passwordAllowed`, and `/signout` also signs out at the provider. The app
   * serves `oidcRoutes` too.
   */
  provider?: Oidc;
  /**
   * My account, setting up the second factor, and the admin's account list (#28): `/account`,
   * `/account/second-factor` and `/admin/accounts`. Without it these pages are not served.
   */
  account?: AccountPageServices;
  /** The app's colours and mark (#28) on every page; `#hex` and one SVG only, checked when the routes are made. */
  brand?: Brand;
  /**
   * What the sign-in page asks for besides the password (#184): `email` (default), `username` (a name or an
   * e-mail address) or `none` (password only, for an app with one person or one admin; `account` names that
   * account's e-mail address, else the one active account signs in).
   */
  signIn?: { identifier?: SignInIdentifier; account?: string };
  /**
   * Serve the pages under a path, e.g. `/auth` (#160): `/auth/signin`, `/auth/account`, `/auth/_basis/…`.
   * Every link, form and redirect of the pages follows it; `next` and `home` stay paths of the whole site.
   * Give the same `base` to `oidcRoutes` and `passkeyRoutes`, `consentPath: "<base>/oauth/consent"` to the
   * `OAuthServer`, and `signInPath: "<base>/signin"` to `signInFetch`. The session cookie stays on `/`.
   */
  base?: string;
}

/** The signed-in person of a request, for the app's own routes too. */
export async function sessionOf(
  sessions: Sessions,
  req: Request,
  info: RequestInfo,
): Promise<{ session: Session; account: Account; actor: Actor } | null> {
  const found = await sessions.authenticate(readCookie(req, cookieName(info)));
  if (!found) return null;
  return {
    ...found,
    actor: {
      account: found.account,
      via: "session",
      viaId: found.session.id,
      fresh: sessions.isFresh(found.session),
    },
  };
}

/**
 * Where to send a person whose action was refused with `NotFresh` (#42): the confirm page, which leads back to
 * `next` (a path on this site) afterwards.
 */
export function freshSignIn(next: string, base = ""): Response {
  return redirect(`${base}/signin/fresh?next=${encodeURIComponent(localPath(next, "/"))}`);
}

/** How a page names an account: its name, else its e-mail address. */
const nameOf = (account: Account) => account.name || account.email;

let uiCss: Map<string, string> | undefined;
async function uiStyle(name: string): Promise<string | null> {
  if (!["tokens.css", "parts.css"].includes(name)) return null;
  uiCss ??= new Map();
  const cached = uiCss.get(name);
  if (cached !== undefined) return cached;
  const require = createRequire(import.meta.url);
  const css = await readFile(require.resolve(`@basis-app/ui/${name}`), "utf8");
  uiCss.set(name, css);
  return css;
}

/**
 * The style sheets of the server's pages under `/_basis` (`ui/tokens.css`, `ui/parts.css`, `pages.css`,
 * `brand.css` with a brand's colours, and `logo.svg` with its mark), for an app that shows a page of its own in the same look before its services run, such
 * as a setup page on the first start (#243). `pageRoutes` serves them the same way.
 */
export function pageAssets(
  options: { base?: string; brand?: string; logo?: string } = {},
): Handler {
  const b = normalBase(options.base);
  return async (req) => {
    if (req.method !== "GET") return null;
    const path = withinBase(new URL(req.url).pathname, b);
    if (path === null || !path.startsWith(`${ASSETS}/`)) return null;
    const name = path.slice(ASSETS.length + 1);
    if (name === "logo.svg" && options.logo !== undefined) {
      return new Response(options.logo, {
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "public, max-age=3600",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const css =
      name === "pages.css"
        ? PAGES_CSS
        : name === "brand.css"
          ? (options.brand ?? null)
          : name.startsWith("ui/")
            ? await uiStyle(name.slice(3))
            : null;
    if (css === null) return null;
    return new Response(css, {
      headers: {
        "Content-Type": "text/css; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
}

export function pageRoutes(
  options: PageOptions,
): (req: Request, info: RequestInfo) => Promise<Response | null> {
  const { site, flow, sessions, oauth, rescue, links, provider } = options;
  const home = options.home ?? "/";
  const b = normalBase(options.base);
  const identifier: SignInIdentifier = options.signIn?.identifier ?? "email";
  const soleAccount = options.signIn?.account;
  const refusedKey: TextKey =
    identifier === "none"
      ? "signin.refused-password"
      : identifier === "username"
        ? "signin.refused-username"
        : "signin.refused";
  const maxAge = 30 * 24 * 3600;

  const localeOf = (req: Request, account?: Account | null) =>
    pickLocale(account?.locale, req.headers.get("accept-language"));
  const t = (locale: Locale, key: TextKey, vars?: Record<string, string | number>) =>
    text(locale, key, vars);
  const brand = options.brand?.accent !== undefined ? brandCss(options.brand) : null;
  const logo = options.brand ? brandLogo(options.brand) : null;
  const show = (status: number, locale: Locale, title: TextKey, body: Safe, headers = {}) =>
    page(
      status,
      layout(locale, t(locale, title), site, body, {
        brand: brand !== null,
        logo: logo !== null,
        base: b,
      }),
      headers,
    );
  const account = options.account
    ? accountPages({
        site,
        sessions,
        oauth,
        links,
        brand: brand !== null,
        logo: logo !== null,
        base: b,
        ...options.account,
      })
    : null;

  const passkeyLink = (locale: Locale, href: string, key: "signin.button" | "fresh.button") =>
    options.passkeys
      ? html`<p><a href="${href}">${passkeyText(locale, key, { app: site })}</a></p>`
      : "";
  const providerButton = (
    locale: Locale,
    next: string,
    offer: { label: string; href: string } | null,
  ) =>
    offer
      ? html`<p class="bas-muted">${t(locale, "signin.or")}</p>
          <p>
            <a
              class="ba-button ba-button--secondary"
              href="${offer.href === START_PATH ? `${b}${START_PATH}?next=${encodeURIComponent(next)}` : offer.href}"
              ><span class="ba-button__label">${offer.label}</span></a
            >
          </p>`
      : "";
  /** The field besides the password (#184); password only keeps a hidden user name for password managers. */
  const whoField = (locale: Locale, sole: string): Safe =>
    identifier === "none"
      ? html`<input type="hidden" name="username" value="${sole}" autocomplete="username" />`
      : identifier === "username"
        ? html`<label class="bas-field"
            >${t(locale, "signin.username")}<input
              name="email"
              type="text"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              required
              autofocus
          /></label>`
        : html`<label class="bas-field"
            >${t(locale, "signin.email")}<input
              name="email"
              type="email"
              autocomplete="username"
              required
              autofocus
          /></label>`;
  const signInForm = (
    locale: Locale,
    next: string,
    message?: Safe,
    offer: { label: string; href: string } | null = null,
    who: Safe = whoField(locale, ""),
  ) =>
    html`<h1>${t(locale, "signin.title")}</h1>
      <p class="bas-muted">${t(locale, "signin.lead", { app: site })}</p>
      ${message}
      <form method="post" action="${b}/signin">
        <input type="hidden" name="next" value="${next}" />
        ${who}
        <label class="bas-field"
          >${t(locale, "signin.password")}<input
            name="password"
            type="password"
            autocomplete="current-password"
            required
            ${identifier === "none" ? html`autofocus` : ""}
        /></label>
        <div class="ba-button-row">${button(t(locale, "signin.submit"), "primary")}</div>
      </form>
      ${passkeyLink(locale, `${b}/signin/passkey?next=${encodeURIComponent(next)}`, "signin.button")}
      ${providerButton(locale, next, offer)}`;
  /** The sign-in page's form with the provider's button when one is on (#39). */
  const signInPage = async (locale: Locale, next: string, message?: Safe) =>
    signInForm(
      locale,
      next,
      message,
      provider ? await provider.button(locale) : null,
      whoField(locale, identifier === "none" ? await flow.identify("", "none", soleAccount) : ""),
    );

  /** While the password is switched off (#348): one button signs in the one account. */
  const offPage = (locale: Locale, next: string, name: string, message?: Safe) =>
    html`<h1>${t(locale, "signin.title")}</h1>
      ${notice("bad", t(locale, "signin.off.lead", { app: site, name }))} ${message}
      <form method="post" action="${b}/signin">
        <input type="hidden" name="next" value="${next}" />
        <div class="ba-button-row">
          ${button(t(locale, "signin.off.submit", { name }), "primary")}
        </div>
      </form>`;
  /** The one account while the password is off, else null. */
  const offAccount = async () => (flow.passwordOff ? flow.passwordOff.soleAccount() : null);

  const codeForm = (locale: Locale, pending: string, next: string, message?: Safe) =>
    html`<h1>${t(locale, "signin.code.title")}</h1>
      <p class="bas-muted">${t(locale, "signin.code.lead")}</p>
      ${message}
      <form method="post" action="${b}/signin/code">
        <input type="hidden" name="pending" value="${pending}" />
        <input type="hidden" name="next" value="${next}" />
        <label class="bas-field"
          >${t(locale, "signin.code")}<input
            name="code"
            autocomplete="one-time-code"
            inputmode="text"
            required
            autofocus
        /></label>
        <div class="ba-button-row">${button(t(locale, "signin.code.submit"), "primary")}</div>
      </form>
      ${
        options.passkeys
          ? html`<form method="post" action="${b}/signin/passkey/second">
              <input type="hidden" name="pending" value="${pending}" />
              <input type="hidden" name="next" value="${next}" />
              ${button(passkeyText(locale, "second.offer", { app: site }))}
            </form>`
          : ""
      }`;

  /**
   * The confirm page (#42). `password`: the account may confirm with its password (it has one, and the
   * provider allows it); else only the provider or a passkey can confirm. `via`: the provider's button.
   */
  const freshForm = (
    locale: Locale,
    next: string,
    ways: { password: boolean; code: boolean; via: { label: string } | null },
    message?: Safe,
  ) =>
    html`<h1>${t(locale, "fresh.title")}</h1>
      <p class="bas-muted">
        ${t(locale, !ways.password ? "fresh.lead-provider" : ways.code ? "fresh.lead-code" : "fresh.lead")}
      </p>
      ${message}
      ${
        ways.password
          ? html`<form method="post" action="${b}/signin/fresh">
              <input type="hidden" name="next" value="${next}" />
              <label class="bas-field"
                >${t(locale, "signin.password")}<input
                  name="password"
                  type="password"
                  autocomplete="current-password"
                  required
                  autofocus
              /></label>
              ${
                ways.code
                  ? html`<label class="bas-field"
                      >${t(locale, "signin.code")}<input
                        name="code"
                        autocomplete="one-time-code"
                        required
                    /></label>`
                  : ""
              }
              <div class="ba-button-row">${button(t(locale, "fresh.submit"), "primary")}</div>
            </form>`
          : ""
      }
      ${
        ways.via
          ? html`<p>
              <a
                class="ba-button${ways.password ? "" : " ba-button--primary"}"
                href="${b}${START_PATH}?next=${encodeURIComponent(next)}&amp;fresh=1"
                ><span class="ba-button__label">${ways.via.label}</span></a
              >
            </p>`
          : ""
      }
      ${!ways.password && !ways.via && !options.passkeys ? notice("warn", t(locale, "fresh.none")) : ""}
      ${passkeyLink(locale, `${b}/signin/passkey/fresh?next=${encodeURIComponent(next)}`, "fresh.button")}`;

  /** Runs a sign-in step and answers with the next page or the redirect with the cookie. */
  const step = async (
    locale: Locale,
    info: RequestInfo,
    next: string,
    run: () => ReturnType<SignInFlow["withPassword"]>,
    again: (message: Safe) => Safe | Promise<Safe>,
    refused: TextKey = refusedKey,
    hint?: () => Promise<string>,
  ): Promise<Response> => {
    try {
      const result = await run();
      if (result.status === "signed-in") {
        const cookie = { "Set-Cookie": sessionCookie(info, result.token, maxAge) };
        if (links && (await links.unseen(result.account.id)).length > 0)
          return redirect(`${b}/account/notices?next=${encodeURIComponent(next)}`, cookie);
        return redirect(next, cookie);
      }
      if (result.status === "second-factor") {
        return show(200, locale, "signin.code.title", codeForm(locale, result.pending, next));
      }
      const providerOnly = result.status === "refused" && result.reason === "provider-only";
      const why = providerOnly ? "signin.provider-only" : refused;
      // The password hint (#348): only after a wrong password, never for a provider-only refusal.
      const shown = !providerOnly && hint ? await hint() : "";
      return show(
        401,
        locale,
        "signin.title",
        await again(
          html`${notice("bad", t(locale, why))}${shown ? notice("info", t(locale, "signin.hint", { hint: shown })) : ""}`,
        ),
      );
    } catch (error) {
      if (error instanceof Blocked) {
        const message =
          error.minutes === null
            ? t(locale, "signin.blocked-forever")
            : t(locale, "signin.blocked", { minutes: Math.max(1, error.minutes) });
        return show(429, locale, "signin.title", await again(notice("bad", message)));
      }
      if (error instanceof HashBusy) {
        return show(
          503,
          locale,
          "signin.title",
          await again(notice("warn", t(locale, "signin.busy"))),
          {
            "Retry-After": "5",
          },
        );
      }
      throw error;
    }
  };

  const consentPage = async (
    locale: Locale,
    actor: Actor,
    account: Account,
    id: string,
  ): Promise<Response> => {
    const info = oauth ? await oauth.request(actor, id) : null;
    if (!info)
      return show(
        410,
        locale,
        "consent.title",
        html`<h1>${t(locale, "consent.title")}</h1>
          ${notice("warn", t(locale, "consent.gone"))}`,
      );
    const scopes = info.scopes;
    return show(
      200,
      locale,
      "consent.title",
      html`<h1>${t(locale, "consent.title")}</h1>
        <p>${t(locale, "consent.lead", { app: info.app, site, name: account.name })}</p>
        <p class="bas-muted">
          ${info.loopback ? t(locale, "consent.loopback") : t(locale, "consent.host", { host: info.host })}
        </p>
        ${info.source === "fixed" ? html`<p class="bas-muted">${t(locale, "consent.fixed")}</p>` : notice("warn", t(locale, "consent.registered"))}
        ${info.blocked ? notice("warn", t(locale, "consent.paused")) : ""}
        <form method="post" action="${b}/oauth/consent">
          <input type="hidden" name="request" value="${id}" />
          ${
            scopes.length
              ? html`<fieldset class="ba-card">
                  <legend>${t(locale, "consent.scopes")}</legend>
                  ${scopes.map(
                    (s) =>
                      html`<label class="bas-check"
                        ><input
                          type="checkbox"
                          name="scope"
                          value="${s.name}"
                          ${s.writes ? "" : "checked"}
                        />
                        ${s.label[locale]}</label
                      >`,
                  )}
                </fieldset>`
              : notice("info", t(locale, "consent.none"))
          }
          <div class="ba-button-row">
            ${
              info.blocked
                ? html`<a
                    class="ba-button ba-button--primary"
                    href="${b}/oauth/consent?request=${encodeURIComponent(id)}"
                    >${t(locale, "consent.reload")}</a
                  >`
                : scopes.length
                  ? button(t(locale, "consent.allow"), "primary", "decision", "allow")
                  : ""
            }${button(t(locale, "consent.deny"), "secondary", "decision", "deny")}
          </div>
        </form>`,
    );
  };

  const appsPage = async (locale: Locale, actor: Actor, message?: Safe): Promise<Response> => {
    const list = oauth ? await oauth.connections(actor) : [];
    const date = (at: number) =>
      new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(at);
    const labels = new Map((oauth?.scopes ?? []).map((s) => [s.name, s.label[locale]]));
    return show(
      200,
      locale,
      "apps.title",
      html`<h1>${t(locale, "apps.title")}</h1>
        <p class="bas-muted">${t(locale, "apps.lead", { site })}</p>
        ${message}
        ${
          list.length
            ? html`<ul class="ba-entries">
                ${list.map(
                  (c) =>
                    html`<li class="ba-entry ba-card">
                      <div class="ba-entry__head">
                        <strong class="ba-entry__title">${c.app}</strong>
                        <span class="bas-muted">${c.host}</span>
                      </div>
                      <p class="ba-entry__sub">
                        ${t(locale, "apps.since", { date: date(c.createdAt) })},
                        ${c.lastUsedAt === null ? t(locale, "apps.never") : t(locale, "apps.used", { date: date(c.lastUsedAt) })}
                      </p>
                      <p class="ba-entry__sub">
                        ${c.scopes.map((s) => labels.get(s) ?? s).join(" · ")}
                      </p>
                      <form method="post" action="${b}/account/apps" class="bas-inline">
                        <input
                          type="hidden"
                          name="id"
                          value="${c.id}"
                        />${button(t(locale, "apps.disconnect"), "danger")}
                      </form>
                    </li>`,
                )}
              </ul>`
            : html`<p>${t(locale, "apps.none")}</p>`
        }
        <div class="ba-button-row">
          ${
            account
              ? html`<a class="ba-button" href="${b}/account"
                  ><span class="ba-button__label">${t(locale, "apps.account")}</span></a
                >`
              : ""
          }
          <form method="post" action="${b}/signout">${button(t(locale, "signout.submit"))}</form>
        </div>`,
    );
  };

  /** One page for every one-time link that sets a password: emergency access, invitation, password link. */
  interface PasswordPage {
    title: TextKey;
    gone: TextKey;
    peek: (token: string) => Promise<Account | null>;
    use: (token: string, password: string) => Promise<Account | null>;
    lead: (locale: Locale, account: Account) => string;
    after?: (locale: Locale, account: Account) => Safe | string;
  }

  const passwordPage = async (
    req: Request,
    info: RequestInfo,
    path: string,
    kind: PasswordPage,
  ): Promise<Response> => {
    const locale = localeOf(req);
    if (req.method !== "GET" && req.method !== "POST") return new Response(null, { status: 405 });
    const token = path.slice(path.lastIndexOf("/") + 1);
    const account = await kind.peek(token);
    const heading = html`<h1>${t(locale, kind.title)}</h1>`;
    if (!account)
      return show(410, locale, kind.title, html`${heading}${notice("warn", t(locale, kind.gone))}`);
    const form = (message?: Safe) =>
      show(
        message ? 400 : 200,
        locale,
        kind.title,
        html`${heading}
          <p>${kind.lead(locale, account)}</p>
          ${message}
          <form method="post" action="${b}${path}">
            <input type="hidden" name="username" value="${account.email}" autocomplete="username" />
            <label class="bas-field"
              >${t(locale, "rescue.password")}<input
                name="password"
                type="password"
                autocomplete="new-password"
                minlength="${MIN_LENGTH}"
                required
                autofocus
            /></label>
            <label class="bas-field"
              >${t(locale, "rescue.repeat")}<input
                name="repeat"
                type="password"
                autocomplete="new-password"
                required
            /></label>
            <div class="ba-button-row">${button(t(locale, "rescue.submit"), "primary")}</div>
          </form>`,
      );
    if (req.method === "GET") return form();
    if (!sameOrigin(req, info)) return form(notice("bad", t(locale, "signin.foreign")));
    const data = await readForm(req);
    const password = data.get("password") ?? "";
    if (password !== (data.get("repeat") ?? "")) {
      return form(notice("bad", t(locale, "rescue.mismatch")));
    }
    try {
      const done = await kind.use(token, password);
      if (!done)
        return show(
          410,
          locale,
          kind.title,
          html`${heading}${notice("warn", t(locale, kind.gone))}`,
        );
      return show(
        200,
        locale,
        kind.title,
        html`${heading} ${notice("good", t(locale, "rescue.done", { email: done.email }))}
          ${kind.after?.(locale, done) ?? ""}
          <p>
            <a class="ba-button ba-button--primary" href="${b}/signin"
              ><span class="ba-button__label">${t(locale, "rescue.signin")}</span></a
            >
          </p>`,
      );
    } catch (error) {
      if (error instanceof WeakPassword) {
        return form(notice("bad", t(locale, `password.${error.problem}`, { min: MIN_LENGTH })));
      }
      throw error;
    }
  };

  const rescueKind: PasswordPage | null = rescue
    ? {
        title: "rescue.title",
        gone: "rescue.gone",
        peek: (token) => rescue.peek(token),
        use: (token, password) => rescue.use(token, password),
        lead: (locale, account) =>
          account.email.endsWith("@rescue.invalid")
            ? t(locale, "rescue.lead-new", { email: account.email })
            : t(locale, "rescue.lead-existing", { name: account.name, email: account.email }),
        after: (locale, account) =>
          account.email.endsWith("@rescue.invalid")
            ? html`<p>${t(locale, "rescue.done-new")}</p>`
            : "",
      }
    : null;

  /** Invitations and password links (#41). */
  const linkKind: PasswordPage | null = links
    ? {
        title: "link.title",
        gone: "link.gone",
        peek: async (token) => (await links.peek(token))?.account ?? null,
        use: (token, password) => links.use(token, password),
        lead: (locale, account) =>
          t(locale, "link.lead", { name: account.name, email: account.email }),
      }
    : null;

  /** After sign-in: notices that a password link for this account was shown to an admin (#41). */
  const noticePage = async (locale: Locale, accountId: string, next: string) => {
    const list = links ? await links.unseen(accountId) : [];
    const when = (at: number) =>
      new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(at);
    return show(
      200,
      locale,
      "link.notice.title",
      html`<h1>${t(locale, "link.notice.title")}</h1>
        ${list.map((n) => notice("warn", t(locale, "link.notice", { by: n.by, at: when(n.at) })))}
        <p>${t(locale, "link.notice.lead")}</p>
        <form method="post" action="${b}/account/notices">
          <input type="hidden" name="next" value="${next}" />
          <div class="ba-button-row">${button(t(locale, "link.notice.ok"), "primary")}</div>
        </form>`,
    );
  };

  const assets = pageAssets({ base: b, ...(brand ? { brand } : {}), ...(logo ? { logo } : {}) });

  return async (req, info) => {
    const url = new URL(req.url);
    const path = withinBase(url.pathname, b);
    if (path === null) return null;
    const method = req.method;

    const asset = await assets(req, info);
    if (asset) return asset;

    if (/^\/rescue\/[\w-]{1,100}$/u.test(path)) {
      return rescueKind ? passwordPage(req, info, path, rescueKind) : null;
    }
    if (/^\/password\/[\w-]{1,100}$/u.test(path)) {
      return linkKind ? passwordPage(req, info, path, linkKind) : null;
    }

    const pages = [
      "/signin",
      "/signin/code",
      "/signin/fresh",
      "/signout",
      "/oauth/consent",
      "/account/apps",
      "/account/notices",
      ...(account ? ACCOUNT_PAGES : []),
    ];
    if (!pages.includes(path)) return null;
    if (method !== "GET" && method !== "POST") return new Response(null, { status: 405 });
    const me = await sessionOf(sessions, req, info);
    const locale = localeOf(req, me?.account);
    if (method === "POST" && !sameOrigin(req, info)) {
      return show(
        403,
        locale,
        "error.title",
        html`<h1>${t(locale, "error.title")}</h1>
          ${notice("bad", t(locale, "signin.foreign"))}`,
      );
    }
    const context = { address: info.address, userAgent: req.headers.get("user-agent") ?? "" };

    if (path === "/signin") {
      if (method === "GET") {
        const next = localPath(url.searchParams.get("next"), home);
        if (me) return redirect(next);
        const sole = await offAccount();
        if (sole) return show(200, locale, "signin.title", offPage(locale, next, nameOf(sole)));
        return show(200, locale, "signin.title", await signInPage(locale, next));
      }
      const form = await readForm(req);
      const next = localPath(form.get("next"), home);
      const sole = await offAccount();
      if (sole)
        return step(
          locale,
          info,
          next,
          () => flow.withoutPassword(context),
          (m) => offPage(locale, next, nameOf(sole), m),
        );
      let who = "";
      return step(
        locale,
        info,
        next,
        async () => {
          who = await flow.identify(form.get("email") ?? "", identifier, soleAccount);
          return flow.withPassword(
            who,
            form.get("password") ?? "",
            context,
            provider ? { passwordAllowed: (account) => provider.passwordAllowed(account) } : {},
          );
        },
        (m) => signInPage(locale, next, m),
        refusedKey,
        // Only with the password alone (`none`): there the account is known without anyone typing it.
        identifier === "none" ? () => flow.passwordHint(who) : undefined,
      );
    }
    if (path === "/signin/code") {
      if (method !== "POST") return redirect(`${b}/signin`);
      const form = await readForm(req);
      const next = localPath(form.get("next"), home);
      return step(
        locale,
        info,
        next,
        () =>
          flow.withSecondFactor(
            form.get("pending") ?? "",
            (form.get("code") ?? "").trim(),
            context,
          ),
        (m) => signInPage(locale, next, m),
        "signin.code.refused",
      );
    }
    if (path === "/signout") {
      if (method !== "POST") return redirect(`${b}/signin`);
      if (me) await sessions.signOut(me.session);
      if (provider) {
        const after = await afterSignOut(provider, req, {
          base: info.origin,
          https: info.https,
          signInPath: `${b}/signin`,
        });
        const headers = new Headers({ Location: after.location, "Cache-Control": "no-store" });
        for (const c of [sessionCookie(info, "", 0), ...after.cookies])
          headers.append("Set-Cookie", c);
        return new Response(null, { status: 303, headers });
      }
      return redirect(`${b}/signin`, { "Set-Cookie": sessionCookie(info, "", 0) });
    }

    if (!me) {
      return redirect(`${b}/signin?next=${encodeURIComponent(b + path + url.search)}`);
    }
    if (account && ACCOUNT_PAGES.includes(path)) return account(req, info, path, me, locale);
    if (path === "/signin/fresh") {
      const form = method === "POST" ? await readForm(req) : null;
      const next = localPath(form ? form.get("next") : url.searchParams.get("next"), home);
      const via = provider ? await provider.button(locale) : null;
      const ways = {
        password:
          (await flow.hasPassword(me.account.id)) &&
          (!provider || (await provider.passwordAllowed(me.account))),
        code: await flow.needsCode(me.account.id),
        via,
      };
      // The password is switched off (#348): one click confirms.
      if ((await offAccount())?.id === me.account.id) {
        if (form && (await flow.confirmWithoutPassword(me.session, context))) return redirect(next);
        return show(
          200,
          locale,
          "fresh.title",
          html`<h1>${t(locale, "fresh.title")}</h1>
            <p class="bas-muted">${t(locale, "fresh.off.lead")}</p>
            <form method="post" action="${b}/signin/fresh">
              <input type="hidden" name="next" value="${next}" />
              <div class="ba-button-row">${button(t(locale, "fresh.submit"), "primary")}</div>
            </form>`,
        );
      }
      if (!form) return show(200, locale, "fresh.title", freshForm(locale, next, ways));
      const again = (status: number, key: TextKey, vars?: Record<string, number>, headers = {}) =>
        show(
          status,
          locale,
          "fresh.title",
          freshForm(locale, next, ways, notice("bad", t(locale, key, vars))),
          headers,
        );
      // An account that may sign in only through the provider confirms there, never with a password.
      if (!ways.password) return again(403, "fresh.provider-only");
      try {
        const ok = await flow.confirmFresh(
          me.session,
          form.get("password") ?? "",
          form.get("code") ?? "",
          context,
        );
        return ok ? redirect(next) : again(401, "fresh.refused");
      } catch (error) {
        if (error instanceof Blocked)
          return error.minutes === null
            ? again(429, "signin.blocked-forever")
            : again(429, "signin.blocked", { minutes: Math.max(1, error.minutes) });
        if (error instanceof HashBusy) return again(503, "signin.busy", {}, { "Retry-After": "5" });
        throw error;
      }
    }
    if (path === "/oauth/consent") {
      if (method === "GET") {
        const request = url.searchParams.get("request") ?? "";
        // Back from the fresh sign-in: the answer given before it completes now (#285).
        if (oauth && url.searchParams.get("resume") === "1") {
          try {
            const back = await oauth.resume(me.actor, request);
            if (back) return redirect(back);
          } catch (error) {
            if (!(error instanceof NotFresh)) throw error;
          }
        }
        return consentPage(locale, me.actor, me.account, request);
      }
      const form = await readForm(req);
      const request = form.get("request") ?? "";
      let back: string | null = null;
      try {
        back = oauth
          ? await oauth.decide(me.actor, request, {
              allow: form.get("decision") === "allow",
              scopes: form.getAll("scope"),
            })
          : null;
      } catch (error) {
        if (error instanceof NotFresh)
          return freshSignIn(
            `${b}/oauth/consent?request=${encodeURIComponent(request)}&resume=1`,
            b,
          );
        // Pairing closed in the meantime (#299): the page explains it again.
        if (error instanceof Refused && error.code === "pairing-closed")
          return consentPage(locale, me.actor, me.account, request);
        throw error;
      }
      if (!back) {
        return show(
          410,
          locale,
          "consent.title",
          html`<h1>${t(locale, "consent.title")}</h1>
            ${notice("warn", t(locale, "consent.gone"))}`,
        );
      }
      return redirect(back);
    }
    if (path === "/account/notices") {
      if (method === "GET") {
        return noticePage(locale, me.account.id, localPath(url.searchParams.get("next"), home));
      }
      const form = await readForm(req);
      await links?.markSeen(me.account.id);
      return redirect(localPath(form.get("next"), home));
    }
    // /account/apps
    if (method === "GET") return appsPage(locale, me.actor);
    const form = await readForm(req);
    const id = form.get("id") ?? "";
    const app = (await oauth?.connections(me.actor))?.find((c) => c.id === id)?.app;
    if (oauth && app !== undefined) await oauth.disconnect(me.actor, id);
    return appsPage(
      locale,
      me.actor,
      app === undefined ? undefined : notice("good", t(locale, "apps.done", { app })),
    );
  };
}

/**
 * The `Set-Cookie` value for a new session (#44): for sign-ins that other routes finish, such as the passkey
 * routes. Same name and flags as the sign-in page's cookie.
 */
export function sessionCookieFor(info: RequestInfo, token: string): string {
  return sessionCookie(info, token, 30 * 24 * 3600);
}
