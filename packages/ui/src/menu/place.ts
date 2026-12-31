/**
 * Where an open list stands (after Ablago's menu): below its button when it fits there, else above; when it
 * fits nowhere, on the side with more room, and scrolls. Flush with one edge of the button, always inside
 * the window.
 */
export interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** Between button and list, and to the edge of the window. */
const GAP = 4;
const EDGE = 8;

export function placeOf(
  button: Box,
  list: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
  align: "start" | "end",
): { readonly top: number; readonly left: number; readonly maxHeight: number } {
  const below = view.height - button.bottom - GAP - EDGE;
  const above = button.top - GAP - EDGE;
  const up = list.height > below && above > below;
  const maxHeight = Math.max(0, up ? above : below);
  const top = up ? button.top - GAP - Math.min(list.height, maxHeight) : button.bottom + GAP;
  const start = button.left;
  const end = button.right - list.width;
  const inside = (left: number) => left >= EDGE && left + list.width <= view.width - EDGE;
  const [wish, other] = align === "start" ? [start, end] : [end, start];
  const free = Math.max(EDGE, Math.min(wish, view.width - EDGE - list.width));
  return { top, left: inside(wish) ? wish : inside(other) ? other : free, maxHeight };
}

/** Typed letters jump to the next label that starts with them; the same letter again walks on. -1: none. */
export function nextByLetters(labels: readonly string[], now: number, typed: string): number {
  const simple = (text: string) => text.trim().toLocaleLowerCase();
  const same = [...typed].every((letter) => letter === typed[0]);
  const wanted = simple(same ? typed.slice(0, 1) : typed);
  if (!wanted) return -1;
  const start = same ? now + 1 : Math.max(0, now);
  for (let i = 0; i < labels.length; i++) {
    const at = (start + i) % labels.length;
    if (simple(labels[at] ?? "").startsWith(wanted)) return at;
  }
  return -1;
}
