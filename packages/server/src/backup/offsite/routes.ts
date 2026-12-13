// From Ablago (motom001/dms), server/src/sicherung/sicherung.routen.ts (off-site part) and web/src/werkbank/SicherungEntfernt.tsx (server rules).
/**
 * JSON routes of the off-site copy (ADR 0001, decision 1), below the backup routes: default prefix
 * `/api/backup/offsite`. Only for admins; changing or removing the target needs a fresh sign-in (#42).
 *
 * - `GET    /`           settings (without password), state, copies
 * - `PUT    /target`     save the target (fresh sign-in)
 * - `DELETE /target`     remove the target (fresh sign-in); copies there stay
 * - `POST   /test`       test the connection with the stored settings
 * - `GET    /remote`     backups found at the target
 * - `POST   /copy`       `{ name }` copy (again) now
 * - `POST   /fetch`      `{ name }` fetch a backup back into the backup folder (202, progress in `GET /fetch`)
 */
import { type Actor, isAdmin, requireFresh } from "../../accounts/accounts.js";
import { NotFresh } from "../../errors.js";
import { signInHeaders } from "../../http/sign-in.js";
import { localeOf } from "../texts.js";
import type { Actor as BackupActor } from "../ports.js";
import type { Offsite } from "./offsite.js";
import { OffsiteError, offsiteMessageOf } from "./ports.js";
import { text, type Locale, type TextKey, type TextValues } from "./texts.js";

export interface OffsiteRoutesOptions {
  offsite: Offsite;
  /** Who is asking (accounts, sessions with freshness); null = not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Path prefix, default `/api/backup/offsite`. */
  prefix?: string;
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

/** Adds `text` (in the language of the request) to every message `{ key, values? }` in a value. */
function withTexts(value: unknown, locale: Locale): unknown {
  if (Array.isArray(value)) return value.map((v) => withTexts(v, locale));
  if (!value || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = withTexts(v, locale);
  if (
    typeof o.key === "string" &&
    (o.values === undefined || typeof o.values === "object") &&
    Object.keys(o).length <= 2
  )
    out.text = text(locale, o.key as TextKey, (o.values ?? {}) as TextValues);
  return out;
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* below */
  }
  throw new OffsiteError(400, "error.badRequest");
}

/** The backup part's actor for its log. */
const forLog = (a: Actor): BackupActor => ({
  id: a.account?.id ?? a.via,
  email: a.account?.email ?? a.via,
  role: a.account?.role ?? "admin",
});

export function offsiteRoutes(options: OffsiteRoutesOptions) {
  const prefix = (options.prefix ?? "/api/backup/offsite").replace(/\/$/, "");
  const o = options.offsite;

  async function name(request: Request): Promise<string> {
    const n = (await body(request)).name;
    if (typeof n !== "string") throw new OffsiteError(422, "error.invalidName");
    return n;
  }

  async function route(
    request: Request,
    rest: string,
    actor: Actor,
  ): Promise<Response | undefined> {
    const method = request.method;
    const who = forLog(actor);
    if ((rest === "" || rest === "/") && method === "GET")
      return json({ target: await o.view(), status: await o.status(), copies: await o.copies() });
    if (rest === "/target" && method === "PUT") {
      requireFresh(actor);
      return json(await o.saveConfig(await body(request), who));
    }
    if (rest === "/target" && method === "DELETE") {
      requireFresh(actor);
      await o.removeConfig(who);
      return json({ removed: true });
    }
    if (rest === "/test" && method === "POST") return json(await o.test(who));
    if (rest === "/remote" && method === "GET") return json(await o.remote());
    if (rest === "/copy" && method === "POST")
      return json(await o.copy(await name(request), who), 202);
    if (rest === "/fetch" && method === "GET") return json(o.currentFetch());
    if (rest === "/fetch" && method === "POST") {
      const { run } = await o.fetchBack(await name(request), who);
      return json(run, 202);
    }
    return undefined;
  }

  return {
    async handle(request: Request): Promise<Response | undefined> {
      const url = new URL(request.url);
      if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return undefined;
      const locale = localeOf(request.headers.get("accept-language"));
      const fail = (status: number, key: TextKey, values: TextValues = {}) =>
        json({ error: { key, values, text: text(locale, key, values) } }, status);
      try {
        const actor = await options.authenticate(request);
        if (!actor) return fail(401, "error.signIn");
        if (!isAdmin(actor)) return fail(403, "error.adminOnly");
        const response = await route(request, url.pathname.slice(prefix.length), actor);
        if (!response) return undefined;
        const data = (await response.json()) as unknown;
        return json(withTexts(data, locale), response.status);
      } catch (e) {
        if (e instanceof NotFresh) return fail(403, "error.freshSignIn");
        const m = offsiteMessageOf(e);
        return fail(e instanceof OffsiteError ? e.status : 500, m.key, m.values ?? {});
      }
    },
  };
}
