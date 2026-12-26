/**
 * Widths of the three-column frame, without any DOM: views on the left, a list in the middle and the
 * chosen item on the right. Taken from Ablago's `bereiche.tsx` (motom001/dms #23, #536), where these
 * rules have been in daily use.
 */

/** What is kept per place and person: both widths in px and which column is folded away. */
export interface ColumnsState {
  readonly left: number;
  readonly middle: number;
  readonly leftFolded: boolean;
  readonly rightFolded: boolean;
}

export const LIMITS = {
  /** Up to this window width (px) the columns stand one below the other, without grips. */
  narrowUpTo: 820,
  minLeft: 140,
  maxLeft: 420,
  minMiddle: 240,
  /** The chosen item always keeps at least this much room. */
  minRight: 320,
  /** Width of the tab a folded column leaves at the edge. */
  tab: 32,
  /** One arrow key press moves a grip by this much. */
  step: 20,
  /** One arrow key press with Shift. */
  bigStep: 80,
} as const;

/** The usual widths: a little narrower on a medium screen (up to 1100 px). */
export function defaults(windowWidth: number): ColumnsState {
  const medium = windowWidth <= 1100;
  return {
    left: medium ? 180 : 220,
    middle: medium ? 280 : 340,
    leftFolded: false,
    rightFolded: false,
  };
}

export interface Layout {
  /** Width of the left column (or of its tab when folded). */
  readonly left: number;
  /** Width of the middle column; 0 when there is none. */
  readonly middle: number;
  readonly rightFolded: boolean;
  /** The value for `grid-template-columns`. */
  readonly columns: string;
}

/**
 * The widths actually shown: the left column within its bounds, the middle never so wide that the
 * chosen item gets less than `minRight`.
 */
export function layout(
  state: ColumnsState,
  total: number,
  options: { readonly middle: boolean; readonly right: boolean },
): Layout {
  const left = state.leftFolded
    ? LIMITS.tab
    : Math.min(LIMITS.maxLeft, Math.max(LIMITS.minLeft, state.left));
  if (!options.middle || !options.right) {
    return { left, middle: 0, rightFolded: false, columns: `${String(left)}px minmax(0px, 1fr)` };
  }
  const middle = clampMiddle(state.middle, left, total);
  if (state.rightFolded) {
    return {
      left,
      middle,
      rightFolded: true,
      columns: `${String(left)}px minmax(0px, 1fr) ${String(LIMITS.tab)}px`,
    };
  }
  return {
    left,
    middle,
    rightFolded: false,
    columns: `${String(left)}px ${String(middle)}px minmax(0px, 1fr)`,
  };
}

/** The widest the middle may get, so that the chosen item keeps its minimum. */
export function maxMiddle(left: number, total: number): number {
  return Math.max(LIMITS.minMiddle, total - left - LIMITS.minRight);
}

export function clampLeft(px: number): number {
  return Math.min(LIMITS.maxLeft, Math.max(LIMITS.minLeft, Math.round(px)));
}

export function clampMiddle(px: number, left: number, total: number): number {
  return Math.max(LIMITS.minMiddle, Math.min(Math.round(px), maxMiddle(left, total)));
}

/** Reads a kept state; anything unreadable falls back to the defaults. */
export function readState(raw: string | null, fallback: ColumnsState): ColumnsState {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof ColumnsState, unknown>> | null;
    if (!parsed || typeof parsed !== "object") return fallback;
    return {
      left: typeof parsed.left === "number" ? parsed.left : fallback.left,
      middle: typeof parsed.middle === "number" ? parsed.middle : fallback.middle,
      leftFolded: typeof parsed.leftFolded === "boolean" ? parsed.leftFolded : fallback.leftFolded,
      rightFolded:
        typeof parsed.rightFolded === "boolean" ? parsed.rightFolded : fallback.rightFolded,
    };
  } catch {
    return fallback;
  }
}
