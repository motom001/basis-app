// From Ablago (motom001/dms), shared/src/veraltet.ts and web/src/veraltet.ts (#933).
import type { Reachability } from "./reachability.js";

/**
 * Stale page (#154): after an update an open window still runs the old page against the new
 * server. It shows by the version in `/api/status` (reachability.ts) and by a file of the page
 * that is gone: a lazily loaded script part or a stylesheet under `/assets/`.
 */

/** The page reloads itself at most this often: no loop if reloading does not help. */
export const RELOAD_GAP_MS = 60_000;
const LAST = "basis-app:reloaded-at";
/** A visible page asks for the status this often, also when nobody touches it. */
export const POLL_MS = 30_000;

/** May the page reload itself now? `last`: time of the last own reload, or null. */
export function mayReload(last: number | null, now: number): boolean {
  if (last === null || !Number.isFinite(last)) return true;
  // Clock set back: rather reload once than never again.
  if (last > now) return true;
  return now - last >= RELOAD_GAP_MS;
}

/** What is needed of the element of a load error (`<link>`, `<script>`). */
export interface LoadTarget {
  tagName?: string;
  rel?: string;
  href?: string;
  src?: string;
}

/**
 * Does a load error belong to a file of the page? Only stylesheets, scripts and preloaded modules
 * from the own server under `assetsPath`; images, previews and foreign content do not count.
 */
export function isPageFile(
  el: LoadTarget | null | undefined,
  origin: string,
  assetsPath = "/assets/",
): boolean {
  if (!el?.tagName) return false;
  const tag = el.tagName.toUpperCase();
  let address: string | undefined;
  if (tag === "LINK") {
    const rel = (el.rel ?? "").toLowerCase().split(/\s+/);
    if (!rel.includes("stylesheet") && !rel.includes("modulepreload") && !rel.includes("preload"))
      return false;
    address = el.href;
  } else if (tag === "SCRIPT") address = el.src;
  else return false;
  if (!address) return false;
  try {
    const u = new URL(address, origin);
    return u.origin === new URL(origin).origin && u.pathname.startsWith(assetsPath);
  } catch {
    return false;
  }
}

/**
 * Watches the page for missing files of an older version and tells the reachability, which then
 * shows "A new version is there". Also asks for the status every 30 seconds while the page is
 * visible, when the window comes back to the front and when the network returns, so a lost server
 * or a new version shows without a click. Returns a function that stops watching.
 */
export function watchPage(
  reachability: Reachability,
  options: {
    assetsPath?: string;
    target?: Window;
    /** Milliseconds between two looks while the page is visible; 0 turns them off. */
    pollMs?: number;
  } = {},
): () => void {
  const w = options.target ?? window;
  const onPreload = (e: Event) => {
    e.preventDefault();
    reachability.stale();
  };
  const onError = (e: Event) => {
    if (isPageFile(e.target as LoadTarget | null, w.location.origin, options.assetsPath))
      reachability.stale();
  };
  const wake = () => reachability.wake();
  const onVisible = () => {
    if (w.document.visibilityState === "visible") wake();
  };
  w.addEventListener("vite:preloadError", onPreload);
  // Load errors of elements do not bubble; they show only in the capture phase at the window.
  w.addEventListener("error", onError, true);
  w.addEventListener("focus", wake);
  w.addEventListener("online", wake);
  w.document.addEventListener("visibilitychange", onVisible);
  const pollMs = options.pollMs ?? POLL_MS;
  const poll =
    pollMs > 0
      ? w.setInterval(() => {
          // During an outage the reachability counts down to its own next try.
          if (w.document.visibilityState === "visible" && reachability.state.stage !== "down")
            void reachability.check();
        }, pollMs)
      : undefined;
  void reachability.check();
  return () => {
    w.clearInterval(poll);
    w.removeEventListener("vite:preloadError", onPreload);
    w.removeEventListener("error", onError, true);
    w.removeEventListener("focus", wake);
    w.removeEventListener("online", wake);
    w.document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Time of the last own reload; null when none (or sessionStorage is not usable). */
export function lastReload(): number | null {
  try {
    const v = sessionStorage.getItem(LAST);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

/**
 * Reloads the page without asking, at most once a minute; for pages where nothing gets lost.
 * Without sessionStorage a loop cannot be ruled out, so it does not reload. Returns whether it did.
 */
export function reloadOnce(reload: () => void = () => location.reload()): boolean {
  try {
    const now = Date.now();
    if (!mayReload(lastReload(), now)) return false;
    sessionStorage.setItem(LAST, String(now));
  } catch {
    return false;
  }
  reload();
  return true;
}
