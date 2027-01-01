/**
 * JSON routes of the approvals and the notifications (#561) on the Web Fetch types (ADR 0001, decision 1), for every
 * person signed in, each for themselves. `undefined` = not mine.
 *
 * - `GET    {prefix}`                `{ waiting, releases, releaseMinutes }`
 * - `POST   {prefix}/:id`            `{ allow, releaseMinutes? }`
 * - `DELETE {prefix}/releases/:id`   end a release now
 * - `GET    {pushPrefix}`            `{ publicKey, devices, lost }`; `lost`: had them on and get none any more
 * - `POST   {pushPrefix}`            a `PushSubscription` as JSON, with `replaces?` the id it had before → `{ id }`
 * - `POST   {pushPrefix}/test`       a test to every device → `{ sent, failed }`
 * - `DELETE {pushPrefix}/:id`        no more notifications to this device
 *
 * Every change with a body is a JSON request, which a form on another site cannot send; the app refuses requests with
 * another `Origin` as it does for its other routes.
 */
import type { Actor } from "../accounts/accounts.js";
import { Refused } from "../errors.js";
import { signInHeaders } from "../http/sign-in.js";
import type { PushSubscriptionInput, WebPush } from "../push/push.js";
import { type Approvals, RELEASE_MINUTES } from "./approvals.js";
import { approvalText } from "./texts.js";
import { pickLocale } from "../pages/texts.js";
import { withoutSlash } from "../trim.js";

export interface ApprovalRoutesOptions {
  approvals: Approvals;
  /** Without it, `{pushPrefix}` is not served. */
  push?: WebPush;
  /** Who is asking; null when not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Default `/api/approvals`. */
  prefix?: string;
  /** Default `/api/push`. */
  pushPrefix?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
    throw new Refused("invalid");
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Refused("invalid");
  return body as Record<string, unknown>;
}

export function approvalRoutes(
  options: ApprovalRoutesOptions,
): (request: Request) => Promise<Response | undefined> {
  const { approvals, push } = options;
  const prefix = withoutSlash(options.prefix ?? "/api/approvals");
  const pushPrefix = withoutSlash(options.pushPrefix ?? "/api/push");
  const under = (path: string, base: string) =>
    path === base ? "" : path.startsWith(`${base}/`) ? path.slice(base.length + 1) : null;

  const answers = async (request: Request, actor: Actor, rest: string) => {
    const method = request.method;
    if (rest === "" && method === "GET")
      return json({
        waiting: await approvals.waiting(actor),
        releases: await approvals.releases(actor),
        releaseMinutes: RELEASE_MINUTES,
      });
    if (rest.startsWith("releases/") && method === "DELETE") {
      await approvals.endRelease(actor, rest.slice("releases/".length));
      return new Response(null, { status: 204 });
    }
    if (rest !== "" && !rest.includes("/") && method === "POST") {
      const { allow, releaseMinutes } = await bodyOf(request);
      if (typeof allow !== "boolean") throw new Refused("invalid");
      if (releaseMinutes !== undefined && typeof releaseMinutes !== "number")
        throw new Refused("invalid");
      await approvals.answer(actor, rest, {
        allow,
        ...(releaseMinutes === undefined ? {} : { releaseMinutes }),
      });
      return new Response(null, { status: 204 });
    }
    return undefined;
  };

  const devices = async (request: Request, id: string, rest: string, lang: "en" | "de") => {
    const method = request.method;
    if (!push) return undefined;
    if (rest === "" && method === "GET")
      return json({
        publicKey: await push.publicKey(),
        devices: await push.devices(id),
        lost: await push.lost(id),
      });
    if (rest === "" && method === "POST") {
      const body = (await bodyOf(request)) as unknown as PushSubscriptionInput & {
        replaces?: unknown;
      };
      const replaces = typeof body.replaces === "string" ? body.replaces : undefined;
      const userAgent = request.headers.get("user-agent") ?? "";
      return json({ id: await push.add(id, body, userAgent, replaces) }, 201);
    }
    if (rest === "test" && method === "POST") {
      await bodyOf(request);
      const say = approvalText(lang);
      return json(
        await push.send(id, {
          title: say.test,
          body: say.testBody,
          navigate: approvals.url,
          tag: "test",
          lang,
          ttlSeconds: 60,
        }),
      );
    }
    if (rest !== "" && method === "DELETE") {
      await push.remove(id, rest);
      return new Response(null, { status: 204 });
    }
    return undefined;
  };

  return async (request) => {
    const path = withoutSlash(new URL(request.url).pathname);
    const own = under(path, prefix);
    const device = under(path, pushPrefix);
    if (own === null && (device === null || !push)) return undefined;
    const actor = await options.authenticate(request);
    const locale = pickLocale(actor?.account?.locale, request.headers.get("accept-language"));
    const say = approvalText(locale === "de" ? "de" : "en");
    if (!actor?.account || actor.via !== "session")
      return json({ error: say.signIn, code: "sign-in" }, 401);
    if (actor.signedInBy) return json({ error: say.forbidden, code: "signed-in-as" }, 403);
    try {
      return (
        (own !== null
          ? await answers(request, actor, own)
          : await devices(request, actor.account.id, device!, locale === "de" ? "de" : "en")) ??
        json({ error: say.gone, code: "not-found" }, 404)
      );
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      if (error.code === "forbidden") return json({ error: say.forbidden, code: error.code }, 403);
      if (error.code === "not-found") return json({ error: say.gone, code: error.code }, 404);
      if (error.code === "conflict") return json({ error: say.tooMany, code: error.code }, 409);
      return json({ error: say.invalid, code: "invalid" }, 400);
    }
  };
}
