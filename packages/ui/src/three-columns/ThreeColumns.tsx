import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { DataAttributes } from "../parts/Tabs.js";
import {
  clampLeft,
  clampMiddle,
  defaults,
  layout,
  LIMITS,
  maxMiddle,
  readState,
  type ColumnsState,
} from "./layout.js";

/** The words the frame says; `{name}` and `{title}` are filled in. */
export interface ThreeColumnsTexts {
  /** Name of the left column, e.g. "Views". */
  readonly left: string;
  /** Name of the right column, e.g. "Details". */
  readonly right: string;
  /** Label of a grip, read by screen readers: what a tap does. */
  readonly fold: string;
  /** Hint on a grip. */
  readonly drag: string;
  /** Hint on the line between two columns. */
  readonly line: string;
  /** The width of a column as screen readers say it; `{px}` is filled in. */
  readonly width: string;
  /** Label of the tab of a folded column. */
  readonly open: string;
  /** The same with the title of what is open on the right. */
  readonly openTitled: string;
}

export const THREE_COLUMNS_TEXTS_EN: ThreeColumnsTexts = {
  left: "Views",
  right: "Details",
  fold: "Fold {name} away",
  drag: "Drag to change the width of {name}; tap to fold it away; Home returns to the usual width",
  line: "Drag to change the width; double-click returns to the usual width",
  width: "{px} pixels",
  open: "Open {name}",
  openTitled: "Open {name}: {title}",
};

export const THREE_COLUMNS_TEXTS_DE: ThreeColumnsTexts = {
  left: "Ansichten",
  right: "Details",
  fold: "{name} einklappen",
  drag: "Ziehen ändert die Breite von {name}, Tippen klappt ein, Pos1 stellt die übliche Breite wieder her",
  line: "Ziehen ändert die Breite, ein Doppelklick stellt die übliche wieder her",
  width: "{px} Pixel",
  open: "{name} aufklappen",
  openTitled: "{name} aufklappen: {title}",
};

function fill(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/gu, (whole, key: string) => values[key] ?? whole);
}

const RESET_EVENT = "basis-app:three-columns-reset";
/** Longest title on a tab; longer ones end with "…". */
const TITLE_MAX = 40;

export interface ThreeColumnsProps {
  /** Where the frame stands (e.g. "workbench", "files"); each place keeps its own widths. */
  readonly place: string;
  /** Who uses it; widths are kept per person and device. */
  readonly person?: string;
  /** Prefix of the key in localStorage, e.g. the app's name. */
  readonly storagePrefix?: string;
  /** What is open on the right; when it changes, a folded right column opens again. */
  readonly open?: string | undefined;
  /** Without a middle: views on the left, the whole page on the right, no right grip. */
  readonly middle?: boolean;
  /** Without a right column: the middle takes the rest. */
  readonly right?: boolean;
  /** Up to this window width (px) the columns stand one below the other, without grips. */
  readonly narrowUpTo?: number;
  /**
   * What differs from the usual widths at this place, for the given window width: used until the
   * person changes something, and again on Home, a double click and a reset. For example a document
   * that takes half of the room, or the left column folded away on a tablet held upright.
   */
  readonly usual?: (windowWidth: number) => Partial<ColumnsState>;
  readonly texts?: Partial<ThreeColumnsTexts>;
  readonly className?: string;
  /** `data-*` attributes of the frame, e.g. which step a phone shows. */
  readonly data?: DataAttributes | undefined;
  readonly children: readonly [ReactNode, ReactNode, ReactNode];
}

function storageKey(prefix: string, place: string, person: string): string {
  return `${prefix}:columns:${place}:${person}`;
}

function windowWidth(): number {
  return typeof innerWidth === "number" ? innerWidth : 1600;
}

type Usual = ThreeColumnsProps["usual"];

function usualState(usual: Usual): ColumnsState {
  const width = windowWidth();
  return { ...defaults(width), ...usual?.(width) };
}

function load(key: string, usual: Usual): ColumnsState {
  const fallback = usualState(usual);
  try {
    return readState(localStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

/** Forgets the kept widths of one person on this device, e.g. from their profile. */
export function resetThreeColumns(
  places: readonly string[],
  person = "",
  storagePrefix = "basis-app",
) {
  for (const place of places) {
    try {
      localStorage.removeItem(storageKey(storagePrefix, place, person));
    } catch {
      // Nothing kept.
    }
  }
  dispatchEvent(new Event(RESET_EVENT));
}

/**
 * The three-column frame (after Ablago's `Dreiteilung`): views on the left, a list in the middle,
 * the chosen item on the right. Two grips sit on the lines between them: the left one changes the
 * width of the views, the right one the width of the list, so list and chosen item share the room.
 * The whole line can be dragged as well. Dragging or the arrow keys (with Shift in larger steps, End
 * for the largest width) move a grip, a tap folds the column away (the arrow shows where it
 * goes), Home or a double click returns to the usual width. A folded column leaves a labelled tab
 * at the edge. Widths are kept per place, person and device. On narrow screens the columns stand
 * one below the other, without grips.
 */
export function ThreeColumns({
  place,
  person = "",
  storagePrefix = "basis-app",
  open,
  middle = true,
  right = true,
  narrowUpTo = LIMITS.narrowUpTo,
  usual,
  texts,
  className,
  data,
  children,
}: ThreeColumnsProps) {
  const words = { ...THREE_COLUMNS_TEXTS_EN, ...texts };
  const key = storageKey(storagePrefix, place, person);
  const [state, setState] = useState<ColumnsState>(() => load(key, usual));
  // The newest `usual` without a new effect for every inline function.
  const latestUsual = useRef(usual);
  latestUsual.current = usual;
  const [wide, setWide] = useState(() => windowWidth() > narrowUpTo);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setState(load(key, latestUsual.current));
    const reload = () => {
      setState(load(key, latestUsual.current));
    };
    addEventListener(RESET_EVENT, reload);
    return () => {
      removeEventListener(RESET_EVENT, reload);
    };
  }, [key]);

  useEffect(() => {
    const measure = () => {
      setWide(windowWidth() > narrowUpTo);
    };
    measure();
    addEventListener("resize", measure);
    return () => {
      removeEventListener("resize", measure);
    };
  }, [narrowUpTo]);

  const keep = useCallback(
    (next: ColumnsState) => {
      setState(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Kept for this visit only.
      }
    },
    [key],
  );

  // Something new opens on the right while it is folded: show it again.
  const before = useRef(open);
  useEffect(() => {
    if (open && open !== before.current && state.rightFolded)
      keep({ ...state, rightFolded: false });
    before.current = open;
    // Only when what is open changes, not on every change of the widths.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on purpose, see above
  }, [open]);

  // Opening the same item again from the list also opens a folded right column: the address does
  // not change then, so every click on a link in the middle counts.
  const linkInMiddle = (event: MouseEvent<HTMLDivElement>) => {
    if (!state.rightFolded || !(event.target instanceof Element)) return;
    const link = event.target.closest("a[href]");
    if (link?.closest(".ba-col--middle")) keep({ ...state, rightFolded: false });
  };

  const rightFolded = state.rightFolded && middle && right;
  // The tab of a folded right column shows the title of what is open there: the column stays in
  // the page (only hidden) and its first heading names it.
  const [title, setTitle] = useState("");
  useEffect(() => {
    const column = frame.current?.querySelector(".ba-col--right");
    if (!rightFolded || !open || !column) {
      setTitle("");
      return;
    }
    const read = () => {
      setTitle((column.querySelector("h1, h2")?.textContent ?? "").trim());
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(column, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
    };
  }, [rightFolded, open]);

  const total = frame.current?.clientWidth || windowWidth();
  const shown = layout(state, total, { middle, right });
  const style: CSSProperties | undefined = wide
    ? { gridTemplateColumns: shown.columns }
    : undefined;
  const back = usualState(usual);

  const classes = [
    "ba-three",
    wide ? "ba-three--wide" : "",
    wide && state.leftFolded ? "ba-three--left-folded" : "",
    wide && rightFolded ? "ba-three--right-folded" : "",
    middle ? "" : "ba-three--no-middle",
    right ? "" : "ba-three--no-right",
    className ?? "",
  ].filter(Boolean);

  return (
    // The click only reopens a folded column; links keep their own keyboard handling.
    <div
      {...data}
      ref={frame}
      className={classes.join(" ")}
      data-place={place}
      style={style}
      onClickCapture={linkInMiddle}
    >
      <div className="ba-col ba-col--left">{children[0]}</div>
      {middle && <div className="ba-col ba-col--middle">{children[1]}</div>}
      {(right || !middle) && <div className="ba-col ba-col--right">{children[2]}</div>}
      {wide &&
        (state.leftFolded ? (
          <Tab
            side="left"
            label={fill(words.open, { name: words.left })}
            text={words.left}
            onOpen={() => {
              keep({ ...state, leftFolded: false });
            }}
          />
        ) : (
          <Divider
            side="left"
            x={shown.left}
            value={shown.left}
            min={LIMITS.minLeft}
            max={LIMITS.maxLeft}
            label={fill(words.fold, { name: words.left })}
            hint={fill(words.drag, { name: words.left })}
            lineHint={words.line}
            width={words.width}
            start={() => shown.left}
            onMove={(dx, from) => {
              keep({ ...state, left: clampLeft(from + dx) });
            }}
            onFold={() => {
              keep({ ...state, leftFolded: true });
            }}
            onReset={() => {
              keep({ ...state, leftFolded: false, left: back.left });
            }}
          />
        ))}
      {wide &&
        middle &&
        right &&
        (rightFolded ? (
          <Tab
            side="right"
            label={
              title
                ? fill(words.openTitled, { name: words.right, title })
                : fill(words.open, { name: words.right })
            }
            text={title ? shorten(title) : words.right}
            onOpen={() => {
              keep({ ...state, rightFolded: false });
            }}
          />
        ) : (
          <Divider
            side="right"
            x={shown.left + shown.middle}
            value={shown.middle}
            min={LIMITS.minMiddle}
            max={maxMiddle(shown.left, total)}
            label={fill(words.fold, { name: words.right })}
            hint={fill(words.drag, { name: words.right })}
            lineHint={words.line}
            width={words.width}
            start={() => shown.middle}
            onMove={(dx, from) => {
              keep({ ...state, middle: clampMiddle(from + dx, shown.left, total) });
            }}
            onFold={() => {
              keep({ ...state, rightFolded: true });
            }}
            onReset={() => {
              keep({ ...state, rightFolded: false, middle: back.middle });
            }}
          />
        ))}
    </div>
  );
}

function shorten(title: string): string {
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).trimEnd()} …` : title;
}

function Arrow({ to }: { readonly to: "left" | "right" }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d={to === "left" ? "M10 3.5 5.5 8 10 12.5" : "M6 3.5 10.5 8 6 12.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A folded column: a narrow bar at the edge, full height, labelled; a tap opens it again. */
function Tab(props: {
  readonly side: "left" | "right";
  readonly label: string;
  readonly text: string;
  readonly onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={`ba-tab ba-tab--${props.side}`}
      aria-label={props.label}
      title={props.label}
      onClick={props.onOpen}
    >
      <Arrow to={props.side === "left" ? "right" : "left"} />
      <span className="ba-tab__text">{props.text}</span>
    </button>
  );
}

interface DividerProps {
  readonly side: "left" | "right";
  readonly x: number;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly label: string;
  readonly hint: string;
  readonly lineHint: string;
  readonly width: string;
  readonly start: () => number;
  readonly onMove: (dx: number, from: number) => void;
  readonly onFold: () => void;
  readonly onReset: () => void;
}

/** Line and grip belong together: the line over the full height, the grip in its middle. */
function Divider(props: DividerProps) {
  return (
    <>
      <Line {...props} />
      <Grip {...props} />
    </>
  );
}

/**
 * Dragging with a pointer, the same for grip and line: it counts from 4 px on; a short tap calls
 * `onTap` (the grip folds, the line does nothing).
 */
function useDrag(
  { start, onMove }: Pick<DividerProps, "start" | "onMove">,
  onTap?: () => void,
): {
  readonly dragging: boolean;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: () => void;
    readonly onPointerCancel: () => void;
  };
} {
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const end = () => {
    const current = drag.current;
    drag.current = null;
    setDragging(false);
    document.body.classList.remove("ba-dragging");
    return current;
  };
  return {
    dragging,
    handlers: {
      onPointerDown: (event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, from: start(), moved: false };
      },
      onPointerMove: (event) => {
        const current = drag.current;
        if (!current) return;
        const dx = event.clientX - current.x;
        if (!current.moved && Math.abs(dx) < 4) return;
        if (!current.moved) {
          current.moved = true;
          setDragging(true);
          document.body.classList.add("ba-dragging");
        }
        onMove(dx, current.from);
      },
      onPointerUp: () => {
        const current = end();
        if (current && !current.moved) onTap?.();
      },
      onPointerCancel: () => {
        end();
      },
    },
  };
}

/**
 * The line between two columns over the full height: only a larger target for the pointer. For the
 * keyboard and screen readers the grip alone counts (`role="separator"`).
 */
function Line(props: DividerProps) {
  const { dragging, handlers } = useDrag(props);
  return (
    <div
      className={`ba-divider${dragging ? " ba-divider--dragging" : ""}`}
      style={{ left: props.x }}
      aria-hidden="true"
      title={props.lineHint}
      onDoubleClick={props.onReset}
      {...handlers}
    />
  );
}

/**
 * A grip on the line between two columns (WAI-ARIA window splitter). The arrow shows where the
 * column goes when folded: the left one to the left, the right one to the right.
 */
function Grip(props: DividerProps) {
  const { dragging, handlers } = useDrag(props, props.onFold);
  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.shiftKey ? LIMITS.bigStep : LIMITS.step;
      props.onMove(event.key === "ArrowLeft" ? -step : step, props.start());
    } else if (event.key === "Home") {
      event.preventDefault();
      props.onReset();
    } else if (event.key === "End") {
      event.preventDefault();
      props.onMove(props.max - props.value, props.start());
    }
  };
  return (
    <button
      type="button"
      className={`ba-grip ba-grip--${props.side}${dragging ? " ba-grip--dragging" : ""}`}
      style={{ left: props.x }}
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={Math.round(props.value)}
      aria-valuemin={Math.round(props.min)}
      aria-valuemax={Math.round(props.max)}
      aria-valuetext={fill(props.width, { px: String(Math.round(props.value)) })}
      aria-label={props.label}
      title={props.hint}
      onDoubleClick={props.onReset}
      onKeyDown={key}
      onClick={(event) => {
        // Enter and Space fold; a pointer tap is handled by `useDrag`.
        if (event.detail === 0) props.onFold();
      }}
      {...handlers}
    >
      <Arrow to={props.side} />
    </button>
  );
}
