/**
 * A small router for the showcase (#166). The Workbench renders plain links; the app decides how
 * they open. Here a click on a link of the app changes the address without loading the page again,
 * so the "server" in the tab and what it keeps in memory (the log, reported errors) stay.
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

export function createRouter(base: string, win: Window = window): Router {
  const listeners = new Set<() => void>();
  let where: Where = { pathname: win.location.pathname, search: win.location.search };
  const tell = () => {
    where = { pathname: win.location.pathname, search: win.location.search };
    for (const l of listeners) l();
  };
  const ours = (url: URL) =>
    url.origin === win.location.origin &&
    url.pathname.startsWith(base) &&
    !url.pathname.startsWith(`${base}assets/`);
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
      // The work area (`rooms`, #181) and the Workbench; everything else leads into the Workbench.
      if (!where.pathname.startsWith(`${base}workbench`) && where.pathname !== `${base}rooms`)
        go(`${base}workbench`, true);
      return () => {
        win.document.removeEventListener("click", click);
        win.removeEventListener("popstate", tell);
      };
    },
  };
}
