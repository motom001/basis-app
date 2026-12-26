import type { ReactNode } from "react";
import {
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  useDraft,
  type Ask as DraftAsk,
  type Draft,
} from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";

/** What an app's own save bar gets on the backup page (#530). */
export interface BackupSaveBar {
  /** `plan`: schedule and retention, `test`: schedule of the test restore. */
  readonly id: "plan" | "test";
  readonly draft: Draft;
  readonly busy: boolean;
  readonly message?: { readonly tone: "good" | "bad"; readonly text: string };
}

/** The app's own save bar in place of the button "Save"; it also guards unsaved changes itself. */
export interface BackupSaving {
  readonly bar: (bar: BackupSaveBar) => ReactNode;
  /** The app's own question when Esc would discard changes; default the browser's. */
  readonly ask?: DraftAsk;
}

/** The draft of a schedule: Esc discards it, leaving the page with unsaved changes asks first. */
export function useSchedule<T>(
  saved: T,
  current: T,
  reset: () => void,
  texts: Texts,
  saving: BackupSaving | undefined,
): Draft {
  return useDraft(saved, current, {
    reset,
    leaveGuard: !saving,
    ...(saving?.ask ? { ask: saving.ask } : {}),
    texts: texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN,
  });
}
