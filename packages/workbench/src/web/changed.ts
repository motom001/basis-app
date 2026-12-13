/**
 * "Something the navigation counts has changed" (#172), e.g. the error reporter sent a new error.
 * The frame and the overview load their counts and notices again; without it they keep the
 * numbers from when the page opened.
 */
export const COUNTS_CHANGED = "basis-app:counts-changed";

/** Tells the Workbench in this tab to load counts and notices again. Never throws. */
export function countsChanged(target: Pick<EventTarget, "dispatchEvent"> | undefined = globalThis) {
  try {
    target?.dispatchEvent(new Event(COUNTS_CHANGED));
  } catch {
    // only a hint
  }
}
