import { useEffect, useId, useRef, useState } from "react";
import { Button, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { ShownTip, ShownTour } from "./discover.js";
import { useDiscover, type Discover } from "./state.js";

/**
 * Tip of the day (#61): one sentence on what else the app can do, with "Show me", "Next tip" and
 * "Hide this tip". From Ablago (motom001/dms), path web/src/begleiter/Tipps.tsx. Once the card
 * shows the tip of the day it counts as shown. Nothing shows when the person turned tips off.
 */
export interface TipOfTheDayProps {
  readonly discover: Discover;
  readonly texts: Texts;
  /** The page with all tours and tips. */
  readonly allHref?: string;
  /** Before "Show me" acts, e.g. close the menu the card stands in. */
  readonly onShow?: () => void;
}

const canShow = (x: ShownTip) => !!(x.target || x.tour || x.manual);

export function TipOfTheDay({ discover, texts, allHref, onShow }: TipOfTheDayProps) {
  const t = texts.t;
  const { state } = useDiscover(discover);
  const list = (state?.tips ?? []).filter((x) => !x.hidden);
  const today = state?.tip ? list.find((x) => x.key === state.tip?.key) : undefined;
  const row = today ? [today, ...list.filter((x) => x !== today)] : list;
  const [nr, setNr] = useState(0);
  const tip: ShownTip | undefined = row[nr % Math.max(1, row.length)];
  const ofToday = !!today && tip === today;
  const told = useRef<string | null>(null);
  // The card may stand twice on a page (overview and assistant): its title needs its own id.
  const titleId = useId();
  useEffect(() => {
    if (!tip || !ofToday || state?.tip?.seen || told.current === tip.key) return;
    told.current = tip.key;
    void discover.tip(tip.key, "shown");
  }, [discover, tip, ofToday, state?.tip?.seen]);

  if (!state || !state.tipsOn || !tip) return null;
  const more = ofToday ? (state.tip?.more ?? 0) : 0;
  return (
    <section className="ba-tip" aria-labelledby={titleId} data-anchor="discover.tip">
      <h2 id={titleId} className="ba-tip__title">
        {ofToday ? t("workbench.discover.tip.of-the-day") : t("workbench.discover.tip.tip")}
      </h2>
      <p className="ba-tip__text">
        {tip.isNew
          ? more
            ? t("workbench.discover.tip.new-more", { text: tip.text, count: more })
            : t("workbench.discover.tip.new", { text: tip.text })
          : tip.text}
      </p>
      <div className="ba-tip__buttons">
        {canShow(tip) && (
          <Button
            small
            onClick={() => {
              onShow?.();
              if (ofToday) void discover.tip(tip.key, "done");
              void discover.show(tip);
            }}
          >
            {t("workbench.discover.tip.show")}
          </Button>
        )}
        {row.length > 1 && (
          <Button
            small
            onClick={() => {
              setNr(nr + 1);
            }}
          >
            {t("workbench.discover.tip.next")}
          </Button>
        )}
        <Button
          small
          kind="link"
          onClick={() => {
            void discover.tip(tip.key, "hide");
          }}
        >
          {t("workbench.discover.tip.hide")}
        </Button>
        {allHref && (
          <a className="ba-tip__all" href={allHref}>
            {t("workbench.discover.tip.all")}
          </a>
        )}
      </div>
    </section>
  );
}

/**
 * The page "Discover" (#60, #61): every tour the person may take, to start by hand, and every tip,
 * grouped by area, each to show or to hide; on top the switch for the tip of the day.
 */
export interface DiscoverPageProps {
  readonly discover: Discover;
  readonly texts: Texts;
  /** Name of a tip's area (e.g. a Workbench area); default the area's key. */
  readonly areaName?: (area: string) => string;
}

export function DiscoverPage({ discover, texts, areaName = (a) => a }: DiscoverPageProps) {
  const t = texts.t;
  const { state, failed } = useDiscover(discover, true);
  const [busy, setBusy] = useState(false);
  if (failed && !state) return <Notice tone="bad">{t("workbench.discover.failed")}</Notice>;
  if (!state) return <p className="ba-discover__quiet">{t("workbench.discover.loading")}</p>;
  const groups = new Map<string, ShownTip[]>();
  for (const tip of state.tips) {
    const area = tip.area ?? "";
    groups.set(area, [...(groups.get(area) ?? []), tip]);
  }
  return (
    <div className="ba-discover">
      <h1 className="ba-discover__h1">{t("workbench.discover.title")}</h1>
      <p className="ba-discover__lead">{t("workbench.discover.lead")}</p>
      <label className="ba-discover__switch">
        <input
          type="checkbox"
          checked={state.tipsOn}
          disabled={busy}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            setBusy(true);
            void discover.setTipsOn(on).finally(() => {
              setBusy(false);
            });
          }}
        />{" "}
        {t("workbench.discover.tips-on")}
      </label>
      <h2 className="ba-discover__h2">{t("workbench.discover.tours")}</h2>
      {state.tours.length === 0 ? (
        <p className="ba-discover__quiet">{t("workbench.discover.no-tours")}</p>
      ) : (
        <ul className="ba-discover__tours">
          {state.tours.map((tour: ShownTour) => (
            <li key={tour.key}>
              <div>
                <strong>{tour.title}</strong>
                <p className="ba-discover__quiet">{tour.description}</p>
              </div>
              <Button
                small
                onClick={() => {
                  discover.start(tour.key);
                }}
              >
                {t("workbench.discover.take", { count: tour.steps.length })}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <h2 className="ba-discover__h2">{t("workbench.discover.tips")}</h2>
      {state.tips.length === 0 && (
        <p className="ba-discover__quiet">{t("workbench.discover.no-tips")}</p>
      )}
      {[...groups].map(([area, tips]) => (
        <section key={area} className="ba-discover__group">
          {area && <h3 className="ba-discover__h3">{areaName(area)}</h3>}
          <ul className="ba-discover__tips">
            {tips.map((tip) => (
              <li key={tip.key} className={tip.hidden ? "ba-discover__tip--hidden" : undefined}>
                {canShow(tip) ? (
                  <button
                    type="button"
                    className="ba-discover__sentence"
                    onClick={() => {
                      void discover.show(tip);
                    }}
                  >
                    {tip.isNew ? t("workbench.discover.tip.new", { text: tip.text }) : tip.text}
                  </button>
                ) : (
                  <span>{tip.text}</span>
                )}{" "}
                <Button
                  small
                  kind="link"
                  onClick={() => {
                    void discover.tip(tip.key, tip.hidden ? "show" : "hide");
                  }}
                >
                  {tip.hidden
                    ? t("workbench.discover.tip.unhide")
                    : t("workbench.discover.tip.hide")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Starts the app's tours on the first visit of their page (`start: firstVisit`): call it with the
 * current path. A tour put off with "Later" waits for the next session of the browser.
 */
export function useFirstVisit(discover: Discover, path: string) {
  const { state } = useDiscover(discover);
  useEffect(() => {
    if (!state || discover.running()) return;
    const later = laterInSession();
    const due = state.firstVisit.find(
      (x) =>
        !later.includes(x.key) &&
        (path === x.page || path.startsWith(`${x.page.replace(/\/$/u, "")}/`)),
    );
    if (!due) return;
    // Once per session of the browser: "Later" waits for the next one, "Done" the server keeps.
    rememberLater(due.key);
    discover.start(due.key, true);
  }, [discover, state, path]);
}

const LATER = "basis-app:tours-later";
function laterInSession(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(LATER) ?? "[]") as string[];
  } catch {
    return [];
  }
}
function rememberLater(key: string) {
  try {
    sessionStorage.setItem(LATER, JSON.stringify([...new Set([...laterInSession(), key])]));
  } catch {
    // Without session storage the tour may come again on the next page load.
  }
}
