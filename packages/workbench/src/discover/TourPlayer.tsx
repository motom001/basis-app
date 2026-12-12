import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Button } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { ShownStep, ShownTour } from "./discover.js";
import { findAnchor, lessMotion, useRunning, waitForAnchor, type Discover } from "./state.js";

/**
 * The tour player (#60): shows step by step places in the real app. From Ablago (motom001/dms),
 * paths web/src/entdecken/Rundgang.tsx and licht.ts.
 *
 * - A modal `<dialog>`: the page below cannot be used meanwhile, so nothing breaks by accident.
 *   Tab stays in the dialog, Esc ends the tour ("Later" when it started by itself), and the focus
 *   goes back where it was.
 * - A step's target is an anchor (`data-anchor`). A frame lights it up, the rest is dimmed. For
 *   screen readers every step says in words where the place is (`place`).
 * - A step whose target is not there (hidden on the phone, no right to the page) falls away
 *   quietly; when nothing is left the tour does not start.
 * - "Reduce motion" makes everything jump without transitions.
 * - A tour that opens a page first (`open`) goes there before the first step.
 *
 * The app mounts it once, beside its pages: `<TourPlayer discover={discover} texts={texts} />`.
 */
export interface TourPlayerProps {
  readonly discover: Discover;
  readonly texts: Texts;
  /** Narrow screens up to this width get the card across the bottom. */
  readonly narrowUpTo?: number;
}

export function TourPlayer({ discover, texts, narrowUpTo = 767 }: TourPlayerProps) {
  const running = useRunning(discover);
  if (!running) return null;
  return (
    <Guide
      key={`${running.tour.key}:${running.trial ? "trial" : ""}`}
      discover={discover}
      texts={texts}
      tour={running.tour}
      byItself={running.byItself}
      trial={running.trial}
      narrowUpTo={narrowUpTo}
    />
  );
}

interface Target {
  readonly step: ShownStep;
  readonly anchor: string | null;
}

/** Rim around the target and smallest size of the light: a small target is found at once. */
const RIM = 12;
const SMALLEST = 64;

/** Where the light goes: the target plus a rim, at least 64 × 64 px, round around small targets. */
export function lightFor(r: { left: number; top: number; width: number; height: number }): {
  style: CSSProperties;
  small: boolean;
} {
  const small = r.height <= 48 && r.width <= 280;
  let w = Math.max(r.width + RIM * 2, SMALLEST);
  let h = Math.max(r.height + RIM * 2, SMALLEST);
  if (small && r.width <= 48) w = h = Math.max(w, h);
  return {
    style: {
      left: r.left + r.width / 2 - w / 2,
      top: r.top + r.height / 2 - h / 2,
      width: w,
      height: h,
    },
    small,
  };
}

const BOTTOM = 24;

/**
 * Where the card stands: always at the same place (bottom centre), only the light moves. When the
 * target lies under the card anyway, the card stands right above it (or at the top).
 */
function cardPlace(r: DOMRect | null, narrow: boolean, height: number): CSSProperties {
  const width = Math.min(440, innerWidth - 32);
  const across: CSSProperties = narrow ? {} : { left: Math.max(16, (innerWidth - width) / 2) };
  const top = innerHeight - BOTTOM - height - 8;
  const fitsAbove = !!r && r.height <= top - 16;
  const left = (across.left as number | undefined) ?? 0;
  const covered =
    fitsAbove &&
    r.top < innerHeight - BOTTOM &&
    r.bottom > top &&
    (narrow || (r.right > left && r.left < left + width));
  if (!covered) return { ...across, bottom: BOTTOM };
  const above = innerHeight - r.top + 8;
  return innerHeight - above - height >= 16 ? { ...across, bottom: above } : { ...across, top: 16 };
}

/** Steps whose target is visible (or that have none); `null` when none is left. */
async function visibleSteps(tour: ShownTour): Promise<Target[] | null> {
  const list: Target[] = [];
  for (const step of tour.steps) {
    if (!step.target.length) {
      list.push({ step, anchor: null });
      continue;
    }
    const found = await waitForAnchor(step.target, list.length ? 600 : 2500);
    if (found) list.push({ step, anchor: found.anchor });
    else
      console.debug(
        `Tour "${tour.key}": step "${step.key}" left out, no target visible (${step.target.join(", ")}).`,
      );
  }
  return list.length ? list : null;
}

/** "Try" runs in a window of its own beside the editor: at the end it closes. */
const inOwnWindow = (trial: boolean) =>
  trial && typeof window !== "undefined" && !!window.opener && !window.opener.closed;

function Guide({
  discover,
  texts,
  tour,
  byItself,
  trial,
  narrowUpTo,
}: {
  discover: Discover;
  texts: Texts;
  tour: ShownTour;
  byItself: boolean;
  trial: boolean;
  narrowUpTo: number;
}) {
  const t = texts.t;
  const ref = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(
    typeof document === "undefined" ? null : document.activeElement,
  );
  const id = useId();
  const isNarrow = () => typeof innerWidth === "number" && innerWidth <= narrowUpTo;
  const [narrow, setNarrow] = useState(isNarrow);
  const [steps, setSteps] = useState<Target[] | null>(null);
  const [nr, setNr] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Open the page first, then see which targets are there.
  useEffect(() => {
    let gone = false;
    void (async () => {
      if (tour.open) discover.navigate(tour.open);
      const list = await visibleSteps(tour);
      if (gone) return;
      if (!list) discover.end(null);
      else setSteps(list);
    })();
    return () => {
      gone = true;
    };
  }, [discover, tour]);

  // Open the dialog; on closing give the focus back.
  useEffect(() => {
    if (!steps) return;
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
    d?.querySelector<HTMLButtonElement>(".ba-tour__main .ba-button--primary")?.focus();
    const back = before.current;
    return () => {
      d?.close?.();
      setTimeout(() => {
        if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
      }, 0);
    };
  }, [steps]);

  const current = steps?.[nr];
  const measure = useCallback(() => {
    const el = current?.anchor ? findAnchor(current.anchor) : null;
    setRect(el ? el.getBoundingClientRect() : null);
    setNarrow(isNarrow());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- narrowUpTo is fixed for a tour
  }, [current]);
  useLayoutEffect(() => {
    const el = current?.anchor ? findAnchor(current.anchor) : null;
    el?.scrollIntoView?.({ block: "center", behavior: lessMotion() ? "auto" : "smooth" });
    measure();
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    addEventListener("resize", again);
    addEventListener("scroll", again, true);
    const late = setTimeout(measure, 450);
    return () => {
      removeEventListener("resize", again);
      removeEventListener("scroll", again, true);
      cancelAnimationFrame(frame);
      clearTimeout(late);
    };
  }, [current, measure]);

  if (!steps || !current) return null;
  const last = nr === steps.length - 1;
  const ownWindow = inOwnWindow(trial);
  const end = (how: "seen" | "later") => {
    discover.end(how);
    if (ownWindow) window.close();
  };
  const next = () => {
    if (last) end("seen");
    else setNr(nr + 1);
  };

  // Tab stays in the dialog (also in browsers that let the focus out of a modal dialog).
  const key = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Tab") return;
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []),
    ];
    const first = buttons[0];
    const final = buttons[buttons.length - 1];
    if (!first || !final) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      final.focus();
    } else if (!e.shiftKey && document.activeElement === final) {
      e.preventDefault();
      first.focus();
    }
  };

  const light = rect ? lightFor(rect) : undefined;
  const place = cardPlace(rect, narrow, card.current?.offsetHeight ?? 240);
  const step = current.step;

  return (
    <dialog
      ref={ref}
      className={`ba-tour${rect ? " ba-tour--target" : ""}${narrow ? " ba-tour--narrow" : ""}`}
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-x`}
      onCancel={(e) => {
        e.preventDefault();
        end(byItself ? "later" : "seen");
      }}
      onKeyDown={key}
    >
      {light && (
        <div
          className={`ba-tour__light${light.small ? " ba-tour__light--small" : ""}`}
          style={light.style}
          aria-hidden="true"
        >
          <span key={nr} className="ba-tour__pulse" />
        </div>
      )}
      <div ref={card} className="ba-tour__card" style={place}>
        <p className="ba-tour__head">
          <span>{t("workbench.discover.player.tour", { title: tour.title })}</span>
          <span>{t("workbench.discover.player.step", { nr: nr + 1, count: steps.length })}</span>
        </p>
        <div className="ba-tour__body" aria-live="polite">
          <h2 id={`${id}-t`} className="ba-tour__title">
            {step.title}
          </h2>
          <div id={`${id}-x`}>
            <p>{step.text}</p>
            {step.place && (
              <p className={light?.small ? "ba-tour__place" : "ba-discover-sr"}>{step.place}</p>
            )}
            {last && tour.end && <p className="ba-tour__end">{tour.end}</p>}
          </div>
        </div>
        <div className="ba-tour__buttons">
          <div className="ba-tour__aside">
            {byItself && (
              <Button
                onClick={() => end("later")}
                title={t("workbench.discover.player.later.title")}
              >
                {t("workbench.discover.player.later")}
              </Button>
            )}
            {!last && (
              <Button onClick={() => end("seen")} title={t("workbench.discover.player.skip.title")}>
                {t("workbench.discover.player.skip")}
              </Button>
            )}
          </div>
          <div className="ba-tour__main">
            {nr > 0 && (
              <Button
                onClick={() => {
                  setNr(nr - 1);
                }}
              >
                {t("workbench.discover.player.back")}
              </Button>
            )}
            <Button kind="primary" onClick={next}>
              {!last
                ? t("workbench.discover.player.next")
                : ownWindow
                  ? t("workbench.discover.player.done-trial")
                  : t("workbench.discover.player.done")}
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
