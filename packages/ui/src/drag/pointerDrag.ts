import type { PointerEvent as ReactPointerEvent } from "react";

/** How far the pointer moves before a press becomes a drag, and how near the edge the page scrolls. */
const START = 5;
const EDGE = 56;
const STEP = 12;

/** The nearest box around `element` that scrolls, else the page. */
function scroller(element: Element | null): Element | null {
  for (let node = element; node && node !== document.body; node = node.parentElement) {
    const flow = getComputedStyle(node).overflowY;
    if ((flow === "auto" || flow === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return document.scrollingElement;
}

export interface PointerDragOptions<T> {
  /** The page or the box around this element scrolls while the pointer is near its edge. */
  readonly within: Element;
  /** Where the dragged thing would land; `null` where it may not go. */
  readonly target: (x: number, y: number) => T | null;
  readonly same: (a: T | null, b: T | null) => boolean;
  /** Called at the start and whenever the target changes. */
  readonly onMove: (to: T | null) => void;
  /** Called once at the end; `to` is `null` when nothing was dropped (Escape, no target). */
  readonly onEnd: (to: T | null) => void;
}

/**
 * One drag with mouse, pen or finger. Pointer events instead of HTML drag and drop, which does not
 * know fingers. Escape gives up. Returns the way to stop it, e.g. when the component goes away.
 */
export function startPointerDrag<T>(
  event: ReactPointerEvent<HTMLElement>,
  { within, target, same, onMove, onEnd }: PointerDragOptions<T>,
): () => void {
  // No text selection while dragging.
  event.preventDefault();
  const pointer = event.pointerId;
  const origin = { x: event.clientX, y: event.clientY };
  let at = origin;
  let dragging = false;
  let now: T | null = null;
  let frame = 0;

  const update = () => {
    const to = target(at.x, at.y);
    if (dragging && same(now, to)) return;
    dragging = true;
    now = to;
    onMove(to);
  };
  const scroll = () => {
    const area = scroller(within);
    if (dragging && area) {
      const box =
        area === document.scrollingElement
          ? { top: 0, bottom: window.innerHeight }
          : area.getBoundingClientRect();
      const by = at.y < box.top + EDGE ? -STEP : at.y > box.bottom - EDGE ? STEP : 0;
      if (by !== 0) {
        area.scrollTop += by;
        update();
      }
    }
    frame = requestAnimationFrame(scroll);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    at = { x: e.clientX, y: e.clientY };
    if (!dragging && Math.hypot(at.x - origin.x, at.y - origin.y) < START) return;
    update();
  };
  const end = (to: T | null) => {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", esc, true);
    onEnd(to);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointer) end(now);
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === pointer) end(null);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    end(null);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", esc, true);
  frame = requestAnimationFrame(scroll);
  return () => {
    end(null);
  };
}
