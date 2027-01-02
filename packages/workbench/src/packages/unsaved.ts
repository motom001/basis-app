import { SAVE_BAR_TEXTS_DE, SAVE_BAR_TEXTS_EN, ask, useLeaveGuard } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";

/**
 * Settings of a package or a connection that are not saved yet: a link, the back button and closing the page ask first,
 * as the save bar does. It stands where the draft is kept, so that switching between the tabs of a package does not ask.
 */
export function useUnsavedSettings(changed: boolean, texts: Texts): void {
  const words = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  useLeaveGuard(changed, {
    ask: () =>
      ask({
        title: words.askDiscardChanges,
        text: words.askLeaveText ?? words.askChangesText,
        yes: words.askYes,
        no: words.askNo,
      }),
  });
}
