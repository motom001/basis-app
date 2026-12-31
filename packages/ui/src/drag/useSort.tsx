import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Icon } from "../parts/Icon.js";
import { startPointerDrag } from "./pointerDrag.js";

export type SortSide = "before" | "after";

/** `list` with `id` right before or after `beside`; the same list when one of them is missing. */
export function movedBeside<T>(list: readonly T[], id: T, beside: T, side: SortSide): T[] {
  if (id === beside || !list.includes(id) || !list.includes(beside)) return [...list];
  const rest = list.filter((x) => x !== id);
  rest.splice(rest.indexOf(beside) + (side === "after" ? 1 : 0), 0, id);
  return rest;
}

/** `list` with `id` one place up (-1) or down (1). */
export function movedBy<T>(list: readonly T[], id: T, by: -1 | 1): T[] {
  const beside = list[list.indexOf(id) + by];
  return beside === undefined
    ? [...list]
    : movedBeside(list, id, beside, by < 0 ? "before" : "after");
}

interface Target {
  readonly beside: string;
  readonly side: SortSide;
  /** Entries beside each other: before and after are at the sides, not above and below. */
  readonly across: boolean;
}

const sameTarget = (a: Target | null, b: Target | null) =>
  a === b || (a !== null && b !== null && a.beside === b.beside && a.side === b.side);

export interface SortOptions {
  /** May `id` land beside this entry? Default yes. */
  readonly may?: (id: string, beside: string) => boolean;
  readonly onDrop: (id: string, beside: string, side: SortSide) => void;
  /** The entries stand in a grid, several in a row (#624). */
  readonly grid?: boolean;
}

/**
 * Putting the entries of a list in order by dragging a handle, with mouse, pen or finger. After
 * Ablago's web/src/ziehen.tsx (motom001/dms #73). Spread `item(id)` on each entry and give its
 * `DragHandle` `start={(event) => sort.start(event, id)}`; the handle also takes the arrow keys.
 *
 *   const sort = useSort({ onDrop: (id, beside, side) => setList(movedBeside(list, id, beside, side)) });
 */
export function useSort({ may, onDrop, grid }: SortOptions) {
  const list = useId();
  const [drag, setDrag] = useState<{ readonly id: string; readonly to: Target | null } | null>(
    null,
  );
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ may, onDrop, grid });
  latest.current = { may, onDrop, grid };
  useEffect(() => () => stop.current?.(), []);

  const start = (event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0 || stop.current) return;
    const target = (x: number, y: number): Target | null => {
      const entry = document
        .elementFromPoint(x, y)
        ?.closest<HTMLElement>(`[data-sort-list="${list}"]`);
      const beside = entry?.dataset.sortId;
      if (!entry || beside === undefined || beside === id) return null;
      if (latest.current.may?.(id, beside) === false) return null;
      const box = entry.getBoundingClientRect();
      const row = entry.parentElement?.getBoundingClientRect().width ?? 0;
      // An entry as wide as its row stands alone in it, also in a grid.
      if (!latest.current.grid || box.width > row * 0.9)
        return { beside, side: y < box.top + box.height / 2 ? "before" : "after", across: false };
      const first = x < box.left + box.width / 2 !== (getComputedStyle(entry).direction === "rtl");
      return { beside, side: first ? "before" : "after", across: true };
    };
    stop.current = startPointerDrag(event, {
      within: event.currentTarget,
      target,
      same: sameTarget,
      onMove: (to) => {
        setDrag({ id, to });
      },
      onEnd: (to) => {
        stop.current = null;
        setDrag(null);
        if (to) latest.current.onDrop(id, to.beside, to.side);
      },
    });
  };

  /** Attributes of an entry: how it is found, and how it looks during a drag. */
  const item = (id: string) => ({
    "data-sort-list": list,
    "data-sort-id": id,
    "data-sort": drag?.id === id ? "dragged" : drag?.to?.beside === id ? drag.to.side : undefined,
    "data-sort-across": drag?.to?.beside === id && drag.to.across ? "" : undefined,
  });

  return { dragging: drag !== null, item, start };
}

/**
 * The handle of an entry (six dots): drag it, or press the arrow keys while it has the focus. The
 * app says the new place through a live region (`role="status"`).
 */
export function DragHandle({
  label,
  title,
  start,
  onUp,
  onDown,
  grid,
}: {
  /** What it moves, e.g. "Move Backup". */
  readonly label: string;
  /** How it works, e.g. "Drag, or press the arrow keys". */
  readonly title?: string;
  readonly start: (event: ReactPointerEvent<HTMLElement>) => void;
  /** One place up or down; left out at the ends. */
  readonly onUp?: (() => void) | undefined;
  readonly onDown?: (() => void) | undefined;
  /** In a grid the arrows to the sides move it too. */
  readonly grid?: boolean;
}) {
  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = grid && getComputedStyle(event.currentTarget).direction === "rtl";
    const up =
      event.key === "ArrowUp" || (grid && event.key === (rtl ? "ArrowRight" : "ArrowLeft"));
    const down =
      event.key === "ArrowDown" || (grid && event.key === (rtl ? "ArrowLeft" : "ArrowRight"));
    if (!up && !down) return;
    // At the ends too: the page does not scroll away under the handle.
    event.preventDefault();
    (up ? onUp : onDown)?.();
  };
  return (
    <button
      type="button"
      className="ba-drag-handle"
      aria-label={label}
      title={title}
      onPointerDown={start}
      onKeyDown={key}
    >
      <Icon name="grip-vertical" />
    </button>
  );
}
