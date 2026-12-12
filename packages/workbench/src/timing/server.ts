/**
 * The developer mode switch on the server (#76): `GET` and `PUT <own>` (default
 * `/api/account/developer-mode`) for the signed-in person's own account, outside the Workbench
 * guard; the app checks the sign-in. Nobody switches it for someone else.
 */
import type { Store } from "../ports.js";
import { developerMode } from "./measure.js";

export interface TimingServerOptions {
  readonly store: Store;
  /** The signed-in person's account id; `null` = not signed in (401). */
  readonly account: (request: Request) => Promise<string | null>;
  /** Who may switch it on, e.g. only admins; default everyone signed in. */
  readonly allowed?: (request: Request) => Promise<boolean>;
  /** Default "/api/account/developer-mode". */
  readonly own?: string;
}

export interface TimingServer {
  handle(request: Request): Promise<Response | null>;
  /** For `createTimer({ enabled })`. */
  enabled(request: Request): Promise<boolean>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createTimingServer(options: TimingServerOptions): TimingServer {
  const own = (options.own ?? "/api/account/developer-mode").replace(/\/$/u, "");
  const mode = developerMode(options.store);
  const allowed = options.allowed ?? (async () => true);
  return {
    async enabled(request) {
      return mode.isOn(await options.account(request));
    },
    async handle(request) {
      if (new URL(request.url).pathname !== own) return null;
      const account = await options.account(request);
      if (!account) return json({ error: "not-signed-in" }, 401);
      const method = request.method.toUpperCase();
      if (method === "GET" || method === "HEAD")
        return json({ on: await mode.isOn(account), allowed: await allowed(request) });
      if (method !== "PUT")
        return new Response(null, { status: 405, headers: { allow: "GET, PUT" } });
      let on: boolean;
      try {
        on = ((await request.json()) as { on?: unknown }).on === true;
      } catch {
        return json({ error: "bad-request" }, 400);
      }
      if (on && !(await allowed(request))) return json({ error: "forbidden" }, 403);
      await mode.set(account, on);
      return json({ on, allowed: true });
    },
  };
}
