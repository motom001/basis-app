import { Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";

/**
 * Above the app, for somebody who was already signed in when a second factor or a passkey became required: what
 * is asked of them and the way to set it up. From the next sign-in on the server leads there by itself
 * (`/signin/required`). `needs` is `setUp` of `GET /api/account`; null shows nothing.
 */
export interface SetUpNoticeProps {
  readonly texts: Texts;
  readonly needs: "passkey" | "second-factor" | null | undefined;
  /** Where it is set up; `next` is added. Default `/signin/required`. */
  readonly href?: string;
}

export function SetUpNotice({ texts, needs, href = "/signin/required" }: SetUpNoticeProps) {
  if (!needs) return null;
  const here = typeof location === "undefined" ? "/" : `${location.pathname}${location.search}`;
  return (
    <Notice tone="warn">
      {texts.t(`workbench.set-up.${needs}`)}{" "}
      <a href={`${href}?next=${encodeURIComponent(here)}`}>{texts.t("workbench.set-up.now")}</a>
    </Notice>
  );
}
