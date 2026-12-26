import { useState } from "react";
import { Icon } from "./Icon.js";

/**
 * StepBar (after Ablago's Schrittleiste, #1515, #524): number, name and tick of each step above a flow such as the setup
 * or making a package. A step that is done can be clicked; one that cannot be opened says why on a click. Steps a flow
 * does not have are left out of `steps`, so nobody counts them. Names are short, one word each; "done" is no step.
 */
export interface StepBarStep {
  readonly id: string;
  readonly label: string;
  /** With a tick. Without it: every step before the current one. */
  readonly done?: boolean | undefined;
  /** Opens the step; without it nothing happens on a click, unless `locked` says why. */
  readonly onOpen?: (() => void) | undefined;
  /** Why it cannot be opened now. */
  readonly locked?: string | undefined;
}

export interface StepBarTexts {
  readonly stepBar: (nr: number, of: number, name: string) => string;
  readonly goTo: (name: string) => string;
  readonly why: (name: string) => string;
}

export function StepBar({
  steps,
  current,
  texts,
}: {
  readonly steps: readonly StepBarStep[];
  readonly current: string;
  readonly texts: StepBarTexts;
}) {
  // The reason belongs to the step on screen; in the next one it is gone.
  const [reason, setReason] = useState<{ at: string; text: string } | null>(null);
  const at = steps.findIndex((s) => s.id === current);
  return (
    <div className="ba-steps">
      <ol
        className="ba-steps__list"
        aria-label={texts.stepBar(at + 1, steps.length, steps[at]?.label ?? "")}
      >
        {steps.map((s, i) => {
          const now = i === at;
          const done = !now && (s.done ?? i < at);
          const open = now ? undefined : s.onOpen;
          const locked = now || open ? undefined : s.locked;
          const look = (
            <>
              <span className="ba-steps__nr" aria-hidden="true">
                {done ? <Icon name="check" /> : i + 1}
              </span>
              <span className="ba-steps__name">{s.label}</span>
            </>
          );
          const kind = now ? "current" : done ? "done" : "later";
          return (
            <li
              key={s.id}
              className={`ba-steps__step ba-steps__step--${kind}`}
              aria-current={now ? "step" : undefined}
            >
              {open || locked ? (
                <button
                  type="button"
                  title={open ? texts.goTo(s.label) : texts.why(s.label)}
                  onClick={() => {
                    setReason(locked ? { at: current, text: locked } : null);
                    open?.();
                  }}
                >
                  {look}
                </button>
              ) : (
                look
              )}
            </li>
          );
        })}
      </ol>
      <p className="ba-steps__reason" role="status">
        {reason?.at === current ? reason.text : ""}
      </p>
    </div>
  );
}
