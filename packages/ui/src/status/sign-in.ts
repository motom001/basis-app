/**
 * Signed out while a page is open (#183): the server marks every "not signed in" answer with status 401 and
 * the header `X-Sign-In: <path of the sign-in page>` (`@basis-app/server`). `signInFetch` sees that marker on
 * any request of the page and goes to the sign-in page with the current address as `next`; after signing in
 * the person is back where they were. Every other answer passes through unchanged.
 *
 * Where the window `ConfirmIdentity` is mounted (#866), the person signs in there instead and the page stays.
 *
 * It does not touch outages: no connection, 502/503/504 and the start page stay with `watchedFetch` and the
 * connection bar (#153), so being offline never looks like being signed out. Use both:
 *
 *   const api = signInFetch(watchedFetch(reachability));
 *
 * Only the logic is here; where to go and how comes from outside (testable without a browser).
 */
import { confirmingFetch, identitySettled } from "../identity/identity.js";
import { SIGN_IN_HEADER } from "./sign-in-header.js";

export { SIGN_IN_HEADER };

export interface SignInFetchOptions {
  /** The sign-in page when the server's pages are mounted under a path (#160), e.g. `/auth/signin`. */
  signInPath?: string;
  /** The current address (path, query and hash); default `location`. */
  here?: () => string;
  /** Leaves the page; default `location.assign`. */
  go?: (url: string) => void;
  /** Called once before leaving, e.g. to keep a draft. */
  onSignedOut?: (signInUrl: string) => void;
}

/** The sign-in path of a "not signed in" answer, or null for any other answer. */
export function signInTarget(response: Response): string | null {
  if (response.status !== 401) return null;
  const path = response.headers.get(SIGN_IN_HEADER);
  // Only a path on this site: never follow a marker to another site.
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\"))
    return null;
  return path;
}

/** Where to go: the sign-in page with `next`, unless we are on it already. */
export function signInUrl(path: string, here: string): string | null {
  const current = here.split(/[?#]/u)[0];
  if (current === path) return null;
  return `${path}?next=${encodeURIComponent(here)}`;
}

/**
 * A `fetch` that goes to the sign-in page on the server's "not signed in" marker. It leaves only once, however
 * many requests answer at the same time; the answer is still returned, so the caller's code ends normally.
 */
export function signInFetch(
  base: typeof fetch = globalThis.fetch.bind(globalThis),
  options: SignInFetchOptions = {},
): typeof fetch {
  const here = options.here ?? (() => `${location.pathname}${location.search}${location.hash}`);
  const go = options.go ?? ((url: string) => location.assign(url));
  let leaving = false;
  const asking = confirmingFetch(base);
  return async (input, init) => {
    const response = await asking(input, init);
    // Asked in the window: also whoever closed it stays on the page.
    if (identitySettled(response)) return response;
    const marked = signInTarget(response);
    const path = marked && (options.signInPath ?? marked);
    if (path && !leaving) {
      const url = signInUrl(path, here());
      if (url) {
        leaving = true;
        options.onSignedOut?.(url);
        go(url);
      }
    }
    return response;
  };
}
