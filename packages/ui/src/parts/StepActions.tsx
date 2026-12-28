import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * StepActions (#549): the buttons of a step or a window, always in the same place. One bar at the bottom that stays while
 * the content scrolls; "Back" and "Cancel" stand to the left of the button for going on, which is always at the far right.
 * So hand over the buttons in this order: back or cancel, further ways, the main action last.
 *
 * Inside a `Dialog` or a `SetupFrame` the bar fills their foot, wherever in the content it is written; elsewhere it sticks
 * to the bottom of what scrolls. A submit button in the foot stands outside its form: give it `form={id}`.
 */
export interface StepActionsProps {
  /** A line of its own above the buttons: what is missing, how far it is. */
  readonly hint?: ReactNode | undefined;
  /** The buttons, the main action last. */
  readonly children: ReactNode;
}

/** The foot of the window around it: `undefined` without one, `null` until it is there. */
export const StepFoot = createContext<HTMLElement | null | undefined>(undefined);

export function StepActions({ hint, children }: StepActionsProps) {
  const foot = useContext(StepFoot);
  const bar = (
    <>
      {hint && <div className="ba-step-actions__hint">{hint}</div>}
      <div className="ba-step-actions__buttons">{children}</div>
    </>
  );
  if (foot === undefined) return <div className="ba-step-actions">{bar}</div>;
  return foot && createPortal(bar, foot);
}

/** The next element around it that scrolls by itself, or null for the page. */
function scroller(from: Element): Element | null {
  for (let e = from.parentElement; e && e !== document.body; e = e.parentElement)
    if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return null;
}

/**
 * Every step starts at the top: when `step` changes, what scrolls goes back to its beginning and the focus goes to the
 * element with the returned ref (give it `tabIndex={-1}`), so that keyboard and screen reader begin there. Nothing
 * happens for the first step; the window it opens in has put the focus already.
 */
export function useStepStart<E extends HTMLElement>(step: string | number) {
  const ref = useRef<E>(null);
  const shown = useRef(step);
  useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    const start = ref.current;
    if (!start) return;
    const around = scroller(start);
    if (around) around.scrollTop = 0;
    else start.scrollIntoView?.({ block: "start" });
    start.focus({ preventScroll: true });
  }, [step]);
  return ref;
}
