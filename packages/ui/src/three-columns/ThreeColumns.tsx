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
import {
  clampLeft,
  clampMiddle,
  defaults,
  layout,
  LIMITS,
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
  open: "Open {name}",
  openTitled: "Open {name}: {title}",
};

export const THREE_COLUMNS_TEXTS_DE: ThreeColumnsTexts = {
  left: "Ansichten",
  right: "Details",
  fold: "{name} einklappen",
  drag: "Ziehen ändert die Breite von {name}, Tippen klappt ein, Pos1 stellt die übliche Breite wieder her",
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
  readonly texts?: Partial<ThreeColumnsTexts>;
  readonly className?: string;
  readonly children: readonly [ReactNode, ReactNode, ReactNode];
}

function storageKey(prefix: string, place: string, person: string): string {
  return `${prefix}:columns:${place}:${person}`;
}

function windowWidth(): number {
  return typeof innerWidth === "number" ? innerWidth : 1600;
}

function load(key: string): ColumnsState {
  const fallback = defaults(windowWidth());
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
 * Dragging or the arrow keys move a grip, a tap folds the column away (the arrow shows where it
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
  texts,
  className,
  children,
}: ThreeColumnsProps) {
  const words = { ...THREE_COLUMNS_TEXTS_EN, ...texts };
  const key = storageKey(storagePrefix, place, person);
  const [state, setState] = useState<ColumnsState>(() => load(key));
  const [wide, setWide] = useState(() => windowWidth() > narrowUpTo);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setState(load(key));
    const reload = () => {
      setState(load(key));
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
  const usual = defaults(windowWidth());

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
          <Grip
            side="left"
            x={shown.left}
            value={shown.left}
            label={fill(words.fold, { name: words.left })}
            hint={fill(words.drag, { name: words.left })}
            start={() => shown.left}
            onMove={(dx, from) => {
              keep({ ...state, left: clampLeft(from + dx) });
            }}
            onFold={() => {
              keep({ ...state, leftFolded: true });
            }}
            onReset={() => {
              keep({ ...state, leftFolded: false, left: usual.left });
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
          <Grip
            side="right"
            x={shown.left + shown.middle}
            value={shown.middle}
            label={fill(words.fold, { name: words.right })}
            hint={fill(words.drag, { name: words.right })}
            start={() => shown.middle}
            onMove={(dx, from) => {
              keep({ ...state, middle: clampMiddle(from + dx, shown.left, total) });
            }}
            onFold={() => {
              keep({ ...state, rightFolded: true });
            }}
            onReset={() => {
              keep({ ...state, rightFolded: false, middle: usual.middle });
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

/**
 * A grip on the line between two columns (WAI-ARIA window splitter). The arrow shows where the
 * column goes when folded: the left one to the left, the right one to the right.
 */
function Grip(props: {
  readonly side: "left" | "right";
  readonly x: number;
  readonly value: number;
  readonly label: string;
  readonly hint: string;
  readonly start: () => number;
  readonly onMove: (dx: number, from: number) => void;
  readonly onFold: () => void;
  readonly onReset: () => void;
}) {
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, from: props.start(), moved: false };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x;
    if (!current.moved && Math.abs(dx) < 4) return;
    current.moved = true;
    document.body.classList.add("ba-dragging");
    props.onMove(dx, current.from);
  };
  const up = () => {
    const current = drag.current;
    drag.current = null;
    document.body.classList.remove("ba-dragging");
    if (current && !current.moved) props.onFold();
  };
  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      props.onMove(event.key === "ArrowLeft" ? -LIMITS.step : LIMITS.step, props.start());
    } else if (event.key === "Home") {
      event.preventDefault();
      props.onReset();
    }
  };
  return (
    <button
      type="button"
      className={`ba-grip ba-grip--${props.side}`}
      style={{ left: props.x }}
      role="separator"
      aria-orientation="vertical"
      aria-valuenow={Math.round(props.value)}
      aria-label={props.label}
      title={props.hint}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={props.onReset}
      onKeyDown={key}
      onClick={(event) => {
        // Enter and Space fold; a pointer tap is handled in `up`.
        if (event.detail === 0) props.onFold();
      }}
    >
      <Arrow to={props.side} />
    </button>
  );
}
