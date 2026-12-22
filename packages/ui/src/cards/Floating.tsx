import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

const FIRST =
  '[autofocus], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [aria-pressed="true"], [role="radio"][aria-checked="true"]';
const ANY = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Whether `target` belongs to `box`: inside it, or in a dialog that was opened from it (a dialog may
 * hang elsewhere in the page).
 */
function belongs(box: HTMLElement | null, target: EventTarget | null): boolean {
  if (!box || !(target instanceof Element)) return false;
  if (box.contains(target)) return true;
  const dialog = target.closest("dialog");
  return dialog !== null && !dialog.contains(box);
}

/**
 * Closes when something outside is pressed or gets the focus. The button it belongs to does not
 * count as outside: it closes by itself, and would otherwise open again with the same click.
 */
export function useOutside(
  box: RefObject<HTMLElement | null>,
  anchor: () => HTMLElement | null,
  close: () => void,
) {
  const latest = useRef({ anchor, close });
  latest.current = { anchor, close };
  useEffect(() => {
    const leave = (event: Event) => {
      const now = latest.current;
      if (now.anchor()?.contains(event.target as Node)) return;
      if (!belongs(box.current, event.target)) now.close();
    };
    document.addEventListener("pointerdown", leave, true);
    document.addEventListener("focusin", leave);
    return () => {
      document.removeEventListener("pointerdown", leave, true);
      document.removeEventListener("focusin", leave);
    };
  }, [box]);
}

/** A one-line text field; in a text area Enter is a new line. */
const isLine = (target: EventTarget): boolean =>
  target instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(target.type);

/**
 * The small choice right at a value: below it, within the width of the card. On a phone the
 * stylesheet turns it into a sheet at the bottom edge. The focus goes in when it opens; Esc, or
 * Enter in a one-line field, closes it and does not reach a dialog or form around it.
 */
export function Popover({
  title,
  wide,
  anchor,
  closeLabel,
  onClose,
  children,
}: {
  readonly title: string;
  readonly wide?: boolean | undefined;
  /** The value it belongs to; the popover stands in the same positioned box. */
  readonly anchor: () => HTMLElement | null;
  readonly closeLabel: string;
  /** `back`: the focus returns to the value. */
  readonly onClose: (back: boolean) => void;
  readonly children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const find = useRef(anchor);
  find.current = anchor;

  // Again after each change: a longer value can wrap the sentence.
  useLayoutEffect(() => {
    const place = () => {
      const own = box.current;
      const value = find.current();
      const card = own?.offsetParent;
      if (!own || !value || !card) return;
      const frame = card.getBoundingClientRect();
      // A value that wraps has one box per line: below the last, aligned with its start.
      const line = [...value.getClientRects()].at(-1) ?? value.getBoundingClientRect();
      own.style.top = `${String(line.bottom - frame.top + 6)}px`;
      const room = Math.max(0, card.clientWidth - own.offsetWidth);
      own.style.left = `${String(Math.min(Math.max(0, line.left - frame.left), room))}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  });

  useEffect(() => {
    const own = box.current;
    const inside = own?.querySelector(".ba-flow__choice");
    const first =
      inside?.querySelector<HTMLElement>(FIRST) ?? inside?.querySelector<HTMLElement>(ANY) ?? own;
    first?.focus({ preventScroll: true });
    own?.scrollIntoView?.({ block: "nearest" });
  }, []);

  useOutside(box, anchor, () => onClose(false));

  // Enter in a one-line field means "done": without this it would send the form around the flow.
  const keys = (event: KeyboardEvent) => {
    const done = event.key === "Enter" && !event.defaultPrevented && isLine(event.target);
    if ((event.key !== "Escape" && !done) || !box.current?.contains(event.target as Node)) return;
    event.preventDefault();
    event.stopPropagation();
    onClose(true);
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Esc and Enter close the choice, wherever the focus is in it
    <div
      ref={box}
      className={["ba-flow__pop", wide && "ba-flow__pop--wide"].filter(Boolean).join(" ")}
      role="dialog"
      aria-labelledby={id}
      tabIndex={-1}
      onKeyDown={keys}
    >
      <div className="ba-flow__pophead">
        <span id={id}>{title}</span>
        <button
          type="button"
          className="ba-flow__button"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={() => onClose(true)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className="ba-flow__choice">{children}</div>
    </div>
  );
}

export interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly bad?: boolean;
  readonly run: () => void;
}

/** The "…" menu of a card: arrows, Home and End move, Enter picks, Esc closes. */
export function CardMenu({
  entries,
  label,
  anchor,
  onClose,
}: {
  readonly entries: readonly MenuEntry[];
  readonly label: string;
  /** The "…" button. */
  readonly anchor: () => HTMLElement | null;
  readonly onClose: (back: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  useOutside(box, anchor, () => onClose(false));

  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    const all = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const now = all.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (now + 1) % all.length,
      ArrowUp: (now - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    all[to]?.focus();
  };

  return (
    <div
      ref={box}
      className="ba-flow__menu"
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={keys}
    >
      {entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={["ba-flow__item", entry.bad && "ba-flow__item--bad ba-flow__item--apart"]
            .filter(Boolean)
            .join(" ")}
          onClick={entry.run}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}
