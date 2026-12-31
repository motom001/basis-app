import { useId, useRef, useState, type ReactNode } from "react";

/**
 * Switch (after Ablago's Schalter, #619): something is on or off and changes at once, such as a service or
 * an automation. The state also stands there as a word, so it does not hang on the colour alone.
 *
 * `onChange` may return a promise: until it is done the switch takes no second click, and an error stands
 * below it. Something people choose and save later is a check mark (`CheckField`), not a switch.
 */
export interface SwitchTexts {
  readonly on: string;
  readonly off: string;
  /** For an error without a text of its own. */
  readonly error: string;
}

export const SWITCH_TEXTS_EN: SwitchTexts = {
  on: "On",
  off: "Off",
  error: "That did not work. Please try again.",
};
export const SWITCH_TEXTS_DE: SwitchTexts = {
  on: "An",
  off: "Aus",
  error: "Das hat nicht geklappt. Bitte noch einmal versuchen.",
};

export interface SwitchProps {
  readonly checked: boolean;
  /** The new state; an error of the promise it may return stands below the switch. */
  readonly onChange: (checked: boolean) => unknown;
  /** What is on or off, without a verb: "Network drive". */
  readonly label: string;
  /** The label is for screen readers only: it already stands beside the switch. */
  readonly hideLabel?: boolean | undefined;
  /** What on or off means. */
  readonly hint?: ReactNode | undefined;
  readonly disabled?: boolean | undefined;
  readonly texts?: SwitchTexts | undefined;
  readonly id?: string | undefined;
  readonly className?: string | undefined;
}

const names = (...all: (string | false | undefined | null)[]) => all.filter(Boolean).join(" ");

export function Switch({
  checked,
  onChange,
  label,
  hideLabel,
  hint,
  disabled,
  texts = SWITCH_TEXTS_EN,
  id,
  className,
}: SwitchProps) {
  const base = useId();
  const taken = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function press() {
    if (taken.current) return;
    taken.current = true;
    setError("");
    try {
      const running = onChange(!checked);
      if (running instanceof Promise) {
        setBusy(true);
        await running;
      }
    } catch (reason) {
      setError((reason instanceof Error && reason.message) || texts.error);
    } finally {
      taken.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={names("ba-switch", className)}>
      <button
        id={id}
        type="button"
        role="switch"
        className="ba-switch__button"
        aria-checked={checked}
        aria-busy={busy || undefined}
        aria-describedby={names(hint ? `${base}h` : null, error && `${base}e`) || undefined}
        disabled={disabled}
        onClick={() => void press()}
      >
        <span className="ba-switch__track" aria-hidden="true" />
        <span className={hideLabel ? "ba-sr" : "ba-switch__label"}>{label}</span>
        <span className="ba-switch__state" aria-hidden="true">
          {checked ? texts.on : texts.off}
        </span>
      </button>
      {hint && (
        <div id={`${base}h`} className="ba-switch__hint">
          {hint}
        </div>
      )}
      <div id={`${base}e`} className="ba-switch__error" aria-live="polite">
        {error}
      </div>
    </div>
  );
}
