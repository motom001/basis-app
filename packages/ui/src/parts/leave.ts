/**
 * Asks before people leave a page with unsaved changes, also within the app, where the browser does not
 * ask by itself: a click on a link and the browser's back and forward buttons. Closing and reloading the
 * page stays with the browser's own question (`beforeunload`).
 *
 * The app's own steps after saving (`router.go(…)`) are never held up. A button that leads away calls
 * `mayLeave()` first.
 */
export interface LeaveGuard {
  /** Asks; true when what was entered may be lost. */
  readonly ask: () => boolean | Promise<boolean>;
  /** Something inside the form, to tell whether a window lies over it. */
  readonly place?: () => Element | null | undefined;
}

/**
 * On a link, or around several: they open over the page and take nothing away from it, such as
 * "My account". Without effect on a form inside.
 */
export const KEEPS_PAGE = "data-ba-keeps-page";

interface Held extends LeaveGuard {
  /** The address the form stands at. */
  readonly home: string;
}

/** The part of the Navigation API used here; not every browser has it. */
interface NavigateEventLike extends Event {
  readonly navigationType: string;
  readonly destination: {
    readonly url: string;
    readonly key: string;
    readonly sameDocument: boolean;
  };
}
interface NavigationLike extends EventTarget {
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
}

/** How long a yes holds until the page is gone. */
const AGREED_MS = 2000;

const held = new Set<Held>();
let asking: Promise<boolean> | undefined;
/** Until then nobody is asked again: the person said yes and is on the way. */
let agreedUntil = 0;

const addressOf = (url: URL | Location) => url.origin + url.pathname + url.search;
const navigationOf = (win: Window) => (win as { navigation?: NavigationLike }).navigation;

/** The person agreed and is leaving: the browser does not ask once more. */
export const isLeaving = (): boolean => Date.now() < agreedUntil;

/** Asks when something unsaved would be lost; true when there is nothing, or the person agrees. */
export function mayLeave(): Promise<boolean> {
  return leave([...held]);
}

function leave(guards: readonly Held[]): Promise<boolean> {
  if (!guards.length) return Promise.resolve(true);
  asking ??= (async () => {
    try {
      for (const guard of guards) if (!(await guard.ask())) return false;
      return true;
    } finally {
      asking = undefined;
    }
  })();
  return asking;
}

function onClick(event: MouseEvent): void {
  if (isLeaving() || event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download")) return;
  if (link.target && link.target !== "_self") return;
  // Another site, a mail address, a phone number: the browser asks where it leaves the page.
  const url = new URL(link.href);
  if (url.origin !== window.location.origin) return;
  const to = addressOf(url);
  if (to === addressOf(window.location)) return;
  const keeps = link.closest(`[${KEEPS_PAGE}]`);
  const lost = [...held].filter((guard) => {
    if (to === guard.home) return false;
    const place = guard.place?.();
    return !keeps || (place ? keeps.contains(place) : false);
  });
  if (!lost.length) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  void leave(lost).then((agreed) => {
    if (!agreed) return;
    agreedUntil = Date.now() + AGREED_MS;
    // The list the link stood in may have closed while the question was open.
    const again = link.isConnected
      ? link
      : document.body.appendChild(link.cloneNode() as HTMLElement);
    again.click();
    if (again !== link) again.remove();
  });
}

function onNavigate(event: Event): void {
  const { navigationType, destination } = event as NavigateEventLike;
  // Another document: the browser asks. Without a click or key before it, the browser lets nobody stop it.
  if (navigationType !== "traverse" || !destination.sameDocument || !event.cancelable) return;
  if (isLeaving()) return;
  const to = addressOf(new URL(destination.url));
  if (to === addressOf(window.location)) return;
  const over = [...document.querySelectorAll("dialog[open]")];
  const lost = [...held].filter((guard) => {
    if (to === guard.home) return false;
    const place = guard.place?.();
    // A window over the form: the step back closes the window, the form stays.
    return !place || over.every((dialog) => dialog.contains(place));
  });
  if (!lost.length && !asking) return;
  event.preventDefault();
  void leave(lost).then((agreed) => {
    if (!agreed) return;
    agreedUntil = Date.now() + AGREED_MS;
    const steps = navigationOf(window)?.traverseTo(destination.key);
    // The entry may be gone by now; then the page just stays.
    steps?.committed.catch(() => {});
    steps?.finished.catch(() => {});
  });
}

/** Watches over unsaved changes until the returned function is called. */
export function guardLeaving(guard: LeaveGuard): () => void {
  const entry: Held = { ...guard, home: addressOf(window.location) };
  if (!held.size) {
    // A yes counted for the form before this one.
    agreedUntil = 0;
    window.addEventListener("click", onClick, true);
    navigationOf(window)?.addEventListener("navigate", onNavigate);
  }
  held.add(entry);
  return () => {
    held.delete(entry);
    if (held.size) return;
    window.removeEventListener("click", onClick, true);
    navigationOf(window)?.removeEventListener("navigate", onNavigate);
  };
}
