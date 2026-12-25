import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { ActionButtonTexts } from "./ActionButton.js";
import { Icon } from "./Icon.js";

/** Why a button is locked, shown at the button itself. */
export interface ButtonLock {
  /** The reason in one sentence: "Three contracts refer to this folder." */
  readonly reason: string;
  /** Bold before the reason, instead of "Not possible right now:". */
  readonly title?: string | undefined;
  /** What it is about, e.g. links to the contracts. */
  readonly entries?: readonly ReactNode[] | undefined;
  /** How many more there are than `entries` shows. */
  readonly more?: number | undefined;
  /** Ways that still work, as buttons. */
  readonly instead?: ReactNode;
}

const EDGE = 16;

/** Above the button, so it never makes the page longer; below only where there is more room. */
function usePlace(
  open: boolean,
  group: RefObject<HTMLSpanElement | null>,
  panel: RefObject<HTMLDivElement | null>,
) {
  const [place, setPlace] = useState({ above: true, shift: 0 });
  useLayoutEffect(() => {
    if (!open || !group.current || !panel.current) return;
    const around = group.current.getBoundingClientRect();
    const { left: now, width, height } = panel.current.getBoundingClientRect();
    // The shift counts from the start side, so to the left in a language read from the right.
    const forward = getComputedStyle(panel.current).direction === "rtl" ? -1 : 1;
    const roomAbove = around.top - 8;
    const roomBelow = window.innerHeight - around.bottom - 8;
    setPlace((last) => {
      // Where the panel stands without a shift from the last time it was open.
      const left = now - last.shift * forward;
      let shift = Math.min(0, window.innerWidth - EDGE - width - left);
      if (left + shift < EDGE) shift = EDGE - left;
      return {
        above: roomAbove >= height || roomAbove >= roomBelow,
        shift: Math.round(shift) * forward,
      };
    });
  }, [open, group, panel]);
  return place;
}

/** Esc closes and gives the focus back to the button; a press outside closes too. */
function useClose(
  open: boolean,
  setOpen: (open: boolean) => void,
  group: RefObject<HTMLSpanElement | null>,
  button: RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    if (!open) return undefined;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // This Esc belongs to the explanation, not to the form or dialog around it.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const press = (event: globalThis.MouseEvent) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("mousedown", press);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("mousedown", press);
    };
  }, [open, setOpen, group, button]);
}

/** The locked button (`children`) with its "i" and the explanation. */
export function LockReason({
  lock,
  button,
  ids,
  open,
  setOpen,
  texts,
  children,
}: {
  readonly lock: ButtonLock;
  readonly button: RefObject<HTMLButtonElement | null>;
  readonly ids: { readonly button: string; readonly reason: string; readonly explanation: string };
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly texts: ActionButtonTexts;
  readonly children: ReactNode;
}) {
  const group = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { above, shift } = usePlace(open, group, panel);
  useClose(open, setOpen, group, button);
  const why = `${ids.explanation}i`;
  return (
    <span ref={group} className="ba-lock">
      {children}
      <button
        type="button"
        className="ba-lock__why"
        aria-labelledby={`${why} ${ids.button}`}
        aria-expanded={open}
        aria-controls={open ? ids.explanation : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" />
        <span id={why} hidden>
          {texts.why}
        </span>
      </button>
      <span id={ids.reason} className="ba-sr">
        {lock.reason}
      </span>
      {open && (
        <div
          ref={panel}
          id={ids.explanation}
          role="region"
          aria-labelledby={`${why} ${ids.button}`}
          className={above ? "ba-lock__panel ba-lock__panel--above" : "ba-lock__panel"}
          // Not `translate`: the page would still scroll sideways as far as the unmoved panel reaches.
          style={shift ? { insetInlineStart: shift } : undefined}
        >
          <p>
            <strong>{lock.title ?? texts.notNow}</strong> {lock.reason}
          </p>
          {lock.entries && lock.entries.length > 0 && (
            <ul>
              {lock.entries.map((entry, index) => (
                <li key={index}>{entry}</li>
              ))}
              {lock.more ? (
                <li className="ba-lock__quiet">
                  {texts.more.replace("{count}", String(lock.more))}
                </li>
              ) : null}
            </ul>
          )}
          {lock.instead && (
            <div className="ba-lock__ways">
              <p className="ba-lock__quiet">{texts.instead}</p>
              <div className="ba-button-row">{lock.instead}</div>
            </div>
          )}
        </div>
      )}
    </span>
  );
}
