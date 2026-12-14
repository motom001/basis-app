/**
 * JSON routes of the Workbench area "AI assistants" (#280), on the Web Fetch types (ADR 0001). `undefined` = not
 * mine. Admins only, signed in with a session (an AI assistant cannot list or end the others).
 *
 * - `GET    {prefix}`        `{ mcp, assistants }`: the address an AI assistant connects to (the protected
 *   resource of the OAuth server) and every approved AI assistant of every person, newest use first, with the
 *   app's name, the host it returns to, the person, its scopes, when it was approved and last used
 * - `DELETE {prefix}/:id`    disconnects one: its tokens stop working at once, the log keeps who did it → 204
 * - `PUT    {prefix}/pairing` `{ open: true, seconds? }` opens pairing for new AI assistants (default two minutes,
 *   fresh sign-in), `{ open: false }` closes it → the `PairingState` (#299). `GET {prefix}` carries it as `pairing`.
 *
 * A person's own approvals stay under "My account" (`/api/account/apps`); this list is the admin's view of all.
 */
import { type Actor, isAdmin } from "../accounts/accounts.js";
import { Forbidden, NotFresh, Refused } from "../errors.js";
import { signInHeaders } from "../http/sign-in.js";
import { type Locale, pickLocale, text } from "../pages/texts.js";
import type { Store } from "../store/types.js";
import type { OAuthServer, PairingState } from "./server.js";

export interface AssistantsRoutesOptions {
  oauth: OAuthServer;
  store: Store;
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/assistants`. */
  prefix?: string;
  /** The address to show; default the OAuth server's resource (`<issuer>/mcp`). */
  mcp?: string;
}

/** One approved AI assistant as the Workbench shows it. */
export interface ApprovedAssistant {
  id: string;
  app: string;
  host: string;
  account: { id: string; name: string } | null;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

export interface AssistantsAnswer {
  mcp: string;
  assistants: ApprovedAssistant[];
  /** Whether new AI assistants are accepted now (#299). */
  pairing: PairingState;
}

/** Without slashes at the end ("/" stays), without a regular expression that could run long. */
function withoutTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 1 && path[end - 1] === "/") end -= 1;
  return path.slice(0, end);
}

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }),
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

export function assistantsRoutes(
  options: AssistantsRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const prefix = withoutTrailingSlashes(options.prefix ?? "/api/assistants");
  const { oauth, store } = options;
  const mcp = options.mcp ?? oauth.resource;

  async function list(actor: Actor): Promise<ApprovedAssistant[]> {
    const accounts = new Map((await store.accounts.list()).map((a) => [a.id, a]));
    const out = (await oauth.connections(actor, { all: true })).map((c) => {
      const a = accounts.get(c.accountId);
      return {
        id: c.id,
        app: c.app,
        host: c.host,
        account: a ? { id: a.id, name: a.name } : null,
        scopes: c.scopes,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
      };
    });
    const recent = (x: ApprovedAssistant) => x.lastUsedAt ?? x.createdAt;
    return out.sort((x, y) => recent(y) - recent(x));
  }

  return async (request) => {
    const url = new URL(request.url);
    const path = withoutTrailingSlashes(url.pathname);
    const one = path.startsWith(`${prefix}/`)
      ? decodeURIComponent(path.slice(prefix.length + 1))
      : null;
    if (path !== prefix && (one === null || one === "" || one.includes("/"))) return undefined;
    const actor = await options.authenticate(request);
    const locale: Locale = pickLocale(
      actor?.account?.locale,
      request.headers.get("accept-language"),
    );
    const fail = (status: number, code: string, key: Parameters<typeof text>[1]) =>
      json({ error: text(locale, key), code }, status);
    if (!actor?.account || actor.via !== "session") return fail(401, "sign-in", "api.sign-in");
    if (!isAdmin(actor)) return fail(403, "forbidden", "api.forbidden");
    try {
      if (one === null) {
        if (request.method !== "GET" && request.method !== "HEAD")
          return fail(404, "not-found", "api.not-found");
        const answer: AssistantsAnswer = {
          mcp,
          assistants: await list(actor),
          pairing: await oauth.pairing(),
        };
        return json(answer);
      }
      if (one === "pairing") {
        if (request.method !== "PUT") return fail(404, "not-found", "api.not-found");
        const body = (await request.json().catch(() => null)) as {
          open?: unknown;
          seconds?: unknown;
        } | null;
        if (typeof body?.open !== "boolean") return fail(400, "invalid", "api.invalid");
        if (!body.open) return json(await oauth.closePairing(actor));
        const seconds = body.seconds === undefined ? undefined : Number(body.seconds);
        return json(await oauth.openPairing(actor, seconds));
      }
      if (request.method !== "DELETE") return fail(404, "not-found", "api.not-found");
      await oauth.disconnect(actor, one);
      return json(null, 204);
    } catch (error) {
      if (error instanceof NotFresh) return fail(403, "not-fresh", "api.not-fresh");
      if (error instanceof Forbidden) return fail(403, "forbidden", "api.forbidden");
      if (error instanceof Refused) {
        if (error.code === "not-found") return fail(404, "not-found", "api.not-found");
        return fail(400, "invalid", "api.invalid");
      }
      throw error;
    }
  };
}
