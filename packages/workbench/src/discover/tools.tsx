import { useEffect, useState } from "react";
import { Button } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { ShownTour } from "./discover.js";
import { ANCHOR_ATTRIBUTE, highlight, waitForAnchor, type Discover } from "./state.js";

/**
 * Tools of the Workbench for tours and tips that run in a window of their own, so the unsaved file
 * stays in the editor (#60, #61). From Ablago (motom001/dms), path web/src/entdecken/werkzeuge.tsx.
 *
 * - **Try:** the editor puts the checked tour in the browser's storage for a moment and opens the
 *   app with `?tour-trial=1`; the new window starts it at once, for this person only.
 * - **Pick an anchor:** the app opens with `?anchor-pick=1` in a picking mode (for this window until
 *   it ends). Places with an anchor point light up under the pointer or the focus; a click or Enter
 *   picks one, Esc cancels. Places without an anchor cannot be picked, a click there uses the page
 *   as usual (to get to another page). The anchor goes back to the editor over a BroadcastChannel.
 * - **Try a tip:** the app opens the target's page with `?tip-trial=<anchor>` (highlights the place)
 *   or with `?tour-start=<key>` (starts the tour).
 *
 * The app mounts `<DiscoverTools discover={discover} texts={texts} />` once, beside the player.
 */
const TRIAL = "basis-app:tour-trial";
const CHANNEL = "basis-app:anchor-pick";
const MODE = "basis-app:anchor-pick";

const storage = {
  set(s: Storage | undefined, k: string, v: string) {
    try {
      s?.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  },
  get(s: Storage | undefined, k: string) {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
  drop(s: Storage | undefined, k: string) {
    try {
      s?.removeItem(k);
    } catch {
      // nothing kept
    }
  },
};
const local = () => (typeof localStorage === "undefined" ? undefined : localStorage);
const session = () => (typeof sessionStorage === "undefined" ? undefined : sessionStorage);

const withParameter = (path: string, name: string, value: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${name}=${encodeURIComponent(value)}`;

/** "Try": start the tour in a new window at `start` (or the page it opens). False when blocked. */
export function tryTour(tour: ShownTour, start = "/"): boolean {
  storage.set(local(), TRIAL, JSON.stringify(tour));
  const w = window.open(withParameter(tour.open ?? start, "tour-trial", "1"), "_blank");
  if (!w) storage.drop(local(), TRIAL);
  return !!w;
}

/** "Pick in the app": open the app in the picking mode. False when blocked. */
export function pickAnchor(start = "/"): boolean {
  return !!window.open(withParameter(start, "anchor-pick", "1"), "_blank");
}

/** Waits for the choice in the other window: the anchor, or `null` (cancelled). */
export function pickedAnchor(): Promise<string | null> {
  if (typeof BroadcastChannel === "undefined") return Promise.resolve(null);
  const channel = new BroadcastChannel(CHANNEL);
  return new Promise((done) => {
    channel.onmessage = (e: MessageEvent<{ anchor?: string }>) => {
      channel.close();
      done(typeof e.data.anchor === "string" ? e.data.anchor : null);
    };
  });
}

/** "Try" a tip: the page with the place highlighted, or the tour, in a new window. */
export function tryTip(
  target: { page: string; anchor: string } | { tour: string },
  start = "/",
): boolean {
  const url =
    "tour" in target
      ? withParameter(start, "tour-start", target.tour)
      : withParameter(target.page, "tip-trial", target.anchor);
  return !!window.open(url, "_blank");
}

function withoutParameter(name: string) {
  const u = new URL(window.location.href);
  u.searchParams.delete(name);
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
}

export interface DiscoverToolsProps {
  readonly discover: Discover;
  readonly texts: Texts;
}

export function DiscoverTools({ discover, texts }: DiscoverToolsProps) {
  const [picking, setPicking] = useState(() => storage.get(session(), MODE) === "1");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("tour-trial") === "1") {
      withoutParameter("tour-trial");
      const raw = storage.get(local(), TRIAL);
      storage.drop(local(), TRIAL);
      try {
        if (raw) discover.trial(JSON.parse(raw) as ShownTour);
      } catch {
        // nothing to try
      }
    }
    const anchor = q.get("tip-trial");
    if (anchor) {
      withoutParameter("tip-trial");
      void waitForAnchor([anchor]).then((found) => {
        if (found) highlight(found.element);
      });
    }
    const tour = q.get("tour-start");
    if (tour) {
      withoutParameter("tour-start");
      void discover.load().then(() => {
        discover.start(tour);
      });
    }
    if (q.get("anchor-pick") === "1") {
      withoutParameter("anchor-pick");
      storage.set(session(), MODE, "1");
      setPicking(true);
    }
  }, [discover]);
  if (!picking) return null;
  return (
    <AnchorPicker
      texts={texts}
      end={() => {
        storage.drop(session(), MODE);
        setPicking(false);
      }}
    />
  );
}

/** The innermost element with an anchor under the pointer or the focus. */
const withAnchor = (x: EventTarget | null) =>
  x instanceof Element ? x.closest<HTMLElement>(`[${ANCHOR_ATTRIBUTE}]`) : null;

function tell(anchor: string | null) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(anchor ? { anchor } : { cancelled: true });
  channel.close();
}

function AnchorPicker({ texts, end }: { texts: Texts; end(): void }) {
  const t = texts.t;
  const [target, setTarget] = useState<{ anchor: string; r: DOMRect } | null>(null);
  useEffect(() => {
    const done = (anchor: string | null) => {
      tell(anchor);
      end();
      window.close();
    };
    const show = (e: Event) => {
      const el = withAnchor(e.target);
      const name = el?.getAttribute(ANCHOR_ATTRIBUTE);
      setTarget(el && name ? { anchor: name, r: el.getBoundingClientRect() } : null);
    };
    const click = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.(".ba-anchor-pick__bar")) return;
      const name = withAnchor(e.target)?.getAttribute(ANCHOR_ATTRIBUTE);
      if (!name) return;
      e.preventDefault();
      e.stopPropagation();
      done(name);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        done(null);
        return;
      }
      if (e.key === "Enter" && !document.activeElement?.closest(".ba-anchor-pick__bar")) {
        const name = withAnchor(document.activeElement)?.getAttribute(ANCHOR_ATTRIBUTE);
        if (name) {
          e.preventDefault();
          e.stopPropagation();
          done(name);
        }
      }
    };
    document.addEventListener("mouseover", show, true);
    document.addEventListener("focusin", show, true);
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mouseover", show, true);
      document.removeEventListener("focusin", show, true);
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [end]);
  return (
    <>
      {target && (
        <div
          className="ba-anchor-pick__frame"
          aria-hidden="true"
          style={{
            left: target.r.left - 4,
            top: target.r.top - 4,
            width: target.r.width + 8,
            height: target.r.height + 8,
          }}
        />
      )}
      <div className="ba-anchor-pick__bar" role="status">
        <span>{t("workbench.discover.pick.bar")}</span>
        {target && <code>{target.anchor}</code>}
        <Button
          small
          onClick={() => {
            tell(null);
            end();
            window.close();
          }}
        >
          {t("workbench.discover.pick.cancel")}
        </Button>
      </div>
    </>
  );
}
