/**
 * "My account → Interfaces" for packages with connections of their own per user (#396, `code.instances: user`):
 * each person enters the details of their own service (a calendar …) and only they see them. From Ablago
 * (motom001/dms), paths server/src/pakete/benutzereinstellungen.routen.ts and web/src/profil/PaketBereich.tsx.
 *
 * Under `<api>`, default `/api/account/packages`, for every signed-in person (not bound to an area of the
 * Workbench):
 * - `GET  /`: the packages the person may use, each with its fields, their values (secrets only as "set") and
 *   whether they are connected.
 * - `PUT  /<id>` `{ values }`: saves; the first save connects.
 * - `DELETE /<id>`: disconnects; the details and secrets are deleted.
 */
import type { Actor, PackageManager, PackageSettings } from "@basis-app/packages";
import type { Logger } from "../ports.js";
import { SILENT } from "../ports.js";

const PACKAGE_ID = /^[a-z][a-z0-9_]{1,39}(?:\.[a-z][a-z0-9_]{0,19})?$/u;

/** One package of "My account → Interfaces" (#396), as `GET` answers it. */
export interface UserPackage extends PackageSettings {
  readonly id: string;
  readonly name: string;
  readonly de?: { readonly name: string; readonly description: string };
  readonly connected: boolean;
}

export interface AccountPackagesOptions {
  readonly manager: Pick<
    PackageManager,
    "installed" | "userSettings" | "saveUserSettings" | "disconnectUser"
  > &
    Partial<Pick<PackageManager, "speaking">>;
  /** The signed-in person; the app refuses the request before when there is none. */
  readonly actor: (request: Request) => Promise<Actor>;
  /** May this person use the package? Default: everyone. Who may not sees no area and cannot save. */
  readonly mayUse?: (packageId: string, user: Actor) => Promise<boolean> | boolean;
  /** After a save, e.g. to ask the package for a first call (`PackageRunner.request`). */
  readonly saved?: (packageId: string, user: Actor) => void;
  /** After a disconnect, e.g. to let the package clean up. */
  readonly disconnected?: (packageId: string, user: Actor) => void;
  /** The language of the answers; default the first of the browser. */
  readonly language?: (request: Request) => Promise<string> | string;
  /** Default `/api/account/packages`. */
  readonly path?: string;
  readonly logger?: Logger;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const problem = (error: string, status = 422, details?: Record<string, unknown>) =>
  json({ error, ...(details ? { details } : {}) }, status);
const browserLanguage = (request: Request) =>
  request.headers.get("accept-language")?.split(",")[0]?.split(";")[0]?.trim() || "en";

/** The routes of "My account → Interfaces" for packages; `handle` answers null for other paths. */
export function accountPackagesRoutes(options: AccountPackagesOptions): {
  handle(request: Request): Promise<Response | null>;
} {
  let path = options.path ?? "/api/account/packages";
  while (path.endsWith("/")) path = path.slice(0, -1);
  const { manager } = options;
  const logger = options.logger ?? SILENT;
  const mayUse = async (id: string, user: Actor) =>
    options.mayUse ? await options.mayUse(id, user) : true;

  async function list(user: Actor): Promise<UserPackage[]> {
    const out: UserPackage[] = [];
    for (const p of await manager.installed()) {
      if (p.code?.instances !== "user" || !(await mayUse(p.id, user))) continue;
      out.push({
        id: p.id,
        name: p.name,
        ...(p.de ? { de: p.de } : {}),
        ...(await manager.userSettings(p.id, user)),
      });
    }
    return out;
  }

  async function route(request: Request, at: string, method: string): Promise<Response> {
    const user = await options.actor(request);
    const rest = at.slice(path.length);
    if (rest === "" || rest === "/") {
      if (method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
      return json(await list(user));
    }
    const id = decodeURIComponent(rest.slice(1));
    if (!PACKAGE_ID.test(id)) return problem("id", 404);
    if (!(await mayUse(id, user))) return problem("not-allowed", 403);
    if (method === "DELETE") {
      await manager.disconnectUser(id, user.id);
      options.disconnected?.(id, user);
      return json((await list(user)).find((p) => p.id === id) ?? null);
    }
    if (method !== "PUT")
      return new Response(null, { status: 405, headers: { allow: "PUT, DELETE" } });
    let values: unknown;
    try {
      values = ((await request.json()) as { values?: unknown } | null)?.values;
    } catch {
      values = null;
    }
    if (!values || typeof values !== "object" || Array.isArray(values)) return problem("values");
    await manager.saveUserSettings(id, values as Record<string, unknown>, user);
    options.saved?.(id, user);
    return json((await list(user)).find((p) => p.id === id) ?? null);
  }

  return {
    async handle(request) {
      const at = new URL(request.url).pathname;
      if (at !== path && !at.startsWith(`${path}/`)) return null;
      const method = request.method.toUpperCase() === "HEAD" ? "GET" : request.method.toUpperCase();
      try {
        if (!manager.speaking) return await route(request, at, method);
        const language = await (options.language ?? browserLanguage)(request);
        return await manager.speaking(language, () => route(request, at, method));
      } catch (error) {
        const e = error as { name?: string; status?: unknown; message?: string; details?: unknown };
        if (e?.name === "PackageError" && typeof e.status === "number")
          return problem(
            e.message ?? "",
            e.status,
            e.details && typeof e.details === "object"
              ? (e.details as Record<string, unknown>)
              : undefined,
          );
        logger.error(
          "Account package step failed",
          { error: String(error) },
          "workbench.log.line.account-package-failed",
        );
        return problem("internal", 500);
      }
    },
  };
}
