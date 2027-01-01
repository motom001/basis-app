import type { Clock } from "../clock.js";
import type { Handler } from "../http/node.js";
import type { AuditLog } from "../log/audit.js";
import { ASSETS, html, layout, notice } from "../pages/html.js";
import { normalBase, page } from "../pages/respond.js";
import { anySessionOf } from "../pages/routes.js";
import { pickLocale } from "../pages/texts.js";
import type { Sessions } from "../signin/sessions.js";
import type { Store } from "../store/types.js";
import { Maintenance, type MaintenanceOptions, maintenanceResponse } from "./maintenance.js";
import { maintenanceRoutes } from "./routes.js";
import { maintenanceSessions } from "./sessions.js";
import { type Locale, text } from "./texts.js";

export interface MaintenanceServiceOptions extends Pick<
  MaintenanceOptions,
  "apiPrefixes" | "statusPath" | "version"
> {
  store: Store;
  sessions: Sessions;
  log: AuditLog;
  clock: Clock;
  /** The name of the installation, shown in the messages and on the page. */
  site: string;
  /**
   * Time zone of the times in the messages; asked again while maintenance is on, so it may be the region's
   * (`async () => (await workbench.region()).timeZone`). Default the server's, in a container mostly UTC.
   */
  timeZone?: string | (() => Promise<string>);
  /** The app's pages carry its colours and mark (`brand` of `pageRoutes`). */
  brand?: boolean;
  /** The path the sign-in pages are served under, as `PageOptions.base`; default none. */
  base?: string;
}

export interface MaintenanceService {
  readonly maintenance: Maintenance;
  /**
   * First in the app's `chain`: answers the public status and turns away who may not get in. That is the interface
   * for programs while maintenance is active, and everyone who may not administer and signed in after the
   * announcement, whatever the way (password, passkey, provider).
   */
  readonly gate: Handler;
  /** The routes of the Workbench page (`/api/maintenance`). Behind the Workbench's guard. */
  readonly routes: Handler;
  /** For `notice` of `pageRoutes`: what the sign-in page says. */
  readonly notice: (locale: Locale) => string | null;
  /** Before the port opens: a maintenance from before a restart holds from the first request. Then it keeps checking. */
  start(): Promise<void>;
}

/** Maintenance mode on the accounts and sessions of this package, put together in one call. */
export function createMaintenance(options: MaintenanceServiceOptions): MaintenanceService {
  const { store, sessions, log, clock, site } = options;
  const base = normalBase(options.base);
  const signedIn = maintenanceSessions(store);
  let zone: string | undefined;
  const readZone = async () => {
    zone = typeof options.timeZone === "function" ? await options.timeZone() : options.timeZone;
  };
  const maintenance = new Maintenance({
    settings: store.settings,
    endOtherSessions: signedIn.endOtherSessions,
    clock,
    appName: site,
    log: {
      async record({ action, actor, details }) {
        await log.record({
          actor: actor ?? null,
          via: actor ? "session" : "system",
          viaId: null,
          action,
          target: null,
          result: action.endsWith("-failed") ? "failed" : "ok",
          details: details ?? {},
        });
      },
    },
    timeZone: () => zone,
    ...(options.apiPrefixes === undefined ? {} : { apiPrefixes: options.apiPrefixes }),
    ...(options.statusPath === undefined ? {} : { statusPath: options.statusPath }),
    ...(options.version === undefined ? {} : { version: options.version }),
  });
  const status = maintenanceRoutes(maintenance, { authenticate: async () => null });

  const turnedAway = (request: Request, locale: Locale) => {
    const wantsPage =
      request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
    if (!wantsPage) return maintenanceResponse(maintenance, locale);
    const title = text(locale, "signInTitle");
    const body = html`<h1>${title}</h1>
      ${notice("warn", maintenance.signInNotice(locale) ?? "")}
      <p><a href="${base}/signin">${text(locale, "toSignIn")}</a></p>`;
    return page(
      503,
      layout(locale, title, site, body, {
        base,
        brand: options.brand === true,
        logo: options.brand === true,
      }),
      { "Retry-After": String(maintenance.retryAfter()) },
    );
  };

  const gate: Handler = async (request, info) => {
    const { pathname } = new URL(request.url);
    if (pathname === maintenance.statusPath) return (await status(request)) ?? null;
    if (!maintenance.on || pathname.startsWith(`${base}${ASSETS}/`)) return null;
    await readZone();
    const closed = maintenance.checkRequest(request, null);
    if (closed) return closed;
    const me = await anySessionOf(sessions, request, info);
    if (!me || !maintenance.blocksSignIn(me.account)) return null;
    const { since } = maintenance.state;
    const before = since !== null && me.session.createdAt < Date.parse(since);
    // Announced: who was signed in already goes on working until it begins.
    if (before && !maintenance.active) return null;
    await store.sessions.delete(me.session.id);
    await log.record({
      actor: me.account.id,
      via: "session",
      viaId: me.session.id,
      action: "signin.maintenance",
      target: me.account.id,
      result: "refused",
      details: {},
    });
    return turnedAway(
      request,
      pickLocale(me.account.locale, request.headers.get("accept-language")),
    );
  };

  const routes: Handler = async (request, info) => {
    if (new URL(request.url).pathname === maintenance.statusPath) return null;
    const me = await anySessionOf(sessions, request, info);
    const answer = await maintenanceRoutes(maintenance, {
      authenticate: async () => me?.account ?? null,
      sessionId: () => me?.session.id ?? null,
      sessions: signedIn.sessions,
      locale: (r) => pickLocale(me?.account.locale, r.headers.get("accept-language")),
    })(request);
    return answer ?? null;
  };

  return {
    maintenance,
    gate,
    routes,
    notice: (locale) => maintenance.signInNotice(locale),
    async start() {
      await readZone();
      await maintenance.load();
      maintenance.start();
    },
  };
}
