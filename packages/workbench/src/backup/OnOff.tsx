import type { ReactNode } from "react";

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
  ...onOff
}: BackupOnOff & { readonly view: BackupOnOffView | undefined }) {
  if (view) return view(onOff);
  return (
    <label className="ba-backup__check">
      <input
        type="checkbox"
        role="switch"
        checked={onOff.on}
        disabled={onOff.disabled}
        onChange={(e) => {
          onOff.onChange(e.currentTarget.checked);
        }}
      />
      {onOff.label}
    </label>
  );
}
