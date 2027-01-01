import { DIALOG_TEXTS_DE, DIALOG_TEXTS_EN, Dialog, Facts } from "@basis-app/ui";
import { safeLink } from "../help.js";
import type { Texts } from "../texts/texts.js";

/** What the app says about itself, for `AboutDialog` and the group "About" of `MyAccount`. */
export interface AboutApp {
  readonly name: string;
  readonly version: string;
  /** One or two sentences: what the app is and for whom. */
  readonly text?: string;
  /** Short name of the licence, e.g. "Apache-2.0". */
  readonly licence?: string;
  /** Address of the source code. */
  readonly source?: string;
  /** Address of the manual for the people who use the app. */
  readonly manual?: string;
  /** Address of what is new in the releases. */
  readonly releases?: string;
  /** Address of the notices about the work of others in the app, e.g. those of `@basis-app/licenses`. */
  readonly notices?: string;
  /** Where "Support the project" leads, the same address as `support` of `WorkArea`; without it no link. */
  readonly support?: string | undefined;
  /** Further links of the app. */
  readonly links?: readonly { readonly label: string; readonly href: string }[];
}

export function AboutPart({ texts, app }: { readonly texts: Texts; readonly app: AboutApp }) {
  const t = texts.t;
  const link = (href: string, label: string) => (
    <a href={href} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
  const support = safeLink(app.support);
  const links = [
    ...(app.manual ? [{ label: t("workbench.account.manual"), href: app.manual }] : []),
    ...(app.releases ? [{ label: t("workbench.account.releases"), href: app.releases }] : []),
    ...(app.notices ? [{ label: t("workbench.account.notices"), href: app.notices }] : []),
    ...(app.links ?? []),
  ];
  return (
    <div className="ba-about">
      {app.text && <p>{app.text}</p>}
      <Facts
        rows={[
          { label: t("workbench.account.app"), value: app.name },
          { label: t("workbench.account.version"), value: app.version },
          ...(app.licence ? [{ label: t("workbench.account.licence"), value: app.licence }] : []),
          ...(app.source
            ? [
                {
                  label: t("workbench.account.source"),
                  value: link(app.source, app.source.replace(/^https?:\/\//u, "")),
                },
              ]
            : []),
        ]}
      />
      {(links.length > 0 || support) && (
        <ul className="ba-about__links">
          {links.map((l) => (
            <li key={l.href}>{link(l.href, l.label)}</li>
          ))}
          {support && (
            <li>
              {link(support, t("workbench.foot.support"))} – {t("workbench.foot.voluntary")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * "About ‹app›" as a window over the page, opened from the menu under the person's name (`about` of the
 * app bar's `account`). Needs `@basis-app/ui/dialog.css` and `@basis-app/workbench/account.css`.
 */
export function AboutDialog({
  texts,
  app,
  logo,
  onClose,
}: {
  readonly texts: Texts;
  readonly app: AboutApp;
  /** Address of the app's logo, e.g. `look.brand.logo`. */
  readonly logo?: string | null | undefined;
  readonly onClose: () => void;
}) {
  return (
    <Dialog
      title={
        <span className="ba-about__title">
          {logo && <img src={logo} alt="" />}
          {texts.t("workbench.account.about-app", { app: app.name })}
        </span>
      }
      onClose={onClose}
      texts={texts.language.startsWith("de") ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
    >
      <AboutPart texts={texts} app={app} />
    </Dialog>
  );
}
