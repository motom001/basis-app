/**
 * Tours and tips in the browser (#60, #61): one shared state for the tip of the day, the page of
 * all tours and tips and the tour player. From Ablago (motom001/dms), path web/src/entdecken/stand.ts.
 * The server filters by person; here we only show and remember what the person does.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { DiscoverState, ShownTip, ShownTour, TipAction } from "./discover.js";
import { browserFetch } from "../web/fetch.js";

/** The running tour; `trial`: "Try" from the Workbench, unsaved, nothing is remembered. */
export interface Running {
  readonly tour: ShownTour;
  /** Started by itself (first visit): then "Later" is offered. */
  readonly byItself: boolean;
  readonly trial: boolean;
}

export interface DiscoverOptions {
  /** Default "/api/discover". */
  readonly own?: string;
  readonly fetcher?: typeof fetch;
  /** Opens a page of the app (the app's router); default a normal page load. */
  readonly navigate?: (path: string) => void;
  /** Where the manual is, for tips that point at a page of it, e.g. "/help". */
  readonly manualBase?: string;
}

export interface Discover {
  state(): DiscoverState | null;
  failed(): boolean;
  running(): Running | null;
  load(): Promise<void>;
  subscribe(listener: () => void): () => void;
  /** Starts a tour the person may see. */
  start(key: string, byItself?: boolean): void;
  /** Starts a tour that is not saved ("Try"). */
  trial(tour: ShownTour): void;
  /** The tour ends: seen, later, or without remembering (`null`). */
  end(state: "seen" | "later" | null): void;
  tip(key: string, action: TipAction): Promise<void>;
  setTipsOn(on: boolean): Promise<void>;
  /** "Show me": open the page and highlight the place, start the tour, or open the manual. */
  show(tip: Pick<ShownTip, "key" | "target" | "tour" | "manual">): Promise<void>;
  navigate(path: string): void;
}

export function createDiscover(options: DiscoverOptions = {}): Discover {
  const own = (options.own ?? "/api/discover").replace(/\/$/u, "");
  const fetcher = options.fetcher ?? browserFetch;
  const navigate =
    options.navigate ??
    ((path: string) => {
      if (typeof window !== "undefined" && window.location.pathname !== path)
        window.location.assign(path);
    });
  let state: DiscoverState | null = null;
  let failed = false;
  let running: Running | null = null;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const l of [...listeners]) l();
  };
  const send = (path: string, method: string, body?: unknown) =>
    fetcher(`${own}${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  const discover: Discover = {
    state: () => state,
    failed: () => failed,
    running: () => running,
    load() {
      loading ??= (async () => {
        try {
          const response = await send("", "GET");
          if (!response.ok) throw new Error(String(response.status));
          state = (await response.json()) as DiscoverState;
          failed = false;
        } catch {
          failed = true;
        } finally {
          loading = null;
          tell();
        }
      })();
      return loading;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(key, byItself = false) {
      const tour = state?.tours.find((t) => t.key === key);
      if (!tour) {
        console.debug(`Tour "${key}" is not there for this person.`);
        return;
      }
      running = { tour, byItself, trial: false };
      tell();
    },
    trial(tour) {
      running = { tour, byItself: false, trial: true };
      tell();
    },
    end(how) {
      const was = running;
      running = null;
      tell();
      if (was && how && !was.trial)
        void send(`/tours/${encodeURIComponent(was.tour.key)}`, "POST", { state: how })
          .catch(() => undefined)
          .then(() => discover.load());
    },
    async tip(key, action) {
      try {
        await send(`/tips/${encodeURIComponent(key)}`, "POST", { action });
      } catch {
        // Only a note: the page goes on.
      }
      if (action !== "shown") await discover.load();
    },
    async setTipsOn(on) {
      const response = await send("/settings", "PUT", { tipsOn: on });
      if (!response.ok) throw new Error(String(response.status));
      await discover.load();
    },
    async show(tip) {
      if (tip.manual) {
        const base = (options.manualBase ?? "").replace(/\/$/u, "");
        window.open(`${base}${tip.manual}`, "_blank", "noopener");
        return;
      }
      if (tip.tour) {
        discover.start(tip.tour);
        return;
      }
      if (!tip.target) return;
      discover.navigate(tip.target.page);
      const found = await waitForAnchor([tip.target.anchor]);
      if (!found) {
        console.debug(`Tip "${tip.key}": anchor "${tip.target.anchor}" is not visible here.`);
        return;
      }
      highlight(found.element);
    },
    navigate,
  };
  return discover;
}

/** The state for components; loads the first time. `fresh`: load again on appearing. */
export function useDiscover(
  discover: Discover,
  fresh = false,
): { state: DiscoverState | null; failed: boolean } {
  const state = useSyncExternalStore(discover.subscribe, discover.state, discover.state);
  const failed = useSyncExternalStore(discover.subscribe, discover.failed, discover.failed);
  useEffect(() => {
    if (fresh || !discover.state()) void discover.load();
  }, [discover, fresh]);
  return { state, failed };
}

export const useRunning = (discover: Discover) =>
  useSyncExternalStore(discover.subscribe, discover.running, discover.running);

/* ---------- Anchors ---------- */

/** The attribute that marks an anchor point in the page. */
export const ANCHOR_ATTRIBUTE = "data-anchor";

/** Props for an element that is an anchor point: `<div {...anchor("backup.plan")}>`. */
export const anchor = (name: string) => ({ [ANCHOR_ATTRIBUTE]: name });

/** A visible element with this anchor, else `null`. */
export function findAnchor(name: string): HTMLElement | null {
  const escaped =
    typeof CSS !== "undefined" && CSS.escape ? CSS.escape(name) : name.replace(/["\\]/gu, "\\$&");
  for (const el of document.querySelectorAll<HTMLElement>(`[${ANCHOR_ATTRIBUTE}="${escaped}"]`)) {
    if (el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

/**
 * A tour or tip looks for these anchors. Pages that show a place only after switching (a tab, a
 * closed section) listen and switch. Nothing is remembered.
 */
export const ANCHOR_WANTED = "basis-app:anchor-wanted";
export function onAnchorWanted(f: (anchors: readonly string[]) => void): () => void {
  const h = (e: Event) => {
    f((e as CustomEvent<readonly string[]>).detail);
  };
  window.addEventListener(ANCHOR_WANTED, h);
  return () => {
    window.removeEventListener(ANCHOR_WANTED, h);
  };
}

/** Waits up to `ms` until one of the anchors is visible; the first visible one in list order. */
export async function waitForAnchor(
  anchors: readonly string[],
  ms = 2500,
): Promise<{ anchor: string; element: HTMLElement } | null> {
  const until = Date.now() + ms;
  for (;;) {
    for (const a of anchors) {
      const element = findAnchor(a);
      if (element) return { anchor: a, element };
    }
    window.dispatchEvent(new CustomEvent<readonly string[]>(ANCHOR_WANTED, { detail: anchors }));
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}

export const lessMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Brings the place into view and frames it for a moment (quiet: a frame, no movement). */
export function highlight(element: HTMLElement) {
  element.scrollIntoView?.({ block: "center", behavior: lessMotion() ? "auto" : "smooth" });
  element.classList.add("ba-discover-highlight");
  setTimeout(() => element.classList.remove("ba-discover-highlight"), 4000);
}
