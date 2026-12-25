/**
 * A small router for an app without one of its own. The Workbench and the app bar render plain links;
 * with this router a click on a link of the app changes the address without loading the page again.
 * From the showcase (#166), shared with the starter for new apps (#355).
 */
import { useSyncExternalStore } from "react";

export interface Where {
  readonly pathname: string;
  readonly search: string;
}

export interface Router {
  /** Path the app is served under, ending in "/". */
  readonly base: string;
  go(path: string, replace?: boolean): void;
  useLocation(): Where;
  /** Starts listening to clicks and the browser's back button; returns how to stop. */
  start(): () => void;
}

export interface RouterOptions {
  /** Path the app is served under; default "/". */
  readonly base?: string;
  /**
   * Is this path a page of the app in the browser? The others (sign-in, account pages of the server)
   * open as usual. Default: everything below `base` except `assets/`.
   */
  readonly owns?: (pathname: string) => boolean;
  /** Where a path leads that is no page, asked once at the start; default nowhere. */
  readonly startAt?: (pathname: string) => string | null;
  readonly win?: Window;
}

export function createRouter(options: RouterOptions = {}): Router {
  const { base = "/", startAt, win = window } = options;
  const owns = options.owns ?? ((path: string) => !path.startsWith(`${base}assets/`));
  const listeners = new Set<() => void>();
  let where: Where = { pathname: win.location.pathname, search: win.location.search };
  const tell = () => {
    where = { pathname: win.location.pathname, search: win.location.search };
    for (const l of listeners) l();
  };
  const ours = (url: URL) =>
    url.origin === win.location.origin && url.pathname.startsWith(base) && owns(url.pathname);
  const go = (path: string, replace = false) => {
    const url = new URL(path, win.location.href);
    if (url.pathname === where.pathname && url.search === where.search) return;
    if (replace) win.history.replaceState(null, "", url);
    else win.history.pushState(null, "", url);
    tell();
    if (!replace) win.scrollTo?.(0, 0);
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    base,
    go,
    useLocation: () =>
      useSyncExternalStore(
        subscribe,
        () => where,
        () => where,
      ),
    start() {
      const click = (event: MouseEvent) => {
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = (event.target as Element | null)?.closest?.("a[href]");
        if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download"))
          return;
        const url = new URL(link.href);
        if (!ours(url)) return;
        event.preventDefault();
        go(url.pathname + url.search + url.hash);
      };
      win.document.addEventListener("click", click);
      win.addEventListener("popstate", tell);
      const first = startAt?.(where.pathname);
      if (first) go(first, true);
      return () => {
        win.document.removeEventListener("click", click);
        win.removeEventListener("popstate", tell);
      };
    },
  };
}
