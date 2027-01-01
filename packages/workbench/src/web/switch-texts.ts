import { SWITCH_TEXTS_DE, SWITCH_TEXTS_EN, type SwitchTexts } from "@basis-app/ui";

/** The words of a switch in the language of the Workbench. */
export const switchTexts = (language: string): SwitchTexts =>
  language.startsWith("de") ? SWITCH_TEXTS_DE : SWITCH_TEXTS_EN;
