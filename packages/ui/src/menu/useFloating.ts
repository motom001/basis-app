import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { placeOf } from "./place.js";

/**
 * Keeps an open box (the first child of `layer`) at its button: over everything, whatever it stands in (the
 * browser's top layer, where it has one), below the button or above, and again when something scrolls. On a
 * phone the stylesheet makes it a sheet at the bottom edge.
 */
export function useFloating(
  layer: RefObject<HTMLElement | null>,
  anchor: () => HTMLElement | null,
  align: "start" | "end",
  /** At this point of the window instead. */
  at?: { readonly x: number; readonly y: number },
  /** Changes when the box gets another size. */
  size?: unknown,
) {
  const latest = useRef(anchor);
  latest.current = anchor;
  const place = useRef(() => {});
  useLayoutEffect(() => {
    const own = layer.current;
    if (!own) return;
    if (typeof own.showPopover === "function") {
      own.setAttribute("popover", "manual");
      own.showPopover();
    }
    const box = own.firstElementChild as HTMLElement;
    place.current = () => {
      const button = latest.current();
      if (!button || window.matchMedia?.("(max-width: 600px)").matches) {
        box.removeAttribute("style");
        return;
      }
      const scrolled = box.scrollTop;
      Object.assign(box.style, { top: "0", left: "0", maxHeight: "none" });
      const free = box.getBoundingClientRect();
      const spot = placeOf(
        at ? { top: at.y, bottom: at.y, left: at.x, right: at.x } : button.getBoundingClientRect(),
        free,
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        at ? "start" : align,
      );
      box.style.top = `${String(spot.top - free.top)}px`;
      box.style.left = `${String(spot.left - free.left)}px`;
      box.style.maxHeight = `${String(spot.maxHeight)}px`;
      box.scrollTop = scrolled;
    };
    const again = () => place.current();
    const scroll = (event: Event) => {
      if (!(event.target instanceof Node && own.contains(event.target))) again();
    };
    again();
    window.addEventListener("resize", again);
    document.addEventListener("scroll", scroll, true);
    return () => {
      window.removeEventListener("resize", again);
      document.removeEventListener("scroll", scroll, true);
      if (own.isConnected && own.hasAttribute("popover")) own.hidePopover();
    };
  }, [layer, align, at]);
  useLayoutEffect(() => place.current(), [size]);
}

/** Calls `close` when something outside the box and its button is pressed. */
export function useOutsidePress(
  layer: RefObject<HTMLElement | null>,
  anchor: () => HTMLElement | null,
  close: () => void,
) {
  const latest = useRef({ anchor, close });
  latest.current = { anchor, close };
  useEffect(() => {
    const press = (event: PointerEvent) => {
      const target = event.target as Node;
      if (latest.current.anchor()?.contains(target)) return;
      if (!layer.current?.firstElementChild?.contains(target)) latest.current.close();
    };
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, [layer]);
}
