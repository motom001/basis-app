import type { Actor } from "../accounts/accounts.js";
import { refusal } from "../account/routes.js";
import { NotFresh, Refused } from "../errors.js";
import type { SecondFactor } from "../signin/second-factor.js";
import type { Account } from "../store/types.js";
import { type AccountTextKey, accountText } from "./account-texts.js";
import { type Safe, button, html, notice } from "./html.js";
import { redirect } from "./respond.js";
import { type Locale, type TextKey, text } from "./texts.js";

/**
 * Setting up one's own second factor without script: QR code, key, code, recovery codes to print. Shown under
 * `/account/second-factor` and, when a requirement asks for it at sign-in, under `/signin/second-factor`.
 */
interface At {
  /** Where the forms go. */
  path: string;
  /** Where to confirm it is you, leading back here. */
  fresh: string;
  /** Where to go on after the recovery codes, and what the button says. */
  done: string;
  doneLabel?: string;
  /** The way out below the page. */
  back: Safe;
}

type Me = { account: Account; actor: Actor };

/** An SVG as an image with alternative text (CSP allows `data:` images). */
export function svgImage(svg: string, alt: string): Safe {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return html`<img class="bas-qr" src="${src}" alt="${alt}" width="200" height="200" />`;
}

export function secondFactorPages({
  secondFactor,
  show,
}: {
  secondFactor: SecondFactor;
  show: (status: number, locale: Locale, title: string, body: Safe) => Response;
}) {
  const a = (locale: Locale, key: AccountTextKey, vars?: Record<string, string | number>) =>
    accountText(locale, key, vars);
  const t = (locale: Locale, key: TextKey) => text(locale, key);
  const day = (locale: Locale, at: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(at);

  const secondPage = async (locale: Locale, me: Me, at: At, message?: Safe, status = 200) => {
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
                <form method="post" action="${at.path}">
                  <input type="hidden" name="action" value="renew" />
                  <p class="bas-muted">${a(locale, "second.renew.lead")}</p>
                  ${button(a(locale, "second.renew"))}
                </form>
                <form method="post" action="${at.path}">
                  <input type="hidden" name="action" value="remove" />
                  ${button(a(locale, "second.remove"), "danger")}
                </form>`
            : html`<p>${a(locale, "second.off")}</p>
                <form method="post" action="${at.path}">
                  <input type="hidden" name="action" value="begin" />
                  ${button(a(locale, "second.begin"), "primary")}
                </form>`
        }
        ${at.back}`,
    );
  };

  const codeForm = (locale: Locale, at: At) =>
    html`<form method="post" action="${at.path}">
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

  const codesPage = (locale: Locale, codes: string[], at: At) => {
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
          <a class="ba-button ba-button--primary" href="${at.done}"
            ><span class="ba-button__label"
              >${at.doneLabel ?? a(locale, "second.codes.done")}</span
            ></a
          >
        </p>`,
    );
  };

  const secondPost = async (locale: Locale, me: Me, form: URLSearchParams, at: At) => {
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
            ${codeForm(locale, at)} ${at.back}`,
        );
      }
      if (action === "confirm") {
        return codesPage(
          locale,
          await secondFactor.confirm(me.actor, (form.get("code") ?? "").replace(/\s/gu, "")),
          at,
        );
      }
      if (action === "renew")
        return codesPage(locale, await secondFactor.renewRecoveryCodes(me.actor), at);
      if (action === "remove") {
        await secondFactor.remove(me.actor, me.account.id);
        return secondPage(locale, me, at, notice("good", a(locale, "second.removed")));
      }
      return secondPage(locale, me, at);
    } catch (error) {
      if (error instanceof NotFresh) return redirect(at.fresh);
      if (action === "confirm" && error instanceof Refused && error.message === "code") {
        // The key stays the one already in the app: ask for the code again, or start over.
        return show(
          400,
          locale,
          title,
          html`<h1>${title}</h1>
            ${notice("bad", t(locale, "api.code"))} ${codeForm(locale, at)}
            <form method="post" action="${at.path}">
              <input type="hidden" name="action" value="begin" />
              ${button(a(locale, "second.again"))}
            </form>`,
        );
      }
      if (error instanceof Refused)
        return secondPage(locale, me, at, notice("bad", t(locale, refusal(error)[1])), 400);
      throw error;
    }
  };

  return (locale: Locale, me: Me, form: URLSearchParams | null, at: At): Promise<Response> =>
    form ? secondPost(locale, me, form, at) : secondPage(locale, me, at);
}
