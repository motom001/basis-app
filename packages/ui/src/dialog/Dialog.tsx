import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { StepFoot } from "../parts/StepActions.js";

/**
 * Dialog (#413): one calm window over the page for a flow that needs attention, such as updating
 * all packages, installing one, confirming a rebuild or loading demo data.
 *
 * - A modal `<dialog>`: the page below is blurred and dimmed and cannot be used meanwhile.
 * - Title at the top, a close button (X) top right; Esc closes. Tab stays inside, and the focus
 *   goes back to where it was when the dialog closes.
 * - The body scrolls, the footer with the actions stays at the bottom: a hint takes its own row
 *   above the buttons, the buttons sit together on the right, the main action last.
 * - A flow inside the dialog that knows its own buttons writes them as `StepActions`; they fill the same footer.
 * - Two sizes: `medium` for a flow, `large` (nearly the whole window) for My account or a
 *   document viewer. On a phone it fills the screen.
 * - The browser's back button closes it: opening adds an entry to the history, closing takes it
 *   away again. With `address` the entry carries that address, so a link can open the dialog.
 * - Without `onClose` (while something runs that must not be cut off) there is no X and Esc does
 *   nothing.
 *
 * Steps inside the dialog use `DialogSteps`.
 */
export type DialogSize = "medium" | "large";

export interface DialogTexts {
  /** Name of the X for screen readers. */
  readonly close: string;
}

export const DIALOG_TEXTS_DE: DialogTexts = { close: "Schließen" };
export const DIALOG_TEXTS_EN: DialogTexts = { close: "Close" };

export interface DialogProps {
  readonly title: ReactNode;
  /** One sentence under the title: what happens here. */
  readonly intro?: ReactNode | undefined;
  /** Closes the dialog (X, Esc, back button). Leave out while it must not be closed. */
  readonly onClose?: (() => void) | undefined;
  readonly size?: DialogSize | undefined;
  /** A hint over the buttons, on a row of its own, such as "Without your consent … stays on 1.2.1." */
  readonly hint?: ReactNode | undefined;
  /** The buttons, main action last. */
  readonly actions?: ReactNode | undefined;
  /** Address while the dialog is open, such as "#/packages/update-all"; so a link can open it. */
  readonly address?: string | undefined;
  /** Whether opening adds a history entry, so the back button closes it. Default: yes. */
  readonly history?: boolean | undefined;
  readonly texts?: DialogTexts | undefined;
  readonly className?: string | undefined;
  readonly children?: ReactNode | undefined;
}

/** A dialog that just closed and goes back in the history in a moment. */
let leaving: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;

/** What the dialog writes into `history.state`, to know its own entry again. */
const MARK = "baDialog";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled], [hidden], [type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The next element for Tab at the edge of the dialog, or null when Tab may go on by itself. */
export function wrapFocus(
  all: ReadonlyArray<HTMLElement>,
  now: Element | null,
  back: boolean,
): HTMLElement | null {
  const first = all[0];
  const last = all[all.length - 1];
  if (!first || !last) return null;
  if (back && (now === first || !all.includes(now as HTMLElement))) return last;
  if (!back && (now === last || !all.includes(now as HTMLElement))) return first;
  return null;
}

export function Dialog({
  title,
  intro,
  onClose,
  size = "medium",
  hint,
  actions,
  address,
  history: withHistory = true,
  texts = DIALOG_TEXTS_EN,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;

  // Open as a modal; on closing give the focus back.
  useEffect(() => {
    const d = ref.current;
    const before = document.activeElement;
    if (d && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
    // What the app marks with autoFocus, else the first control of the body, else the X.
    const first =
      d?.querySelector<HTMLElement>("[autofocus]") ??
      d?.querySelector(".ba-dialog__body")?.querySelector<HTMLElement>(FOCUSABLE) ??
      d?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => {
      if (d?.open && typeof d.close === "function") d.close();
      if (before instanceof HTMLElement && before.isConnected && before !== document.body) {
        setTimeout(() => before.focus(), 0);
      }
    };
  }, []);

  // The back button closes the dialog: one history entry while it is open.
  useEffect(() => {
    if (!withHistory || typeof window === "undefined") return;
    const key = id;
    // Mounted again right away (React's strict mode): keep the entry instead of going back and
    // pushing anew, which the browser would mix up (going back happens later).
    if (leaving?.key === key) clearTimeout(leaving.timer);
    else window.history.pushState({ ...window.history.state, [MARK]: key }, "", address);
    leaving = null;
    let left = false;
    const pop = (e: PopStateEvent) => {
      const state = e.state as Record<string, unknown> | null;
      if (state?.[MARK] === key) return;
      left = true;
      close.current?.();
    };
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      if (left) return;
      const timer = setTimeout(() => {
        if (leaving?.key === key) leaving = null;
        const state = window.history.state as Record<string, unknown> | null;
        if (state?.[MARK] === key) window.history.back();
      }, 0);
      leaving = { key, timer };
    };
    // The address of an open dialog does not change; a new one is a new dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withHistory]);

  const cancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    close.current?.();
  };

  // Tab stays in the dialog (also where the browser lets the focus out of a modal dialog).
  const key = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === "Escape" && !onClose) {
      e.preventDefault();
      return;
    }
    if (e.key !== "Tab") return;
    const all = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const to = wrapFocus(all, document.activeElement, e.shiftKey);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };

  const classes = ["ba-dialog", `ba-dialog--${size}`, className].filter(Boolean).join(" ");
  return (
    <dialog
      ref={ref}
      className={classes}
      aria-labelledby={`${id}-t`}
      aria-describedby={intro ? `${id}-i` : undefined}
      aria-modal="true"
      onCancel={cancel}
      onKeyDown={key}
    >
      <div className="ba-dialog__window">
        <header className="ba-dialog__head">
          <div className="ba-dialog__titles">
            <h2 id={`${id}-t`} className="ba-dialog__title">
              {title}
            </h2>
            {intro && (
              <p id={`${id}-i`} className="ba-dialog__intro">
                {intro}
              </p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              className="ba-dialog__close"
              aria-label={texts.close}
              title={texts.close}
              onClick={() => close.current?.()}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6L6 18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </header>
        <div className="ba-dialog__body">
          <StepFoot value={foot}>{children}</StepFoot>
        </div>
        {(hint || actions) && (
          <footer className="ba-dialog__foot">
            {hint && <div className="ba-dialog__hint">{hint}</div>}
            {actions && <div className="ba-dialog__actions">{actions}</div>}
          </footer>
        )}
        <footer ref={setFoot} className="ba-dialog__foot ba-step-foot" />
      </div>
    </dialog>
  );
}

/** How far a step is: done, runs now, needs the person, waits, or failed. */
export type DialogStepState = "done" | "running" | "ask" | "waiting" | "failed";

export interface DialogStepProps {
  readonly state: DialogStepState;
  readonly title: ReactNode;
  /** Number shown in the mark of a step that needs the person. */
  readonly nr?: number | undefined;
  /** Words for screen readers on the state, such as "done" or "needs your consent". */
  readonly stateLabel?: string | undefined;
  readonly children?: ReactNode | undefined;
}

/** A list of steps in a dialog, after the step list of the package flows. */
export function DialogSteps({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}) {
  return (
    <ol className="ba-dialog-steps" aria-label={label}>
      {children}
    </ol>
  );
}

const MARKS: Record<Exclude<DialogStepState, "ask">, ReactNode> = {
  done: <path d="M5 12l5 5L20 7" />,
  running: <path d="M12 4a8 8 0 1 1-8 8" />,
  waiting: <circle cx="12" cy="12" r="3" />,
  failed: <path d="M7 7l10 10M17 7L7 17" />,
};

export function DialogStep({ state, title, nr, stateLabel, children }: DialogStepProps) {
  return (
    <li className={`ba-dialog-step ba-dialog-step--${state}`} data-state={state}>
      <span className="ba-dialog-step__mark" aria-hidden="true">
        {state === "ask" ? (
          (nr ?? "!")
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16">
            <g
              fill={state === "waiting" ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {MARKS[state]}
            </g>
          </svg>
        )}
      </span>
      <div className="ba-dialog-step__text">
        <div className="ba-dialog-step__title">
          {title}
          {stateLabel && <span className="ba-dialog-step__sr"> ({stateLabel})</span>}
        </div>
        {children && <div className="ba-dialog-step__more">{children}</div>}
      </div>
    </li>
  );
}
