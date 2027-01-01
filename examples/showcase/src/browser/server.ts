/**
 * The showcase's "server", running in the browser (#166). The Workbench's server parts answer Web
 * `Request`s with `Response`s and take everything else through ports (ADR 0002), so they run here
 * unchanged: only the ports differ.
 *
 * | Port         | On a real server                    | Here                                    |
 * | ------------ | ----------------------------------- | --------------------------------------- |
 * | `Store`      | `store.settings` of the database    | `localStorage` (see `store.ts`)         |
 * | `Rights`     | the signed-in account's areas       | everyone is full admin: no sign-in      |
 * | `Log`        | ring buffer per process, stdout     | ring buffer in this tab, console        |
 * | log's ports  | files on the disk, Syslog           | memory of this tab, sent nowhere        |
 * | transport    | HTTP                                | `fetch` inside the tab (see `fetch.ts`) |
 *
 * Health and service figures need a real machine; they come from the made-up demo answers.
 */
import {
  createDiscoverServer,
  createErrorsServer,
  createLog,
  createLogServer,
  createReportsServer,
  createTexts,
  createCallsServer,
  createBackupServer,
  createVersionsServer,
  createWorkbenchServer,
  memoryErrorStore,
  rule,
  type Component,
  type Rights,
  type Store,
  type WorkbenchServer,
} from "@basis-app/workbench/server";
import {
  DEMO_HEALTH,
  demoBackupFetcher,
  DEMO_INSTALLED,
  createDemoRights,
  DEMO_SERVICES,
  DEMO_CALL_LINES,
  DEMO_CALLER_NAMES,
  demoCallsRequestLog,
  demoAllApiKeys,
  demoTrustedPeopleFetcher,
  DEMO_OPENAPI,
  DEMO_TOOL_VIEWERS,
  demoToolAnswer,
  demoAiAssistants,
  demoApprovals,
  demoLogFiles,
  demoLogSender,
  demoMaintenance,
  demoPackagesFetcher,
  demoSuggestions,
  demoSignInProtectionHandler,
  demoUsersHandler,
} from "@basis-app/workbench/demo";
import {
  manualFromMarkdown,
  type AreaList,
  type BackupAnswer,
  type BackupOffsiteAnswer,
} from "@basis-app/workbench";
import { DOCS, manualPages } from "../app/assistant.js";
import { SHOWCASE_TEXTS } from "../app/texts.js";
import { showcaseTours } from "../app/tours.js";
import { createRooms } from "./rooms.js";
import { SYSTEM_PACKAGES } from "../app/system-packages.js";
import { SUPPORT } from "../support.js";

/** What the build tells about itself (`vite.config.ts`). */
export interface ShowcaseBuild {
  readonly version: string;
  readonly built: string;
  readonly commit: string | null;
  readonly components: readonly Component[];
}

export interface ShowcaseServerOptions {
  readonly areas: AreaList;
  readonly store: Store;
  readonly build: ShowcaseBuild;
  /** Path the app is served under, e.g. "/basis-app/". */
  readonly base: string;
  /** For the update check: GitHub, npm and endoflife.date answer browsers too. */
  readonly fetchJson?: (url: string) => Promise<unknown>;
  readonly clock?: () => Date;
  /** The image's server for accounts (#174); without it the users are made up in the tab. */
  readonly accounts?: typeof fetch;
}

export interface ShowcaseServer {
  handle(request: Request): Promise<Response>;
  readonly log: ReturnType<typeof createLog>;
  /** Every route rule: the Workbench's own, then the app's and the parts'. */
  readonly rules: WorkbenchServer["rules"];
  /** What `GET /api/status` answers: played from "Building blocks" for the connection bar. */
  readonly status: { reachable: boolean; version: string };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

const browserFetchJson = async (url: string) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${String(response.status)} ${response.statusText}`.trim());
  return response.json();
};

export function createShowcaseServer(options: ShowcaseServerOptions): ShowcaseServer {
  const { areas, store, build, base } = options;
  const clock = options.clock ?? (() => new Date());
  const log = createLog({
    files: demoLogFiles(),
    sender: demoLogSender(),
    level: "info",
    modules: ["rooms", "showcase"],
    texts: (language) => createTexts(language, SHOWCASE_TEXTS),
    out: (line) => console.debug(line),
    clock: () => clock().getTime(),
  });
  const started = clock().toISOString();
  const actor = async () => "you";
  // No sign-in: whoever opens the page manages everything, and it is all in their own browser.
  const rights: Rights = {
    managedAreas: async () => null,
    actor,
    person: async () => "you",
  };

  const rooms = createRooms({
    store,
    logger: log.module("rooms"),
    language: globalThis.navigator?.language ?? "en",
  });
  // Made-up people and system accounts on the routes of @basis-app/server (#174).
  const users = demoUsersHandler({ me: "demo-lea" });
  // Made-up sign-in protection (#719): kept until the page is loaded again.
  const protection = demoSignInProtectionHandler({
    now: () => clock().getTime(),
    language: () => document.documentElement.lang,
  });
  const errors = createErrorsServer({
    store: memoryErrorStore(),
    version: build.version,
    actor,
    logger: log.module("workbench"),
  });
  // "Report an error" of the menu: kept in this tab, like the errors.
  const reports = createReportsServer({
    account: async () => "you",
    actor,
    logger: log.module("workbench"),
  });
  const tours = showcaseTours(base);
  const discover = createDiscoverServer({
    areas,
    rights,
    store,
    app: { version: build.version, tours: tours.tours, tips: tours.tips },
    anchors: tours.anchors,
    language: (request) => workbench.language(request),
    clock,
    logger: log.module("workbench"),
  });
  const versions = createVersionsServer({
    build: {
      name: "basis-app showcase",
      version: build.version,
      built: build.built,
      commit: build.commit,
      repository: "motom001/basis-app",
    },
    libraries: Object.fromEntries(
      build.components.filter((c) => c.level === 1).map((c) => [c.name, c.version]),
    ),
    packages: async () => [...DEMO_INSTALLED, ...SYSTEM_PACKAGES],
    components: async () => ({ current: build.components }),
    runtime: () => ({
      node: "—",
      platform: navigator.platform || "browser",
      arch: "browser",
      container: false,
      baseImage: null,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      startedAt: started,
    }),
    fetchJson: options.fetchJson ?? browserFetchJson,
    logger: log.module("workbench"),
  });
  const logServer = createLogServer({
    log,
    store,
    actor,
    clock: () => clock().getTime(),
  });
  // Calls of tools (#322): made-up lines of the log, as AuditLog.read gives them on a real server.
  const calls = createCallsServer({
    read: async (_request, q) =>
      DEMO_CALL_LINES.filter((l) => !q.before || l.seq < q.before).slice(0, q.limit),
    nameOf: (_kind, id) => DEMO_CALLER_NAMES[id] ?? null,
    // What the request log keeps (#338), in memory for the showcase.
    requests: demoCallsRequestLog(),
    href: `${base}workbench/calls`,
    // The made-up calls are of this day, for the card of the last 24 hours.
    clock: () => new Date("2026-12-12T09:00:00Z"),
  });
  // Maintenance mode (#557) in memory; nobody but you is signed in here.
  const maintenance = demoMaintenance(() => clock().getTime());
  // What waits for a yes (#561), in memory.
  const approvals = demoApprovals(() => clock().getTime());
  let aiAssistants = demoAiAssistants();
  let apiKeys = demoAllApiKeys();
  let lastCheck = new Date().toISOString();
  // Made-up trusted people (#350), one list per language, kept until the page is loaded again.
  const trustedPeople = { en: demoTrustedPeopleFetcher(false), de: demoTrustedPeopleFetcher(true) };
  const demoRights = createDemoRights();
  const german = async (request: Request) => (await workbench.language(request)).startsWith("de");
  const demoPackages = demoPackagesFetcher();
  // Docker, Home Assistant and Omada as installed packages, so the rights matrix has systems to show.
  const packages: typeof fetch = async (input, init) => {
    const url = new URL(String(input), "https://demo.invalid");
    const rest = url.pathname.replace(/^.*\/packages/u, "");
    const own = SYSTEM_PACKAGES.find((p) => rest === `/item/${p.id}`);
    if (own) return json({ installed: own, history: [], state: null, data: [] });
    const answer = await demoPackages(input, init);
    if (rest !== "" || (init?.method ?? "GET") !== "GET") return answer;
    const body = (await answer.json()) as { installed: readonly unknown[] };
    return json({ ...body, installed: [...body.installed, ...SYSTEM_PACKAGES] });
  };
  // The backup routes of @basis-app/server, played from memory (#200).
  const backupRoutes = demoBackupFetcher();
  const backup = createBackupServer({
    href: `${base}workbench/backup`,
    state: async () => {
      const answer = (await (await backupRoutes("/api/backup")).json()) as BackupAnswer;
      return { status: answer.status, storage: answer.storage };
    },
    offsite: async () =>
      ((await (await backupRoutes("/api/backup/offsite")).json()) as BackupOffsiteAnswer).status,
  });

  const workbench = createWorkbenchServer({
    areas,
    rights,
    store,
    logger: log.module("workbench"),
    app: {
      name: "basis-app showcase",
      version: build.version,
      repository: "https://github.com/motom001/basis-app",
      manualUrl: "https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.md",
      sponsorUrl: SUPPORT,
      latestVersion: async () => null,
    },
    counters: {
      rooms: async () => (await rooms.list()).length,
      packages: async () => DEMO_INSTALLED.length + SYSTEM_PACKAGES.length,
      errors: async () => (await errors.counter()) + (await reports.counter()),
      approvals: async () => ({ todo: approvals.count() }),
      users: async () => {
        const answer = options.accounts
          ? await options.accounts(`${options.base}api/accounts`, { credentials: "same-origin" })
          : await users(new Request("http://showcase.invalid/api/accounts"));
        const list = ((await answer!.json()) as { accounts: { locked: boolean }[] }).accounts;
        return list.filter((a) => !a.locked).length;
      },
      ...discover.counters(),
    },
    // What the search of the Workbench finds besides areas and settings: rooms, people, the manual.
    search: {
      entries: [
        {
          area: "rooms",
          entries: async (_request, language) => {
            const words = language.startsWith("de") ? SHOWCASE_TEXTS.de : SHOWCASE_TEXTS.en;
            return (await rooms.list()).map((room) => ({
              id: room.id,
              title: room.name,
              value: `${room.temperature.toLocaleString(language)} °C`,
              ...(room.sensor ? { text: `${words["showcase.rooms.sensor"]}: ${room.sensor}` } : {}),
            }));
          },
        },
        {
          area: "users",
          entries: async () => {
            const answer = await users(new Request("http://showcase.invalid/api/accounts"));
            const { accounts } = (await answer!.json()) as {
              accounts: { id: string; name: string; email: string }[];
            };
            return accounts.map(({ id, name, email }) => ({ id, title: name, text: email }));
          },
        },
      ],
      manual: {
        href: DOCS,
        load: async (language) => manualFromMarkdown(await manualPages(language)),
      },
    },
    overview: [
      {
        area: "rooms",
        cards: async () => [
          {
            id: "rooms",
            area: "rooms",
            title: { key: "showcase.card.rooms" },
            value: (await rooms.list()).length,
            href: `${base}workbench/rooms`,
          },
        ],
        notices: async () =>
          (await rooms.list()).some((room) => room.sensor === null)
            ? [
                {
                  key: "rooms.without-sensor",
                  level: "warn" as const,
                  area: "rooms",
                  text: { key: "showcase.notice.no-sensor" },
                  action: {
                    label: { key: "showcase.notice.no-sensor.open" },
                    href: `${base}workbench/rooms`,
                  },
                },
              ]
            : [],
      },
      {
        area: "overview",
        cards: async () => [
          {
            id: "last-check",
            area: "overview",
            title: { key: "showcase.card.last-check" },
            value: "21 °C",
            sub: { key: "showcase.card.last-check.sub" },
            asOf: lastCheck,
            reload: true as const,
          },
        ],
        // A made-up look at the sensors, long enough to see the arrow turn.
        reload: async () => {
          await new Promise((done) => setTimeout(done, 1200));
          lastCheck = new Date().toISOString();
        },
        notices: async () => [
          {
            key: "showcase.browser-only",
            level: "info" as const,
            area: "overview",
            text: { key: "showcase.notice.browser-only" },
            done: { key: "showcase.notice.browser-only.done" },
          },
        ],
      },
      errors.overview,
      reports.overview,
      backup.overview,
      calls.overview,
      // A connection in trouble; an app passes `createPackagesServer(…).connectionsOverview`.
      {
        area: "connections",
        notices: async () => [
          {
            key: "connections.trouble:wallbox.carport",
            level: "warn" as const,
            area: "connections",
            text: {
              key: "workbench.connections.notice.failed",
              values: {
                name: "Carport (Wallbox)",
                error: "https://carport.home.example did not answer within 3 s",
              },
            },
            action: {
              label: { key: "workbench.connections.notice.open" },
              href: `${base}workbench/connections/${encodeURIComponent("wallbox:carport")}`,
            },
            date: "2026-12-12T09:00:00Z",
          },
        ],
      },
      // Packages that may fit (#311); an app passes `createPackagesServer(…).overview`.
      { area: "packages", suggestions: async (request) => demoSuggestions(await german(request)) },
    ],
    rules: [
      rule("*", "/api/rooms*", "rooms"),
      ...errors.rules,
      ...reports.rules,
      ...discover.rules,
      ...versions.rules,
      ...logServer.rules,
      ...calls.rules,
      rule("*", "/api/workbench/packages*", "packages"),
      rule("*", "/api/workbench/health*", "health"),
      rule("*", "/api/workbench/services*", "services"),
      rule("*", "/api/rights*", "rights"),
      rule("*", "/api/assistants*", "ai-assistants"),
      rule("*", "/api/keys*", "api-keys"),
      rule("*", "/api/account/second-factor/requirement", "users"),
      rule("*", "/api/account/sign-in-protection", "users"),
      rule("*", "/api/account/sign-in-protection/unlock", "users"),
      rule("*", "/api/oidc", "users"),
      rule("*", "/api/oidc/test", "users"),
      rule("*", "/api/passkeys/requirement", "users"),
      rule("*", "/api/maintenance*", "maintenance-mode"),
      rule("*", "/api/approvals*", "approvals"),
      rule("*", "/api/push*", "approvals"),
      rule("*", "/api/account/password-off", "users"),
      ...backup.rules,
    ],
    languages: { texts: SHOWCASE_TEXTS.de },
    // Start at "household": tours, tips, languages, designs and services are hidden, and the
    // navigation says so ("Show 5 hidden areas", 2 of them set up).
    defaultLevel: "household",
    setUp: {
      languages: async () => true, // German and English are there
      tours: async () => true, // the app brings its tour "First look"
    },
  });

  const status = { reachable: true, version: build.version };

  async function answer(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    // Like a proxy in front of a stopped app: 503 without the app's JSON.
    if (!status.reachable) return new Response("Service Unavailable", { status: 503 });
    if (path === "/api/status")
      return json({ state: "running", version: status.version, ...maintenance.status() });
    const own = await workbench.handle(request);
    if (own) return own;
    // The same order as on a real server: the guard first, then the app's routes.
    const refused = await workbench.guard(request);
    if (refused) return refused;
    for (const part of [rooms, errors, reports, discover, versions, logServer, calls]) {
      const found = await part.handle(request);
      if (found) return found;
    }
    const protectedBy = await protection(request);
    if (protectedBy) return protectedBy;
    const approved = await approvals.handle(request);
    if (approved) return approved;
    const maintained = await maintenance.handle(request);
    if (maintained) return maintained;
    // Made-up password switch (#348): the showcase has several people, so it cannot be switched off.
    if (path === "/api/account/password-off") {
      const listed = (await (
        await users(new Request(new URL("/api/accounts", request.url)))
      )?.json()) as { accounts?: { locked?: boolean }[] } | undefined;
      const active = (listed?.accounts ?? []).filter((a) => !a.locked).length;
      if (request.method === "PUT")
        return json(
          {
            error: "The password can only be switched off while you are the only active account.",
            code: "conflict",
          },
          409,
        );
      return json({ off: false, accounts: active, may: false, since: null });
    }
    const account = await users(request);
    if (account) return account;
    if (path.startsWith("/api/workbench/packages"))
      return packages(request.url, {
        method: request.method,
        body: request.method === "GET" ? null : await request.text(),
      });
    if (path === "/api/workbench/health")
      return json({ ...DEMO_HEALTH, at: clock().toISOString() });
    if (path === "/api/workbench/services") return json(DEMO_SERVICES);
    // Made-up tools as the REST API describes them (ADR 0005): reading only, as CustosHome starts.
    if (path === "/rest/v1/viewers") return json(DEMO_TOOL_VIEWERS);
    if (path === "/rest/v1/openapi.json") {
      const as = new URL(request.url).searchParams.get("as");
      const paths = Object.fromEntries(
        Object.entries(DEMO_OPENAPI.paths ?? {}).filter(
          ([p, ops]) => ops.get && !(as && p.includes("@carport")),
        ),
      );
      return json({ ...DEMO_OPENAPI, paths });
    }
    if (path.startsWith("/rest/v1/")) {
      const answer = demoToolAnswer(
        decodeURIComponent(path.slice("/rest/v1".length)),
        new URL(request.url).searchParams,
      );
      return answer ? json(answer) : json({ error: "No such tool.", code: "not-found" }, 404);
    }
    // Made-up AI assistants (#280): disconnecting one is kept until the page is loaded again.
    if (path === "/api/assistants")
      return json({ ...aiAssistants, mcp: `${new URL(request.url).origin}/mcp` });
    // Pairing (#299): opening starts two made-up minutes; nobody pairs in the showcase.
    if (path === "/api/assistants/pairing" && request.method === "PUT") {
      const body = (await request.json().catch(() => ({}))) as { open?: boolean };
      aiAssistants = {
        ...aiAssistants,
        pairing: { mode: "window", until: body.open ? clock().getTime() + 120_000 : null },
      };
      return json(aiAssistants.pairing);
    }
    if (path.startsWith("/api/assistants/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.slice("/api/assistants/".length));
      aiAssistants = {
        ...aiAssistants,
        assistants: aiAssistants.assistants.filter((a) => a.id !== id),
      };
      return new Response(null, { status: 204 });
    }
    // Made-up API keys of several people (#319): revoking one is kept until the page is loaded again.
    if (path === "/api/keys" && request.method === "GET") return json(apiKeys);
    if (path === "/api/keys/options")
      return json({
        max: apiKeys.max,
        levels: (await german(request))
          ? [
              { level: "read", title: "Lesen", help: "" },
              { level: "write", title: "Lesen und Schreiben", help: "" },
              { level: "tool", title: "Ein Werkzeug", help: "" },
            ]
          : [
              { level: "read", title: "Read", help: "" },
              { level: "write", title: "Read and write", help: "" },
              { level: "tool", title: "One tool", help: "" },
            ],
        tools: [{ name: "weather.forecast", title: "Weather forecast", writes: false }],
        // An extra right the app defines (#349), like Ablago's "read passwords".
        extras: [
          (await german(request))
            ? {
                id: "passwords",
                title: "Passwörter lesen",
                help: "Passwortfelder kommen im Klartext zurück.",
                levels: ["read", "write"],
              }
            : {
                id: "passwords",
                title: "Read passwords",
                help: "Password fields come back in plain text.",
                levels: ["read", "write"],
              },
        ],
      });
    if (path.startsWith("/api/keys/") && request.method === "DELETE") {
      const id = decodeURIComponent(path.slice("/api/keys/".length));
      apiKeys = { ...apiKeys, keys: apiKeys.keys.filter((k) => k.id !== id) };
      return new Response(null, { status: 204 });
    }
    // Made-up rights (#481): changes hold and can be taken back until the page is loaded again.
    if (path === "/api/rights" || path.startsWith("/api/rights/"))
      return demoRights.handle(request);
    if (
      path === "/api/encryption/trusted-people" ||
      path.startsWith("/api/encryption/trusted-people/")
    )
      return trustedPeople[(await german(request)) ? "de" : "en"](request.url, {
        method: request.method,
        ...(request.method === "GET" ? {} : { body: await request.text() }),
      });
    if (path === "/api/backup" || path.startsWith("/api/backup/"))
      return backupRoutes(request.url, {
        method: request.method,
        headers: request.headers,
        ...(request.method === "GET" ? {} : { body: await request.text() }),
      });
    return json({ error: "not-found" }, 404);
  }

  return {
    log,
    status,
    rules: workbench.rules,
    async handle(request) {
      const began = performance.now();
      const path = new URL(request.url).pathname;
      // Every request in the log, like the HTTP module of a real server.
      return log.withContext(
        { request: crypto.randomUUID().slice(0, 8), account: "you" },
        async () => {
          try {
            const response = await answer(request);
            const ms = Math.round(performance.now() - began);
            log.module("http").debug(`${request.method} ${path}`, { status: response.status, ms });
            return response;
          } catch (error) {
            log.module("http").error(
              `${request.method} ${path} failed`,
              { error: String(error) },
              {
                key: "workbench.log.line.request-failed",
                values: { what: `${request.method} ${path}` },
              },
            );
            return json({ error: "server-error" }, 500);
          }
        },
      );
    },
  };
}
