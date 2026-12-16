import { type Accounts, type Actor, isAdmin } from "../accounts/accounts.js";
import { refusal } from "../account/routes.js";
import { NotFresh, Refused } from "../errors.js";
import type { RequestInfo } from "../http/node.js";
import type { OAuthServer } from "../oauth/server.js";
import type { IssuedLink, PasswordLinks } from "../signin/links.js";
import { MIN_LENGTH } from "../signin/password-policy.js";
import type { SecondFactor } from "../signin/second-factor.js";
import type { Sessions } from "../signin/sessions.js";
import { type PasswordSignIn, WeakPassword } from "../signin/signin.js";
import type { Account, Session } from "../store/types.js";
import { type AccountTextKey, accountText } from "./account-texts.js";
import type { Safe } from "./html.js";
import { button, html, layout, notice } from "./html.js";
import { page, readForm, redirect } from "./respond.js";
import { type Locale, type TextKey, text } from "./texts.js";

/**
 * The account pages (#28), served by `pageRoutes` when it gets `account`:
 *
 *   GET/POST /account                  profile, e-mail address, password, second factor, signed-in devices
 *   GET/POST /account/second-factor    set up (QR code, key, code, recovery codes to print), renew, remove
 *   GET/POST /admin/accounts           admins: every account; create, lock, unlock, password link, reset 2FA
 *
 * Forms only, no script. A step that needs a fresh sign-in (#42) leads to `/signin/fresh` and back; the person
 * then sends the form again.
 */
export interface AccountPageServices {
  accounts: Accounts;
  passwords: PasswordSignIn;
  secondFactor: SecondFactor;
}

export interface AccountPagesOptions extends AccountPageServices {
  site: string;
  sessions: Sessions;
  oauth?: OAuthServer | undefined;
  links?: PasswordLinks | undefined;
  /** Link `/_basis/brand.css`. */
  brand: boolean;
  /** Show the app's mark, `/_basis/logo.svg`. */
  logo?: boolean;
  /** The path the pages are served under (#160), e.g. `/auth`; default none. */
  base?: string;
  /** Offer "Sign in as" in the account list (#347); `pageRoutes` serves `/signin/as` then. */
  signInAs?: boolean;
}

export const ACCOUNT_PAGES = ["/account", "/account/second-factor", "/admin/accounts"];

type Me = { session: Session; account: Account; actor: Actor };

/** A short name for a browser from what it calls itself: "Firefox on Windows". */
export function deviceName(userAgent: string): string {
  const browser =
    [
      [/Edg\//u, "Edge"],
      [/OPR\//u, "Opera"],
      [/Firefox\//u, "Firefox"],
      [/Chrome\//u, "Chrome"],
      [/Safari\//u, "Safari"],
    ].find(([re]) => (re as RegExp).test(userAgent))?.[1] ?? "";
  const system =
    [
      [/iPhone|iPad/u, "iOS"],
      [/Android/u, "Android"],
      [/Windows/u, "Windows"],
      [/Mac OS X|Macintosh/u, "macOS"],
      [/CrOS/u, "ChromeOS"],
      [/Linux/u, "Linux"],
    ].find(([re]) => (re as RegExp).test(userAgent))?.[1] ?? "";
  if (browser && system) return `${browser} · ${system}`;
  return (browser || system || userAgent.slice(0, 60) || "?") as string;
}

/** An SVG as an image with alternative text (CSP allows `data:` images). */
function svgImage(svg: string, alt: string): Safe {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return html`<img class="bas-qr" src="${src}" alt="${alt}" width="200" height="200" />`;
}

export function accountPages(
  options: AccountPagesOptions,
): (req: Request, info: RequestInfo, path: string, me: Me, locale: Locale) => Promise<Response> {
  const { site, sessions, accounts, passwords, secondFactor, oauth, links } = options;

  const a = (locale: Locale, key: AccountTextKey, vars?: Record<string, string | number>) =>
    accountText(locale, key, vars);
  const t = (locale: Locale, key: TextKey, vars?: Record<string, string | number>) =>
    text(locale, key, vars);
  const show = (status: number, locale: Locale, title: string, body: Safe, wide = false) =>
    page(
      status,
      layout(locale, title, site, body, {
        wide,
        brand: options.brand,
        logo: options.logo ?? false,
        base: b,
      }),
    );
  const day = (locale: Locale, at: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(at);
  const moment = (locale: Locale, at: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(at);
  const b = options.base ?? "";
  const fresh = (path: string) =>
    redirect(`${b}/signin/fresh?next=${encodeURIComponent(b + path)}`);

  /** The fixed sentence for an error a page shows; null for errors that are not a person's to fix. */
  const problem = (locale: Locale, error: unknown): Safe | null => {
    if (error instanceof WeakPassword)
      return notice("bad", t(locale, `password.${error.problem}`, { min: MIN_LENGTH }));
    if (error instanceof Refused) return notice("bad", t(locale, refusal(error)[1]));
    return null;
  };

  // ---- /account ---------------------------------------------------------------------------------------

  const accountPage = async (
    locale: Locale,
    me: Me,
    message?: Safe,
    status = 200,
  ): Promise<Response> => {
    const account = await accounts.get(me.actor, me.account.id);
    const hasPassword = await passwords.hasPassword(account.id);
    const second = await secondFactor.status(account.id);
    const devices = (await sessions.list(me.actor, account.id)).sort((x, y) =>
      x.id === me.session.id ? -1 : y.id === me.session.id ? 1 : y.lastUsedAt - x.lastUsedAt,
    );
    const others = devices.filter((d) => d.id !== me.session.id).length;
    const language = (value: string, label: string) =>
      html`<option value="${value}" ${(account.locale ?? "") === value ? html`selected` : ""}>
        ${label}
      </option>`;
    return show(
      status,
      locale,
      a(locale, "account.title"),
      html`<h1>${a(locale, "account.title")}</h1>
        <p class="bas-muted">${a(locale, "account.lead", { site, email: account.email })}</p>
        ${message}
        <section aria-labelledby="profile" class="ba-card">
          <h2 id="profile">${a(locale, "account.profile")}</h2>
          <form method="post" action="${b}/account">
            <input type="hidden" name="action" value="profile" />
            <label class="bas-field"
              >${a(locale, "account.name")}<input
                name="name"
                value="${account.name}"
                autocomplete="name"
                required
                maxlength="200"
            /></label>
            <label class="bas-field"
              >${a(locale, "account.language")}<select name="locale">
                ${language("", a(locale, "account.language.auto"))} ${language("de", "Deutsch")}
                ${language("en", "English")}
              </select></label
            >
            ${button(a(locale, "account.save"), "primary")}
          </form>
        </section>
        <section aria-labelledby="email" class="ba-card">
          <h2 id="email">${a(locale, "account.email")}</h2>
          ${
            hasPassword
              ? html`<p class="bas-muted">${a(locale, "account.email.lead")}</p>
                  <form method="post" action="${b}/account">
                    <input type="hidden" name="action" value="email" />
                    <label class="bas-field"
                      >${a(locale, "account.email.new")}<input
                        name="email"
                        type="email"
                        value="${account.email}"
                        autocomplete="email"
                        required
                    /></label>
                    <label class="bas-field"
                      >${t(locale, "signin.password")}<input
                        name="password"
                        type="password"
                        autocomplete="current-password"
                        required
                    /></label>
                    ${button(a(locale, "account.email.change"))}
                  </form>`
              : html`<p>${account.email}</p>
                  <p class="bas-muted">${a(locale, "account.email.provider")}</p>`
          }
        </section>
        <section aria-labelledby="password" class="ba-card">
          <h2 id="password">${a(locale, "account.password")}</h2>
          ${
            hasPassword
              ? html`<form method="post" action="${b}/account">
                  <input type="hidden" name="action" value="password" />
                  <input
                    type="hidden"
                    name="username"
                    value="${account.email}"
                    autocomplete="username"
                  />
                  <label class="bas-field"
                    >${a(locale, "account.password.current")}<input
                      name="current"
                      type="password"
                      autocomplete="current-password"
                      required
                  /></label>
                  <label class="bas-field"
                    >${a(locale, "account.password.new")}<input
                      name="password"
                      type="password"
                      autocomplete="new-password"
                      minlength="${MIN_LENGTH}"
                      required
                  /></label>
                  <label class="bas-field"
                    >${a(locale, "account.password.repeat")}<input
                      name="repeat"
                      type="password"
                      autocomplete="new-password"
                      required
                  /></label>
                  ${button(a(locale, "account.password.change"))}
                </form>`
              : html`<p class="bas-muted">${a(locale, "account.password.none")}</p>`
          }
        </section>
        <section aria-labelledby="second" class="ba-card">
          <h2 id="second">${a(locale, "account.second")}</h2>
          <p>
            ${
              second.enabled && second.since !== null
                ? a(locale, "account.second.on", {
                    date: day(locale, second.since),
                    left: second.recoveryCodesLeft,
                  })
                : a(locale, "account.second.off")
            }
          </p>
          <p>
            <a class="ba-button" href="${b}/account/second-factor"
              ><span class="ba-button__label"
                >${a(locale, second.enabled ? "account.second.manage" : "account.second.setup")}</span
              ></a
            >
          </p>
        </section>
        <section aria-labelledby="devices" class="ba-card">
          <h2 id="devices">${a(locale, "account.devices")}</h2>
          <p class="bas-muted">${a(locale, "account.devices.lead")}</p>
          <ul class="ba-entries">
            ${devices.map(
              (d) =>
                html`<li class="bas-item">
                  <div class="ba-entry__head">
                    <strong class="ba-entry__title">${deviceName(d.userAgent)}</strong>
                    ${d.address ? html`<span class="bas-muted">${d.address}</span>` : ""}
                  </div>
                  <p class="bas-muted">
                    ${a(locale, "account.device.since", {
                      date: day(locale, d.createdAt),
                      last: moment(locale, d.lastUsedAt),
                    })}
                  </p>
                  ${
                    d.id === me.session.id
                      ? html`<ul class="bas-tags">
                          <li class="bas-tag">${a(locale, "account.device.this")}</li>
                        </ul>`
                      : html`<form method="post" action="${b}/account">
                          <input type="hidden" name="action" value="end-session" />
                          <input type="hidden" name="id" value="${d.id}" />
                          ${button(a(locale, "account.device.end"))}
                        </form>`
                  }
                </li>`,
            )}
          </ul>
          ${
            others > 0
              ? html`<form method="post" action="${b}/account">
                  <input type="hidden" name="action" value="end-others" />
                  ${button(a(locale, "account.devices.end-others"), "danger")}
                </form>`
              : ""
          }
        </section>
        ${
          oauth
            ? html`<section aria-labelledby="apps" class="ba-card">
                <h2 id="apps">${a(locale, "account.apps")}</h2>
                <p class="bas-muted">${a(locale, "account.apps.lead", { site })}</p>
                <p>
                  <a class="ba-button" href="${b}/account/apps"
                    ><span class="ba-button__label">${a(locale, "account.apps.open")}</span></a
                  >
                </p>
              </section>`
            : ""
        }
        <div class="ba-button-row">
          ${
            isAdmin(me.actor)
              ? html`<a class="ba-button" href="${b}/admin/accounts"
                  ><span class="ba-button__label">${a(locale, "account.admin")}</span></a
                >`
              : ""
          }
          <form method="post" action="${b}/signout">${button(t(locale, "signout.submit"))}</form>
        </div>`,
    );
  };

  const accountPost = async (locale: Locale, me: Me, form: URLSearchParams) => {
    const action = form.get("action");
    const done = (key: AccountTextKey, vars?: Record<string, string | number>) =>
      accountPage(locale, me, notice("good", a(locale, key, vars)));
    try {
      if (action === "profile") {
        const value = form.get("locale") ?? "";
        const account = await accounts.update(me.actor, me.account.id, {
          name: form.get("name") ?? "",
          locale: value === "de" || value === "en" ? value : null,
        });
        // The page answers in the language just chosen.
        const now = value === "de" || value === "en" ? value : locale;
        return accountPage(now, { ...me, account }, notice("good", a(now, "account.saved")));
      }
      if (action === "email") {
        const account = await passwords.changeOwnEmail(
          me.actor,
          form.get("email") ?? "",
          form.get("password") ?? "",
        );
        return accountPage(
          locale,
          { ...me, account },
          notice("good", a(locale, "account.email.done", { email: account.email })),
        );
      }
      if (action === "password") {
        const password = form.get("password") ?? "";
        if (password !== (form.get("repeat") ?? ""))
          return accountPage(
            locale,
            me,
            notice("bad", a(locale, "account.password.mismatch")),
            400,
          );
        await passwords.setPassword(me.actor, me.account.id, password, form.get("current") ?? "");
        await sessions.endAll(me.actor, me.account.id, me.session.id);
        return done("account.password.done");
      }
      if (action === "end-session") {
        const id = form.get("id") ?? "";
        const mine = (await sessions.list(me.actor, me.account.id)).some((s) => s.id === id);
        if (mine && id !== me.session.id) await sessions.end(me.actor, id);
        return done("account.device.ended");
      }
      if (action === "end-others") {
        const count = await sessions.endAll(me.actor, me.account.id, me.session.id);
        return done("account.devices.ended", { count });
      }
      return accountPage(locale, me);
    } catch (error) {
      if (error instanceof NotFresh) return fresh("/account");
      const message = problem(locale, error);
      if (message) return accountPage(locale, me, message, 400);
      throw error;
    }
  };

  // ---- /account/second-factor -------------------------------------------------------------------------

  const back = (locale: Locale) =>
    html`<p class="bas-noprint">
      <a href="${b}/account">${a(locale, "second.back")}</a>
    </p>`;

  const secondPage = async (locale: Locale, me: Me, message?: Safe, status = 200) => {
    const state = await secondFactor.status(me.account.id);
    const title = a(locale, "second.title");
    return show(
      status,
      locale,
      title,
      html`<h1>${title}</h1>
        ${message}
        ${
          state.enabled && state.since !== null
            ? html`<p>
                  ${a(locale, "second.on", {
                    date: day(locale, state.since),
                    left: state.recoveryCodesLeft,
                  })}
                </p>
                <form method="post" action="${b}/account/second-factor">
                  <input type="hidden" name="action" value="renew" />
                  <p class="bas-muted">${a(locale, "second.renew.lead")}</p>
                  ${button(a(locale, "second.renew"))}
                </form>
                <form method="post" action="${b}/account/second-factor">
                  <input type="hidden" name="action" value="remove" />
                  ${button(a(locale, "second.remove"), "danger")}
                </form>`
            : html`<p>${a(locale, "second.off")}</p>
                <form method="post" action="${b}/account/second-factor">
                  <input type="hidden" name="action" value="begin" />
                  ${button(a(locale, "second.begin"), "primary")}
                </form>`
        }
        ${back(locale)}`,
    );
  };

  const codeForm = (locale: Locale) =>
    html`<form method="post" action="${b}/account/second-factor">
      <input type="hidden" name="action" value="confirm" />
      <label class="bas-field"
        >${a(locale, "second.code")}<input
          name="code"
          autocomplete="one-time-code"
          inputmode="numeric"
          pattern="[0-9 ]*"
          required
          autofocus
      /></label>
      ${button(a(locale, "second.confirm"), "primary")}
    </form>`;

  const codesPage = (locale: Locale, codes: string[]) => {
    const title = a(locale, "second.codes.title");
    return show(
      200,
      locale,
      title,
      html`<h1>${title}</h1>
        <p>${a(locale, "second.codes.lead")}</p>
        <ol class="bas-codes ba-card">
          ${codes.map((c) => html`<li>${c}</li>`)}
        </ol>
        <p class="bas-muted bas-noprint">${a(locale, "second.codes.print")}</p>
        <p class="bas-noprint">
          <a class="ba-button ba-button--primary" href="${b}/account"
            ><span class="ba-button__label">${a(locale, "second.codes.done")}</span></a
          >
        </p>`,
    );
  };

  const secondPost = async (locale: Locale, me: Me, form: URLSearchParams) => {
    const action = form.get("action");
    const title = a(locale, "second.title");
    try {
      if (action === "begin") {
        const start = await secondFactor.begin(me.actor);
        return show(
          200,
          locale,
          title,
          html`<h1>${title}</h1>
            <p>${a(locale, "second.scan")}</p>
            ${svgImage(start.qrSvg, a(locale, "second.qr"))}
            <p>
              ${a(locale, "second.key")}:
              <code class="bas-key">${start.secret}</code>
            </p>
            ${codeForm(locale)} ${back(locale)}`,
        );
      }
      if (action === "confirm") {
        return codesPage(
          locale,
          await secondFactor.confirm(me.actor, (form.get("code") ?? "").replace(/\s/gu, "")),
        );
      }
      if (action === "renew")
        return codesPage(locale, await secondFactor.renewRecoveryCodes(me.actor));
      if (action === "remove") {
        await secondFactor.remove(me.actor, me.account.id);
        return secondPage(locale, me, notice("good", a(locale, "second.removed")));
      }
      return secondPage(locale, me);
    } catch (error) {
      if (error instanceof NotFresh) return fresh("/account/second-factor");
      if (action === "confirm" && error instanceof Refused && error.message === "code") {
        // The key stays the one already in the app: ask for the code again, or start over.
        return show(
          400,
          locale,
          title,
          html`<h1>${title}</h1>
            ${notice("bad", t(locale, "api.code"))} ${codeForm(locale)}
            <form method="post" action="${b}/account/second-factor">
              <input type="hidden" name="action" value="begin" />
              ${button(a(locale, "second.again"))}
            </form>`,
        );
      }
      const message = problem(locale, error);
      if (message) return secondPage(locale, me, message, 400);
      throw error;
    }
  };

  // ---- /admin/accounts --------------------------------------------------------------------------------

  const linkNotice = (locale: Locale, name: string, issued: IssuedLink): Safe => {
    const until = moment(locale, issued.expiresAt);
    if (issued.sent) return notice("good", a(locale, "admin.link.sent", { name, date: until }));
    return html`<div class="ba-card" role="status">
      <h2>
        ${a(locale, issued.purpose === "invite" ? "admin.purpose.invite" : "admin.purpose.reset")}
      </h2>
      ${issued.mailError ? notice("warn", a(locale, "admin.link.mail-failed")) : ""}
      <p>${a(locale, "admin.link.show", { name, date: until })}</p>
      <label class="bas-field"
        >${a(locale, "admin.link.label")}<input class="bas-copy" value="${issued.link}" readonly
      /></label>
      ${issued.qrSvg ? svgImage(issued.qrSvg, a(locale, "admin.link.qr-alt")) : ""}
    </div>`;
  };

  const adminPage = async (locale: Locale, me: Me, message?: Safe, status = 200) => {
    const title = a(locale, "admin.title");
    const list = (await accounts.list(me.actor)).sort((x, y) => x.name.localeCompare(y.name));
    const rows = await Promise.all(
      list.map(async (account) => ({
        account,
        hasPassword: await passwords.hasPassword(account.id),
        second: await secondFactor.enabled(account.id),
        open: links ? await links.open(account.id) : null,
      })),
    );
    const act = (id: string, action: string, label: string, kind?: "danger", qr = false) =>
      html`<form method="post" action="${b}/admin/accounts">
        <input type="hidden" name="action" value="${action}" />
        <input type="hidden" name="id" value="${id}" />
        ${qr ? html`<input type="hidden" name="qr" value="1" />` : ""} ${button(label, kind)}
      </form>`;
    return show(
      status,
      locale,
      title,
      html`<h1>${title}</h1>
        <p class="bas-muted">${a(locale, "admin.lead", { site })}</p>
        ${message}
        <ul class="ba-entries">
          ${rows.map(({ account, hasPassword, second, open }) => {
            const self = account.id === me.account.id;
            const tags = [
              account.role === "admin" ? a(locale, "admin.role.admin") : null,
              self ? a(locale, "admin.you") : null,
              second ? a(locale, "admin.second") : null,
            ].filter((x): x is string => x !== null);
            const warnings = [
              account.locked ? a(locale, "admin.locked") : null,
              hasPassword ? null : a(locale, "admin.no-password"),
              open?.expiresAt
                ? a(locale, "admin.link-open", { date: moment(locale, open.expiresAt) })
                : null,
            ].filter((x): x is string => x !== null);
            return html`<li class="ba-card bas-item">
              <div class="ba-entry__head">
                <strong class="ba-entry__title">${account.name}</strong>
                <span class="bas-muted">${account.email}</span>
              </div>
              <ul class="bas-tags">
                ${tags.map((x) => html`<li class="bas-tag">${x}</li>`)}
                ${warnings.map((x) => html`<li class="bas-tag bas-tag--warn">${x}</li>`)}
              </ul>
              <p class="bas-muted">
                ${
                  account.lastSignInAt === null
                    ? a(locale, "admin.never")
                    : a(locale, "admin.last", { date: day(locale, account.lastSignInAt) })
                }
              </p>
              ${
                self
                  ? ""
                  : html`<div class="bas-actions">
                      ${
                        account.locked
                          ? act(account.id, "unlock", a(locale, "admin.unlock"))
                          : act(account.id, "lock", a(locale, "admin.lock"), "danger")
                      }
                      ${
                        links
                          ? html`${act(account.id, "link", a(locale, "admin.link"))}
                            ${act(account.id, "link", a(locale, "admin.link.qr"), undefined, true)}`
                          : ""
                      }
                      ${second ? act(account.id, "reset", a(locale, "admin.reset")) : ""}
                      ${
                        options.signInAs && account.role !== "admin" && !account.locked
                          ? html`<form method="post" action="${b}/signin/as">
                              <input type="hidden" name="account" value="${account.id}" />
                              <input type="hidden" name="next" value="${b}/admin/accounts" />
                              ${button(a(locale, "admin.sign-in-as", { name: account.name }))}
                            </form>`
                          : ""
                      }
                    </div>`
              }
            </li>`;
          })}
        </ul>
        <section aria-labelledby="create" class="ba-card">
          <h2 id="create">${a(locale, "admin.create")}</h2>
          <form method="post" action="${b}/admin/accounts">
            <input type="hidden" name="action" value="create" />
            <label class="bas-field"
              >${a(locale, "admin.name")}<input
                name="name"
                autocomplete="off"
                required
                maxlength="200"
            /></label>
            <label class="bas-field"
              >${a(locale, "admin.email")}<input
                name="email"
                type="email"
                autocomplete="off"
                required
            /></label>
            <label class="bas-field"
              >${a(locale, "admin.role")}<select name="role">
                <option value="person">${a(locale, "admin.role.person")}</option>
                <option value="admin">${a(locale, "admin.role.admin")}</option>
              </select></label
            >
            ${button(a(locale, "admin.create.submit"), "primary")}
          </form>
        </section>
        ${back(locale)}`,
      true,
    );
  };

  const adminPost = async (locale: Locale, me: Me, form: URLSearchParams) => {
    const action = form.get("action");
    const id = form.get("id") ?? "";
    try {
      if (action === "create") {
        const account = await accounts.create(me.actor, {
          name: form.get("name") ?? "",
          email: form.get("email") ?? "",
          role: form.get("role") === "admin" ? "admin" : "person",
        });
        const issued = links ? await links.issue(me.actor, account.id) : null;
        return adminPage(
          locale,
          me,
          html`${notice("good", a(locale, "admin.created", { name: account.name }))}
          ${issued ? linkNotice(locale, account.name, issued) : ""}`,
        );
      }
      const account = await accounts.get(me.actor, id);
      const name = account.name;
      if (action === "lock") {
        await accounts.lock(me.actor, id);
        return adminPage(locale, me, notice("good", a(locale, "admin.locked.done", { name })));
      }
      if (action === "unlock") {
        await accounts.unlock(me.actor, id);
        return adminPage(locale, me, notice("good", a(locale, "admin.unlocked.done", { name })));
      }
      if (action === "link" && links) {
        const qr = form.get("qr") === "1";
        const issued = await links.issue(me.actor, id, qr ? { qr: true } : {});
        return adminPage(locale, me, linkNotice(locale, name, issued));
      }
      if (action === "reset") {
        await secondFactor.remove(me.actor, id);
        return adminPage(locale, me, notice("good", a(locale, "admin.reset.done", { name })));
      }
      return adminPage(locale, me);
    } catch (error) {
      if (error instanceof NotFresh) return fresh("/admin/accounts");
      const message = problem(locale, error);
      if (message) return adminPage(locale, me, message, 400);
      throw error;
    }
  };

  return async (req, _info, path, me, locale) => {
    const post = req.method === "POST";
    const form = post ? await readForm(req) : null;
    if (path === "/account") return form ? accountPost(locale, me, form) : accountPage(locale, me);
    if (path === "/account/second-factor")
      return form ? secondPost(locale, me, form) : secondPage(locale, me);
    // /admin/accounts
    if (!isAdmin(me.actor)) {
      const title = a(locale, "admin.title");
      return show(
        403,
        locale,
        title,
        html`<h1>${title}</h1>
          ${notice("bad", a(locale, "admin.only"))} ${back(locale)}`,
      );
    }
    return form ? adminPost(locale, me, form) : adminPage(locale, me);
  };
}
