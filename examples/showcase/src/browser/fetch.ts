/**
 * The transport (#166): the pages of the Workbench call `fetch("/api/…")` as they would against a
 * server. Here those calls never leave the tab; they go to the showcase's server in the browser.
 * Every other address (GitHub, npm, endoflife.date for the update check) goes out as usual.
 */
export type Handler = (request: Request) => Promise<Response>;

export function isApi(url: URL, origin: string): boolean {
  return url.origin === origin && url.pathname.startsWith("/api/");
}

export function browserFetch(
  handler: Handler,
  real: typeof fetch,
  origin: string,
  languages: readonly string[] = [],
): typeof fetch {
  return async (input, init) => {
    const request = new Request(
      input instanceof Request ? input : new URL(String(input), origin),
      init,
    );
    const url = new URL(request.url);
    if (!isApi(url, origin)) return real(input, init);
    // A small pause, like a fast network, so loading states show for a moment.
    await new Promise((done) => setTimeout(done, 40));
    // What the browser would send along to a server: the person's languages.
    if (!request.headers.has("accept-language") && languages.length)
      request.headers.set("accept-language", languages.join(","));
    return handler(request);
  };
}

/** Puts the showcase's server behind `window.fetch`. */
export function installFetch(handler: Handler): void {
  const real = window.fetch.bind(window);
  window.fetch = browserFetch(handler, real, window.location.origin, navigator.languages);
}
