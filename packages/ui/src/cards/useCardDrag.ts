import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { CardPlace } from "./model.js";

/** How far the pointer moves before a press becomes a drag, and how near the edge the page scrolls. */
const START = 5;
const EDGE = 56;
const STEP = 12;

export interface CardDrag {
  readonly from: CardPlace;
  /** Where the card would land, counted without it; null where it may not go. */
  readonly to: CardPlace | null;
}

const samePlace = (a: CardPlace | null, b: CardPlace | null) =>
  a === b || (a !== null && b !== null && a.lane === b.lane && a.index === b.index);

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

/** Position among the cards of a lane, counted without the dragged one. */
export function dropIndex(
  boxes: readonly { readonly top: number; readonly height: number }[],
  y: number,
): number {
  const next = boxes.findIndex((box) => y < box.top + box.height / 2);
  return next < 0 ? boxes.length : next;
}

/**
 * Dragging with mouse, pen or finger, from the symbol of a card. Pointer events instead of HTML
 * drag and drop, which does not know fingers. Lanes carry `data-lane`, their cards `data-card`.
 * Everything a drag can do is in the "…" menu too.
 */
export function useCardDrag({
  may,
  onDrop,
}: {
  readonly may: (from: CardPlace, lane: string) => boolean;
  readonly onDrop: (from: CardPlace, to: CardPlace) => void;
}) {
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ may, onDrop });
  latest.current = { may, onDrop };
  useEffect(() => () => stop.current?.(), []);

  const start = (event: ReactPointerEvent<HTMLElement>, from: CardPlace) => {
    if (event.button !== 0 || stop.current) return;
    const card = event.currentTarget.closest<HTMLElement>("[data-card]");
    const flow = event.currentTarget.closest<HTMLElement>(".ba-flow");
    if (!card || !flow) return;
    // No text selection while dragging.
    event.preventDefault();
    const pointer = event.pointerId;
    let at = { x: event.clientX, y: event.clientY };
    const origin = at;
    let now: CardDrag | null = null;
    let frame = 0;

    const target = (): CardPlace | null => {
      const under = document.elementFromPoint(at.x, at.y);
      const lane = under?.closest<HTMLElement>("[data-lane]");
      const id = lane?.dataset.lane;
      if (!lane || id === undefined || !flow.contains(lane) || card.contains(lane)) {
        // Over the dragged card itself: it stays where it is.
        return under && card.contains(under) ? from : null;
      }
      if (!latest.current.may(from, id)) return null;
      const boxes = [...lane.querySelectorAll<HTMLElement>("[data-card]")]
        .filter((other) => other !== card && other.closest("[data-lane]") === lane)
        .map((other) => other.getBoundingClientRect());
      return { lane: id, index: dropIndex(boxes, at.y) };
    };
    const update = () => {
      const to = target();
      if (now && samePlace(now.to, to)) return;
      now = { from, to };
      setDrag(now);
    };
    const scroll = () => {
      const area = scroller(flow);
      if (now && area) {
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
      if (!now && Math.hypot(at.x - origin.x, at.y - origin.y) < START) return;
      update();
    };
    const end = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", esc, true);
      stop.current = null;
      setDrag(null);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const to = now?.to ?? null;
      end();
      if (to && !samePlace(to, from)) latest.current.onDrop(from, to);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === pointer) end();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", esc, true);
    stop.current = end;
    frame = requestAnimationFrame(scroll);
  };

  return { drag, start };
}
