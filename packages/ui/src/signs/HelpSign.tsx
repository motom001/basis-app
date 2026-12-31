import type { ReactNode } from "react";

/**
 * Help (after Ablago's Hilfe, #623): a quiet "?" beside a title or a field that opens the fitting
 * place in the manual in a new tab, so nothing typed is lost. Where a "?" alone does not say that
 * more follows, `children` make it a link in words.
 */
export interface HelpSignTexts {
  readonly help: string;
  readonly newTab: string;
}

export const HELP_SIGN_TEXTS_EN: HelpSignTexts = {
  help: "Help: {about}",
  newTab: "opens in a new tab",
};

export const HELP_SIGN_TEXTS_DE: HelpSignTexts = {
  help: "Hilfe: {about}",
  newTab: "öffnet in neuem Tab",
};

export interface HelpSignProps {
  /** The place in the manual, best the one of the installed version. */
  readonly href: string;
  /** What the help is about, such as "Backup". */
  readonly about: string;
  /** Words instead of the "?", such as "More about backups". */
  readonly children?: ReactNode;
  readonly texts?: HelpSignTexts;
}

export function HelpSign({ href, about, children, texts = HELP_SIGN_TEXTS_EN }: HelpSignProps) {
  const help = texts.help.replace("{about}", about);
  return (
    <a
      className={children ? "ba-help-link" : "ba-help"}
      href={href}
      target="_blank"
      rel="noreferrer"
      title={`${help} (${texts.newTab})`}
    >
      {children ?? <span aria-hidden="true">?</span>}
      <span className="ba-sr">{children ? ` (${texts.newTab})` : `${help} (${texts.newTab})`}</span>
    </a>
  );
}
