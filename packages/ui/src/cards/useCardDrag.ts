import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { startPointerDrag } from "../drag/pointerDrag.js";
import type { CardPlace } from "./model.js";

export interface CardDrag {
  readonly from: CardPlace;
  /** Where the card would land, counted without it; null where it may not go. */
  readonly to: CardPlace | null;
}

const samePlace = (a: CardPlace | null, b: CardPlace | null) =>
  a === b || (a !== null && b !== null && a.lane === b.lane && a.index === b.index);

/** Position among the cards of a lane, counted without the dragged one. */
export function dropIndex(
  boxes: readonly { readonly top: number; readonly height: number }[],
  y: number,
): number {
  const next = boxes.findIndex((box) => y < box.top + box.height / 2);
  return next < 0 ? boxes.length : next;
}

/**
 * Dragging with mouse, pen or finger, from the symbol of a card. Lanes carry `data-lane`, their cards `data-card`.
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
    const target = (x: number, y: number): CardPlace | null => {
      const under = document.elementFromPoint(x, y);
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
      return { lane: id, index: dropIndex(boxes, y) };
    };
    stop.current = startPointerDrag(event, {
      within: flow,
      target,
      same: samePlace,
      onMove: (to) => {
        setDrag({ from, to });
      },
      onEnd: (to) => {
        stop.current = null;
        setDrag(null);
        if (to && !samePlace(to, from)) latest.current.onDrop(from, to);
      },
    });
  };

  return { drag, start };
}
