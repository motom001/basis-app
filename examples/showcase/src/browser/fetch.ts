/**
 * The transport (#166): the pages of the Workbench call `fetch("/api/…")` (and the REST API, `/rest/…`) as they would against a
 * server. Here those calls never leave the tab; they go to the showcase's server in the browser.
 * Every other address (GitHub, npm, endoflife.date for the update check) goes out as usual.
 */
export type Handler = (request: Request) => Promise<Response>;

export function isApi(url: URL, origin: string): boolean {
  return (
    url.origin === origin && (url.pathname.startsWith("/api/") || url.pathname.startsWith("/rest/"))
  );
}

/**
 * With a real server behind the page (the image, #174): sign-in, accounts and system accounts go
 * to it; everything else stays in the tab.
 */
export const SERVER_PATHS = /^\/api\/(account|accounts|service-accounts|passkeys)(\/|$)/u;

export function browserFetch(
  handler: Handler,
  real: typeof fetch,
  origin: string,
  languages: readonly string[] = [],
  server?: typeof fetch,
): typeof fetch {
  return async (input, init) => {
    const request = new Request(
      input instanceof Request ? input : new URL(String(input), origin),
      init,
    );
    const url = new URL(request.url);
    if (!isApi(url, origin)) return real(input, init);
    if (server && SERVER_PATHS.test(url.pathname)) return server(input, init);
    // A small pause, like a fast network, so loading states show for a moment.
    await new Promise((done) => setTimeout(done, 40));
    // What the browser would send along to a server: the person's languages.
    if (!request.headers.has("accept-language") && languages.length)
      request.headers.set("accept-language", languages.join(","));
    return handler(request);
  };
}

/** Puts the showcase's server behind `window.fetch`. */
export function installFetch(handler: Handler, server?: typeof fetch): void {
  const real = window.fetch.bind(window);
  window.fetch = browserFetch(handler, real, window.location.origin, navigator.languages, server);
}

/** Who is signed in at the real server, or `null` when there is none (GitHub Pages, nginx). */
export interface ServerSession {
  readonly me: string;
  readonly name: string;
  readonly picture: string | null;
  /** All of the administration (`adminAreas: null`). */
  readonly managesAll: boolean;
}

/**
 * Asks the server behind the page. A static host answers with HTML or 404: no server, the
 * showcase stays in the tab. A real one answers JSON, or 401 (then `signIn` leads to the sign-in).
 */
export async function findServer(
  real: typeof fetch,
  base: string,
): Promise<ServerSession | "sign-in" | null> {
  try {
    const response = await real(`${base}api/account`, {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    });
    if (response.status === 401 && response.headers.has("x-sign-in")) return "sign-in";
    if (!response.ok || !response.headers.get("content-type")?.includes("json")) return null;
    const answer = (await response.json()) as {
      account?: { id?: string; name?: string };
      picture?: string | null;
      adminAreas?: readonly string[] | null;
    };
    if (typeof answer.account?.id !== "string") return null;
    return {
      me: answer.account.id,
      name: answer.account.name ?? "",
      picture: answer.picture ?? null,
      managesAll: answer.adminAreas === null,
    };
  } catch {
    return null;
  }
}
