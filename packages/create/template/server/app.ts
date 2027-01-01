/**
 * The app's server, put together from the packages: accounts and sign-in pages, the Workbench, and the
 * app's own part (`notes.ts`). It knows no port and no folder, so tests run it as a function.
 */
import { readFileSync } from "node:fs";
import {
  AdminAreas,
  Accounts,
  AuditLog,
  FirstSetup,
  Oidc,
  Passkeys,
  PasswordLinks,
  PasswordSignIn,
  SecondFactor,
  Sessions,
  SignInFlow,
  SignInGuard,
  accountRoutes,
  chain,
  createMaintenance,
  firstSetupRoutes,
  oidcRoutes,
  pageRoutes,
  passkeyRoutes,
  serverKeySecrets,
  sessionOf,
  signInHeaders,
  signInRedirect,
  type Handler,
  type RequestInfo,
  type ServerKey,
  type Store,
} from "@basis-app/server";
import {
  auditToLog,
  createErrorsServer,
  createLog,
  createLogServer,
  createReportsServer,
  createTexts,
  createSystemHealth,
  createVersionsServer,
  createWorkbenchServer,
  OVERVIEW,
  installedVersion,
  logRequests,
  manualFolder,
  rule,
  type ErrorStore,
  type ReportStore,
} from "@basis-app/workbench/server";
import { isAccountPage } from "../shared/account.ts";
import { APP } from "../shared/app.ts";
import { SETUP } from "../shared/setup.ts";
import { areas, START_LEVEL } from "../shared/areas.ts";
import { TEXTS } from "../shared/texts.ts";
import { isWorkPage, WORK } from "../shared/work.ts";
import { createNotes } from "./notes.ts";
import { released } from "./version.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const { repository } = JSON.parse(read("../package.json")) as {
  repository: string;
};

export interface AppOptions {
  readonly store: Store;
  readonly key: ServerKey;
  readonly publicUrl: string;
  /** Where the app keeps its data; System health shows how full it is. */
  readonly dataDir: string;
  /** Where errors of the app and reports of people are kept; default in memory (lost on restart). */
  readonly errorStore?: ErrorStore;
  readonly reportStore?: ReportStore;
  /** Start with made-up notes. */
  readonly demo?: boolean;
  /** Of this build (`version.ts`); default the last release. */
  readonly version?: string;
  /** Where the log may lie on the disk, when an admin chooses so (Workbench, Logging). */
  readonly logFolder?: string;
  /** LOG_LEVEL; counts until an admin chooses a level. */
  readonly logLevel?: string;
  /** Where the technical log goes besides the Workbench; default the console. */
  readonly out?: (line: string) => void;
}

type Session = Awaited<ReturnType<typeof sessionOf>>;

export function createApp({
  store,
  key,
  publicUrl,
  dataDir,
  errorStore,
  reportStore,
  demo = false,
  version = released,
  logFolder,
  logLevel,
  out,
}: AppOptions) {
  const clock = Date.now;
  const settings = store.settings;
  const log = createLog({
    app: APP.name,
    modules: ["notes"],
    // So that the search of the log finds the app's own lines in the person's language.
    texts: (language) => createTexts(language, TEXTS),
    ...(logFolder ? { folder: logFolder } : {}),
    ...(out ? { out } : {}),
  });

  // Accounts and sign-in.
  const audit = new AuditLog(store, clock);
  // Sign-ins and changes to accounts stand in the technical log too.
  audit.observe(auditToLog(log));
  const accounts = new Accounts(store, audit, clock);
  const passwords = new PasswordSignIn(store, audit, clock);
  const sessions = new Sessions(store, audit, clock);
  const secondFactor = new SecondFactor(store, audit, clock, key, APP.name);
  const guard = new SignInGuard(store, audit, clock);
  const flow = new SignInFlow(store, audit, clock, passwords, secondFactor, sessions, guard);
  // Passkeys work over HTTPS and on localhost; elsewhere "My account" says so.
  const passkeys = new Passkeys({
    store,
    log: audit,
    clock,
    name: APP.name,
    publicUrl: () => publicUrl,
    secondFactor,
    guard,
    sessions,
  }).attach(flow);
  // Sign-in through a provider (OpenID Connect): off until an admin sets it up under Sign-in protection.
  const provider = new Oidc({
    settings,
    short: store.short,
    secrets: serverKeySecrets(key),
    accounts,
    findAccount: (email) => store.accounts.findByEmail(email),
    sessions,
    log: audit,
    clock,
    app: APP.name,
  });
  // No mail yet: an admin passes invitation and password links on by hand.
  const links = new PasswordLinks({
    store,
    log: audit,
    clock,
    passwords,
    publicUrl,
    passwordAllowed: (account) => provider.passwordAllowed(account),
  });
  const adminAreas = new AdminAreas(store, audit, clock);
  // Until somebody has set up the app, every page leads to its setup assistant (`src/Setup.tsx`).
  const setup = new FirstSetup({ store, accounts, passwords });
  const firstSetup = firstSetupRoutes({ setup, sessions, page: SETUP, home: WORK });
  accounts.onAccessEnded((id) => sessions.endAccount(id));
  accounts.onAccessEnded((id) => links.end(id));

  // Maintenance mode: only admins get in, everyone else sees why.
  const maintenance = createMaintenance({
    store,
    sessions,
    log: audit,
    clock,
    site: APP.name,
    brand: true,
    version,
    timeZone: async () => (await workbench.region()).timeZone,
  });

  // Who is behind a request, looked up once.
  const people = new WeakMap<Request, Promise<Session>>();
  const session = async (request: Request) => (await people.get(request)) ?? null;
  const authenticate = async (request: Request) => (await session(request))?.actor ?? null;
  const person = async (request: Request) => (await session(request))?.account.id ?? null;
  const actor = async (request: Request) => (await session(request))?.account.name ?? "unknown";

  const pages = pageRoutes({
    site: APP.name,
    flow,
    sessions,
    links,
    home: WORK,
    passkeys: true,
    provider,
    notice: maintenance.notice,
    account: { accounts, passwords, secondFactor },
    brand: {
      accent: APP.colour,
      accentInk: APP.colourInk,
      accentDark: APP.colourDark,
      accentDarkInk: APP.colourDarkInk,
      logo: read("../public/logo.svg"),
    },
  });
  const passkeyPages = passkeyRoutes({ passkeys, flow, sessions, site: APP.name, home: WORK });
  const providerRoutes = oidcRoutes(provider, {
    site: APP.name,
    baseUrl: publicUrl,
    authenticate,
    adminAreas,
    session: async (request) => (await session(request))?.session ?? null,
    signOut: (ended) => sessions.signOut(ended),
  });
  const providerPages: Handler = async (request, info) =>
    (await providerRoutes(request, info)) ?? null;
  const accountApi = accountRoutes({
    store,
    guard,
    accounts,
    passwords,
    sessions,
    secondFactor,
    links,
    adminAreas,
    authenticate,
    clock,
  });

  // The app's own part, then the Workbench with its standard areas.
  const notes = createNotes({
    store: settings,
    logger: log.module("notes"),
    demo,
    language: (request) => workbench.language(request),
  });
  const errors = createErrorsServer({
    version,
    actor,
    logger: log.module("workbench"),
    ...(errorStore ? { store: errorStore } : {}),
  });
  // What people send with "Report an error"; it arrives in the same area of the Workbench.
  const reports = createReportsServer({
    account: person,
    actor,
    logger: log.module("workbench"),
    ...(reportStore ? { store: reportStore } : {}),
  });
  const versions = createVersionsServer({
    build: {
      name: APP.name,
      version,
      built: null,
      commit: version.split("+")[1] ?? null,
      repository,
    },
    libraries: Object.fromEntries(
      ["@basis-app/server", "@basis-app/ui", "@basis-app/workbench", "react"].map((name) => [
        name,
        installedVersion(name),
      ]),
    ),
    logger: log.module("workbench"),
  });
  // CPU, memory, network, processes and folders. Folders mounted besides come by themselves.
  const health = createSystemHealth({
    store: settings,
    folders: [{ id: "data", path: dataDir }],
    logger: log.module("workbench"),
  });
  const logServer = createLogServer({
    log,
    store: settings,
    actor,
    ...(logLevel ? { logLevel } : {}),
  });
  const workbench = createWorkbenchServer({
    areas,
    store: settings,
    logger: log.module("workbench"),
    rights: {
      // Admins manage what their account allows; everyone else who is signed in manages nothing.
      async managedAreas(request) {
        const who = await authenticate(request);
        if (!who) return false;
        const managed = await adminAreas.managedAreas(who);
        return managed === false ? [] : managed;
      },
      actor,
      person,
    },
    app: {
      name: APP.name,
      version,
      repository: `https://github.com/${repository}`,
      sponsorUrl: APP.sponsor,
    },
    brand: { primary: APP.colour, logo: read("../public/logo.svg") },
    counters: {
      errors: async () => (await errors.counter()) + (await reports.counter()),
      users: async () => (await store.accounts.list()).filter((a) => !a.locked).length,
    },
    overview: [
      {
        area: OVERVIEW,
        cards: async () => [
          {
            id: "notes",
            area: OVERVIEW,
            title: { key: "notes.card" },
            value: (await notes.list()).length,
            href: WORK,
          },
        ],
      },
      errors.overview,
      reports.overview,
      health.overview,
    ],
    // What the search of the Workbench finds besides its areas and settings. Add what people look for
    // in the app's own areas, and never a password or key.
    search: {
      entries: [
        {
          area: "users",
          entries: async () =>
            (await store.accounts.list()).map(({ id, name, email }) => ({
              id,
              title: name,
              text: email,
            })),
        },
      ],
      // The pages in `docs` are the manual; the personas are for whoever builds the app.
      manual: manualFolder({
        folder: new URL("../docs/", import.meta.url),
        href: `https://github.com/${repository}/blob/main/docs/`,
        leaveOut: ["personas.md"],
      }),
    },
    // Every route of the Workbench belongs to an area; without a rule only full admins get in.
    rules: [
      ...errors.rules,
      ...reports.rules,
      ...versions.rules,
      ...health.rules,
      ...logServer.rules,
      rule("*", "/api/maintenance*", "maintenance-mode"),
    ],
    defaultLevel: START_LEVEL,
    languages: { texts: TEXTS.de },
  });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", ...signInHeaders(status) },
    });

  /** The JSON routes, for signed-in people only. */
  const api: Handler = async (request, info) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return null;
    if (!(await session(request))) return json({ error: "not-signed-in" }, 401);
    try {
      return (
        (await accountApi(request, info)) ??
        (await workbench.handle(request)) ??
        (url.pathname === "/api/client-errors" ? await errors.handle(request) : null) ??
        // Everyone may report an error and see their own reports.
        (/^\/api\/reports(\/|$)/u.test(url.pathname) ? await reports.handle(request) : null) ??
        // The work area is open to everyone who is signed in; from here on the Workbench's rights count.
        (await notes.handle(request)) ??
        (await workbench.guard(request)) ??
        (await logServer.handle(request)) ??
        (await errors.handle(request)) ??
        (await reports.handle(request)) ??
        (await versions.handle(request)) ??
        (await health.handle(request)) ??
        (await maintenance.routes(request, info)) ??
        json({ error: "not-found" }, 404)
      );
    } catch (error) {
      log.module("system").error("A request failed", { path: url.pathname, error: String(error) });
      await errors.capture(error);
      return json({ error: "failed" }, 500);
    }
  };

  /** The page itself opens only after sign-in. */
  const start: Handler = async (request) => {
    const { pathname } = new URL(request.url);
    const page =
      isWorkPage(pathname) || /^\/workbench(\/|$)/u.test(pathname) || isAccountPage(pathname);
    if (pathname !== "/" && !page) return null;
    if (!(await session(request))) return signInRedirect(request);
    if (pathname !== "/") return null;
    return new Response(null, { status: 303, headers: { Location: WORK } });
  };

  // Every request stands in the log, with who asked: changes as info, reading in debug mode.
  const answer = logRequests(log, chainAll, { account: person });
  const handler: Handler = async (request, info: RequestInfo) => {
    // Answers `/api/status` too.
    const closed = await maintenance.gate(request, info);
    if (closed) return closed;
    people.set(request, sessionOf(sessions, request, info));
    return answer(request, info);
  };
  async function chainAll(request: Request, info: RequestInfo) {
    // "My account" is a page in the browser; `pages` would answer with its plain one.
    if (request.method === "GET" && isAccountPage(new URL(request.url).pathname))
      return start(request, info);
    return chain(firstSetup, passkeyPages, providerPages, pages, api, start)(request, info);
  }

  return {
    handler,
    rules: workbench.rules,
    log,
    /** Before the port opens: a maintenance from before a restart still holds. */
    start: () => maintenance.start(),
    /** Is the app still waiting for somebody to set it up? */
    waiting: () => setup.open(),
  };
}
