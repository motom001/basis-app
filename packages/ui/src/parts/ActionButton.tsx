import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";
import type { ButtonKind } from "./Button.js";
import { Icon } from "./Icon.js";
import { LockReason, type ButtonLock } from "./LockReason.js";
import type { Tone } from "./Tag.js";

/**
 * ActionButton (after Ablago's Knopf, #448): looks like `Button` and carries its whole action.
 *
 * - `onClick` may return a promise: while it runs the button shows "Running …", keeps its width and
 *   the focus and takes no second click. An error, or an `ActionOutcome` it returns (also without a promise), stands right
 *   below the button.
 * - `locked`: `true` is "nothing to do" (pale, no explanation); a text or a `ButtonLock` is "locked
 *   for a reason": dashed with a lock and an "i", still reachable, a click opens the explanation.
 * - `confirm` asks first, with the app's own dialog; only an answer runs the action.
 * - `kind="own"` has no frame at all: the look comes from `className` (a head of a column, a star).
 */
export type ActionKind = Exclude<ButtonKind, "link"> | "own";

/** What `buttonLook()` can draw: also a plain link and the red confirm button of a question. */
export type LookKind = ActionKind | "link" | "decision";

/** What came of an action, shown at the button. */
export interface ActionOutcome {
  readonly tone: Exclude<Tone, "muted">;
  readonly text: ReactNode;
}

export interface ActionButtonTexts {
  readonly busy: string;
  /** Before the name of the button, for the "i": "Why locked?". */
  readonly why: string;
  /** Bold before the reason. */
  readonly notNow: string;
  /** With "{count}". */
  readonly more: string;
  readonly instead: string;
  /** For an error without a text of its own. */
  readonly error: string;
}

export const ACTION_BUTTON_TEXTS_EN: ActionButtonTexts = {
  busy: "Running …",
  why: "Why locked?",
  notNow: "Not possible right now:",
  more: "and {count} more",
  instead: "Instead:",
  error: "That did not work. Please try again.",
};

export const ACTION_BUTTON_TEXTS_DE: ActionButtonTexts = {
  busy: "Läuft …",
  why: "Warum gesperrt?",
  notNow: "Geht gerade nicht:",
  more: "und {count} weitere",
  instead: "Stattdessen:",
  error: "Das hat nicht geklappt. Bitte noch einmal versuchen.",
};

const classes = (...names: (string | false | undefined | null)[]): string =>
  names.filter(Boolean).join(" ");

/**
 * Classes and `data-button` for elements that are no `<button>` but should look like one: a link to
 * a page, a download, a `<summary>`. `link` looks like a link in the text.
 */
export function buttonLook({
  kind = "secondary",
  small,
  className,
}: {
  readonly kind?: LookKind | undefined;
  readonly small?: boolean | undefined;
  readonly className?: string | undefined;
} = {}): { className: string; "data-button": LookKind } {
  const plain = kind === "own" || kind === "link";
  return {
    className: classes(
      plain ? `ba-plain ba-plain--${kind}` : `ba-button ba-button--${kind}`,
      small && (plain ? "ba-plain--small" : "ba-button--small"),
      "ba-action",
      className,
    ),
    "data-button": kind,
  };
}

/** Is this an outcome? A handler may return anything else, which the button does not show. */
export function isActionOutcome(value: unknown): value is ActionOutcome {
  return (
    typeof value === "object" &&
    value !== null &&
    "tone" in value &&
    "text" in value &&
    ["good", "info", "warn", "bad"].includes(String(value.tone))
  );
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === "string" && error ? error : fallback;
}

/** Scrolls the element into view when it is not fully visible; without motion where asked. */
function intoView(element: HTMLElement | null) {
  if (!element || typeof element.scrollIntoView !== "function") return;
  const { top, bottom } = element.getBoundingClientRect();
  if (top >= 0 && bottom <= (window.innerHeight || document.documentElement.clientHeight)) return;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
}

/** Brings something new into view, but never what already stood there when the page opened. */
function useIntoView(ref: { readonly current: HTMLElement | null }, cause: unknown) {
  const before = useRef(cause);
  useEffect(() => {
    if (cause && cause !== before.current) intoView(ref.current);
    before.current = cause;
  }, [cause, ref]);
}

const OUTCOME_ICON = {
  good: "check",
  info: "info",
  warn: "triangle-alert",
  bad: "triangle-alert",
} as const;

export interface ActionResultProps extends Omit<
  HTMLAttributes<HTMLSpanElement>,
  "children" | "className"
> {
  readonly outcome?: ActionOutcome | null | undefined;
  readonly className?: string | undefined;
}

/**
 * The outcome of an action. Always in the page (empty and without room), so that screen readers
 * announce a new one. In a row of buttons it stands below all of them, else below the button.
 */
export function ActionResult({ outcome, className, ...rest }: ActionResultProps) {
  const ref = useRef<HTMLSpanElement>(null);
  // The same outcome as a new object is nothing new: a list that is drawn again must not scroll.
  useIntoView(
    ref,
    outcome && typeof outcome.text === "string" ? `${outcome.tone}|${outcome.text}` : outcome,
  );
  return (
    <span
      {...rest}
      ref={ref}
      role="status"
      aria-live="polite"
      data-result={outcome?.tone}
      className={classes("ba-result", outcome && `ba-result--${outcome.tone}`, className)}
    >
      {outcome && (
        <>
          <Icon name={OUTCOME_ICON[outcome.tone]} className="ba-result__icon" />
          <span>{outcome.text}</span>
        </>
      )}
    </span>
  );
}

/** A longer result below a button (a list of checks); scrolls into view when `cause` changes. */
export function ResultBlock({
  cause,
  className,
  children,
}: {
  readonly cause: unknown;
  readonly className?: string | undefined;
  readonly children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useIntoView(ref, cause);
  return (
    <div ref={ref} aria-live="polite" className={classes("ba-result-block", className)}>
      {children}
    </div>
  );
}

export interface ActionButtonProps<Answer = unknown> extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "disabled" | "className" | "children" | "aria-label"
> {
  readonly kind?: ActionKind | undefined;
  readonly small?: boolean | undefined;
  /** The label; with `iconOnly` the icon. */
  readonly children?: ReactNode;
  /** An icon before the label. */
  readonly icon?: ReactNode;
  /** A button with only an icon: its name for screen readers and as its tooltip. */
  readonly iconOnly?: string | undefined;
  /** `true`: nothing to do. A text or a `ButtonLock`: locked for a reason. */
  readonly locked?: boolean | string | ButtonLock | null | undefined;
  /** Shows the explanation of a lock at once (for pattern pages and pictures). */
  readonly lockOpen?: boolean | undefined;
  /** Something runs that the button did not start itself. */
  readonly busy?: boolean | undefined;
  readonly busyText?: string | undefined;
  /** An outcome from outside, e.g. of a job in the background; the next click hides it. */
  readonly outcome?: ActionOutcome | null | undefined;
  /** Asks before the action. `null`, `undefined` or `false` means no; the rest goes to `onClick`. */
  readonly confirm?: (() => Promise<Answer | false | null | undefined>) | undefined;
  readonly onClick?:
    ((event: MouseEvent<HTMLButtonElement>, answer?: Answer) => unknown) | undefined;
  readonly texts?: ActionButtonTexts | undefined;
  readonly className?: string | undefined;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
}

function lockOf(locked: ActionButtonProps["locked"]): ButtonLock | null {
  if (typeof locked === "string") return locked ? { reason: locked } : null;
  return typeof locked === "object" ? locked : null;
}

const isPromise = (value: unknown): value is Promise<unknown> =>
  typeof value === "object" &&
  value !== null &&
  "then" in value &&
  typeof value.then === "function";

/** The click with everything around it: question, "running", error and outcome. */
function useAction<Answer>({
  onClick,
  confirm,
  closed,
  outcome,
  errorText,
}: {
  readonly onClick: ActionButtonProps<Answer>["onClick"];
  readonly confirm: ActionButtonProps<Answer>["confirm"];
  readonly closed: boolean;
  readonly outcome: ActionOutcome | null | undefined;
  readonly errorText: string;
}) {
  const [running, setRunning] = useState(false);
  const [own, setOwn] = useState<ActionOutcome | null>(null);
  const [hidden, setHidden] = useState(false);
  const taken = useRef(false);
  // A new outcome from outside shows again, even after a click hid the last one.
  useEffect(() => setHidden(false), [outcome]);

  async function press(event: MouseEvent<HTMLButtonElement>) {
    // Locked or running: nothing at all, not even sending the form around it.
    if (closed || taken.current) {
      event.preventDefault();
      return;
    }
    // The question comes first, so the click itself never sends the form.
    if (confirm) event.preventDefault();
    taken.current = true;
    try {
      let answer: Answer | undefined;
      if (confirm) {
        const given = await confirm();
        if (given === false || given === null || given === undefined) return;
        answer = given;
      }
      if (!onClick) return;
      setOwn(null);
      setHidden(true);
      let value = onClick(event, answer);
      if (isPromise(value)) {
        setRunning(true);
        value = await value;
      }
      if (isActionOutcome(value)) setOwn(value);
    } catch (error) {
      setHidden(true);
      setOwn({ tone: "bad", text: errorMessage(error, errorText) });
    } finally {
      taken.current = false;
      setRunning(false);
    }
  }
  return { running, shown: own ?? (hidden ? null : (outcome ?? null)), press };
}

export function ActionButton<Answer = unknown>({
  kind = "secondary",
  small,
  children,
  icon,
  iconOnly,
  locked,
  lockOpen,
  busy: busyOutside,
  busyText,
  outcome,
  confirm,
  onClick,
  texts = ACTION_BUTTON_TEXTS_EN,
  className,
  title,
  type = "button",
  ref,
  ...rest
}: ActionButtonProps<Answer>) {
  const base = useId();
  const lock = lockOf(locked);
  const [open, setOpen] = useState(lockOpen === true);
  const isLocked = lock !== null;
  // An explanation that was open does not come back by itself with the next lock.
  useEffect(() => {
    if (!isLocked) setOpen(lockOpen === true);
  }, [isLocked, lockOpen]);
  const button = useRef<HTMLButtonElement | null>(null);
  const last = useRef<{ node: HTMLButtonElement; focus: boolean } | null>(null);
  const action = useAction<Answer>({
    onClick,
    confirm,
    closed: busyOutside === true || lock !== null,
    outcome,
    errorText: texts.error,
  });
  const busy = busyOutside === true || action.running;
  const ids = {
    button: rest.id ?? `${base}b`,
    reason: `${base}r`,
    result: `${base}o`,
    explanation: `${base}x`,
  };
  const describedBy = classes(
    rest["aria-describedby"],
    lock && ids.reason,
    action.shown && ids.result,
  );

  const element = (
    <button
      {...rest}
      {...buttonLook({
        kind,
        small,
        className: classes(iconOnly && "ba-action--icon", lock && "ba-action--locked", className),
      })}
      ref={(node) => {
        // A lock that comes or goes makes a new button: it takes the focus over from the old one.
        const old = button.current;
        if (!node && old) {
          const around = old.closest(".ba-lock") ?? old;
          last.current = { node: old, focus: around.contains(document.activeElement) };
        } else if (node && last.current?.focus && last.current.node !== node) {
          node.focus({ preventScroll: true });
        }
        button.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      // Also with a lock or a question: without a submit button, Enter in the only field of a form
      // would send it past both. The click stops the sending instead.
      type={type}
      // While it runs it stays reachable, or it would lose the keyboard focus.
      disabled={locked === true && !busy}
      aria-disabled={busy || lock !== null || undefined}
      aria-busy={busy || undefined}
      aria-label={iconOnly}
      title={title ?? iconOnly}
      aria-describedby={describedBy || undefined}
      {...(lock
        ? {
            id: ids.button,
            "aria-expanded": open,
            "aria-controls": open ? ids.explanation : undefined,
          }
        : confirm && { "aria-haspopup": "dialog" as const })}
      onClick={(event) => {
        if (lock && !busy) {
          event.preventDefault();
          setOpen(!open);
        } else void action.press(event);
      }}
    >
      <span className="ba-action__stack">
        <span className="ba-action__label">
          {lock ? <Icon name="lock" /> : icon}
          {children}
        </span>
        {busy && (
          <span className="ba-action__busy" aria-hidden="true">
            <span className="ba-spinner" />
            {!iconOnly && <span className="ba-action__busy-text">{busyText ?? texts.busy}</span>}
          </span>
        )}
      </span>
    </button>
  );

  return (
    <>
      {lock ? (
        <LockReason
          lock={lock}
          button={button}
          ids={ids}
          open={open}
          setOpen={setOpen}
          texts={texts}
        >
          {element}
        </LockReason>
      ) : (
        element
      )}
      {(onClick !== undefined || confirm !== undefined || outcome !== undefined) && (
        <ActionResult outcome={action.shown} id={ids.result} />
      )}
    </>
  );
}
