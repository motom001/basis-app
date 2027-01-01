import type { ReactNode } from "react";
import { Switch } from "@basis-app/ui";
import { switchTexts } from "../web/switch-texts.js";

/** What an app's own switch gets on the backup page (#530). */
export interface BackupOnOff {
  readonly label: string;
  readonly on: boolean;
  readonly disabled: boolean;
  readonly onChange: (on: boolean) => void;
}

/** Draws the app's own switch in place of the built-in one. */
export type BackupOnOffView = (onOff: BackupOnOff) => ReactNode;

/** Turns a schedule on or off. */
export function OnOff({
  view,
  language,
  ...onOff
}: BackupOnOff & { readonly view: BackupOnOffView | undefined; readonly language: string }) {
  if (view) return view(onOff);
  return (
    <Switch
      label={onOff.label}
      checked={onOff.on}
      disabled={onOff.disabled}
      onChange={onOff.onChange}
      texts={switchTexts(language)}
    />
  );
}
