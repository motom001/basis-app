/**
 * One marker for "not signed in" (#183). Every JSON route of the package that answers 401 because there is no
 * session adds the header `X-Sign-In` with the path of the sign-in page. The browser side (`signInFetch` of
 * `@basis-app/ui`) sees it and goes to that page with the current address as `next`, instead of showing a raw
 * error. A 401 without the header (a wrong password, a refused API key, a bearer token for MCP) stays an error
 * of that request.
 */
export const SIGN_IN_HEADER = "X-Sign-In";

/** Where the sign-in page is (`pageRoutes`). */
export const SIGN_IN_PATH = "/signin";

/** The marker as headers when `status` is 401, else none. */
export function signInHeaders(status: number, path = SIGN_IN_PATH): Record<string, string> {
  return status === 401 ? { [SIGN_IN_HEADER]: path } : {};
}

/**
 * For an app's own pages: the 303 to the sign-in page that comes back to this address afterwards. Use it
 * when `sessionOf(...)` finds nobody on a page request (an HTML page, not a JSON route).
 */
export function signInRedirect(request: Request, path = SIGN_IN_PATH): Response {
  const url = new URL(request.url);
  const next = `${url.pathname}${url.search}`;
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${path}?next=${encodeURIComponent(next)}`,
      "Cache-Control": "no-store",
    },
  });
}
