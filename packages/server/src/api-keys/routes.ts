// From Ablago (motom001/dms), server/src/konten/konten.routen.ts (apiSchluesselRouten).
/**
 * JSON routes of the API keys (#45) on the Web Fetch types (ADR 0001, decision 1). `undefined` = not mine.
 *
 * - `GET    {prefix}`          own keys; `?all=1` (admins) everyone's, `?account=<id>` (admins) one person's,
 *                              then with `owners: { <account id>: { name } }` (#319)
 * - `GET    {prefix}/options`  `{ max, levels: [{ level, title, help }], tools: [{ name, title, writes }],
 *                              extras: [{ id, title, help, levels }] }` (extras: #349)
 * - `POST   {prefix}`          `{ name, level, tool?, extras?, expiresAt? }` → 201 `{ key, token }`; the token only
 *                              now; extra rights need a fresh sign-in
 * - `PATCH  {prefix}/:id`      `{ name?, expiresAt? }` rename or extend (own keys)
 * - `DELETE {prefix}/:id`      revoke (own keys; admins anyone's) → 204
 *
 * A sensitive step without a fresh sign-in answers 403 with `code: "not-fresh"`; the page sends the person to
 * the confirm page and tries again.
 */
import type { Actor } from "../accounts/accounts.js";
import { NotFresh } from "../errors.js";
import { SignedInAs } from "../accounts/accounts.js";
import { type ApiKeys, ApiKeyError, levelTitle } from "./api-keys.js";
import { text } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";
import { withoutSlash } from "../trim.js";

export interface ApiKeyRoutesOptions {
  keys: ApiKeys;
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/keys`. */
  prefix?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...signInHeaders(status) },
  });

const localeOf = (request: Request) =>
  (request.headers.get("accept-language") ?? "en").trim().toLowerCase().startsWith("de")
    ? "de"
    : "en";

async function body(request: Request): Promise<Record<string, unknown>> {
  // Like the account routes: a body counts only when it says that it is JSON.
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    throw new ApiKeyError(415, "invalidRequest");
  try {
    const b: unknown = await request.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {
    // falls through
  }
  throw new ApiKeyError(400, "invalidRequest");
}

/** The routes as one `handle(request)`. */
export function apiKeyRoutes(options: ApiKeyRoutesOptions) {
  const prefix = withoutSlash(options.prefix ?? "/api/keys");
  const { keys } = options;

  async function route(request: Request, rest: string, actor: Actor): Promise<Response> {
    const url = new URL(request.url);
    const m = request.method;
    const locale = localeOf(request);

    if (rest === "") {
      if (m === "GET") {
        const all = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
        const account = url.searchParams.get("account");
        const list = await keys.list(actor, { all, ...(account ? { accountId: account } : {}) });
        return json({
          max: keys.max,
          keys: list,
          // Whose they are, when an admin looks at other people's keys (#319).
          ...(all || account ? { owners: await keys.owners(actor, list) } : {}),
        });
      }
      if (m === "POST") return json(await keys.create(actor, await body(request)), 201);
    }
    if (rest === "/options" && m === "GET") {
      const de = locale === "de";
      return json({
        max: keys.max,
        levels: keys.levels().map((level) => ({
          level,
          title: levelTitle(locale, { level, tool: null }),
          help: text(
            locale,
            level === "read" ? "helpRead" : level === "write" ? "helpWrite" : "helpTool",
          ),
        })),
        tools: keys.narrowTools.map((t) => ({
          name: t.name,
          title: de ? t.title.de : t.title.en,
          writes: t.writes === true,
        })),
        extras: keys.extras.map((e) => ({
          id: e.id,
          title: de ? e.title.de : e.title.en,
          help: e.help ? (de ? e.help.de : e.help.en) : "",
          levels: e.levels,
        })),
      });
    }
    const one = /^\/([^/]+)$/.exec(rest);
    if (one) {
      const id = decodeURIComponent(one[1]!);
      if (m === "PATCH") return json(await keys.update(actor, id, await body(request)));
      if (m === "DELETE") {
        await keys.revoke(actor, id);
        return new Response(null, { status: 204 });
      }
    }
    throw new ApiKeyError(404, "notFound");
  }

  return {
    async handle(request: Request): Promise<Response | undefined> {
      const path = new URL(request.url).pathname;
      if (path !== prefix && !path.startsWith(`${prefix}/`)) return undefined;
      const locale = localeOf(request);
      try {
        const actor = await options.authenticate(request);
        if (!actor) throw new ApiKeyError(401, "signInRequired");
        return await route(request, withoutSlash(path.slice(prefix.length)), actor);
      } catch (error) {
        if (error instanceof NotFresh)
          return json({ error: text(locale, "freshSignIn"), code: "not-fresh" }, 403);
        if (error instanceof SignedInAs)
          return json({ error: text(locale, "signedInAs"), code: "signed-in-as" }, 403);
        if (!(error instanceof ApiKeyError)) throw error;
        return json(
          { error: text(locale, error.key, error.values), ...error.values },
          error.status,
        );
      }
    },
  };
}
