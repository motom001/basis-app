/**
 * The Workbench's routes on the server, as Web `Request` → `Response` (ADR 0001). The app mounts
 * `handle` in its router and puts `guard` in front of its own Workbench routes.
 */
import type { AreaList } from "../areas.js";
import type { AppInfo, CountSource, Logger, OverviewSource, Rights, Store } from "../ports.js";
import { memoryStore, SILENT } from "../ports.js";
import { createOverview, OverviewError } from "./overview.js";
import { createViews, ViewError } from "./customise.js";
import { manualHref, safeLink, type HelpInfo, type HelpMode } from "../help.js";
import { createDesigns, DesignError } from "./designs.js";
import { DESIGNS, LOGO_MAX, type AppBrand } from "../designs.js";
import { createRegions, RegionError } from "./region.js";
import { createLanguages, LanguageError } from "./languages.js";
import { LANGUAGES, type LanguagePack, type LanguageSetting } from "../languages.js";
import { createTexts, WORKBENCH_TEXTS, type Dictionary } from "../texts/texts.js";
import { REGION, type Region } from "../region.js";
import { BUILT_IN_HOLIDAYS, type HolidayRules } from "../holidays.js";
import { workbenchCounts, type Counts } from "./counts.js";
import { createSearch, type WorkbenchSearch } from "./search.js";
import { areasOfRoute, EVERYONE, FULL_ADMIN, mayUseRoute, rule, type RouteRule } from "./routes.js";

/** What `GET <api>/frame` answers: the person's rights and the counts, in one request. */
export interface FrameAnswer {
  /** Areas the person may manage; `null` = all. */
  readonly managed: readonly string[] | null;
  readonly counts: Counts;
  /** Manual and support link (#53); `null` when the app gave no `AppInfo`. */
  readonly help: HelpInfo | null;
}

export interface WorkbenchServerOptions {
  readonly areas: AreaList;
  readonly rights: Rights;
  readonly counters?: Readonly<Record<string, CountSource>>;
  /** The app's own route rules (and those of packages), checked after the Workbench's own. */
  readonly rules?: readonly RouteRule[];
  readonly logger?: Logger;
  /** Start of the Workbench's routes; default "/api/workbench". */
  readonly api?: string;
  /** Notices and cards of the overview per area (#51). */
  readonly overview?: readonly OverviewSource[];
  /** Where acceptances and other Workbench settings are kept; default in memory (lost on restart). */
  readonly store?: Store;
  readonly app?: AppInfo;
  /** The app's own colours and mark, for every built-in design nobody has changed yet (#356). */
  readonly brand?: AppBrand;
  /** Areas that can say "I am set up", for "Show 27 hidden areas, 3 of them set up" (#52). */
  readonly setUp?: Readonly<Record<string, () => Promise<boolean>>>;
  /** Level of the navigation before anyone chose one; default the last (everything). */
  readonly defaultLevel?: string;
  /**
   * Start of the routes every page needs, also without admin rights and before sign-in (the design
   * to apply, the brand, a person's own choice); default "/api/look". Not behind `guard`.
   */
  readonly lookApi?: string;
  /** Holiday rules beyond the built-in ones (Germany), e.g. from region packs; they come first. */
  readonly holidays?: readonly HolidayRules[];
  /** Languages (#62): installed language packs, and the app's own German texts to check them against. */
  readonly languages?: {
    readonly packs?: () => Promise<readonly LanguagePack[]>;
    readonly texts?: Dictionary;
  };
  /**
   * What the search in the app bar finds besides areas and standard settings: entries of the app's
   * areas and its manual.
   */
  readonly search?: WorkbenchSearch;
}

export interface WorkbenchServer {
  /** Every rule: the Workbench's own, then the app's. */
  readonly rules: readonly RouteRule[];
  /**
   * Checks a request against the rules and the rights: `null` = go on, otherwise the answer to send
   * (401 without any right to manage, 403 without the right to this area).
   */
  guard(request: Request): Promise<Response | null>;
  /** Answers the Workbench's own routes; `null` when the request is not one of them. */
  handle(request: Request): Promise<Response | null>;
  /** The region of the installation, for the app's own "today", formats and holidays. */
  region(): Promise<Region>;
  /** The holiday rules known: the app's (packs) first, then the built-in ones. */
  readonly holidays: readonly HolidayRules[];
  /** Which languages are allowed and which one holds for the installation. */
  languages(): Promise<LanguageSetting>;
  /** The language for this request: the person's choice, else the browser's, else the installation's. */
  language(request: Request): Promise<string>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/**
 * "Report an error" in the menu under the person's name and the area with the reports make sense only
 * together: what an app with one of them still needs, for its log on start.
 */
export function logReportHints(
  logger: Logger,
  areas: AreaList,
  rules: readonly RouteRule[],
  api = "/api/workbench",
): void {
  const reports = rules.find(([, path]) => path.startsWith(`${api}/reports`));
  if (!reports) {
    if (areas.get("errors"))
      logger.info(
        "The area errors shows no reports from people: add createReportsServer on the server, and ReportDialog with report of the app bar in the browser.",
        undefined,
        "workbench.log.line.reports-missing",
      );
  } else if (!reports[2].some((area) => areas.get(area))) {
    const area = reports[2][0] ?? "errors";
    logger.info(
      `People can report errors, but nobody sees them: add the area ${area} to the Workbench (errorsArea).`,
      undefined,
      { key: "workbench.log.line.reports-unseen", values: { area } },
    );
  }
}

export function createWorkbenchServer(options: WorkbenchServerOptions): WorkbenchServer {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const logger = options.logger ?? SILENT;
  const counters = options.counters ?? {};
  const own: RouteRule[] = [
    rule("GET", `${api}/frame`, EVERYONE),
    rule("GET", `${api}/counts`, EVERYONE),
    // Each notice and card is checked against the person's areas inside.
    rule("*", `${api}/overview*`, EVERYONE),
    // Only what the person may open is in the answer.
    rule("GET", `${api}/search*`, EVERYONE),
    // Own view for everyone; the view for everyone is checked inside (full admins only).
    rule("*", `${api}/view`, EVERYONE),
    // Help online or offline: for the whole installation, full admins only.
    rule("PUT", `${api}/help`, FULL_ADMIN),
    rule("*", `${api}/designs*`, DESIGNS),
    rule("*", `${api}/region`, REGION),
    rule("*", `${api}/languages`, LANGUAGES),
  ];
  const rules = [...own, ...(options.rules ?? [])];
  logReportHints(logger, options.areas, rules, api);
  const fallbackStore = memoryStore();
  const overview = createOverview({
    areas: options.areas,
    sources: options.overview ?? [],
    store: options.store ?? fallbackStore,
    ...(options.app ? { app: options.app } : {}),
    logger,
  });
  const views = createViews({
    areas: options.areas,
    store: options.store ?? fallbackStore,
    logger,
    setUp: options.setUp ?? {},
    ...(options.defaultLevel ? { defaultLevel: options.defaultLevel } : {}),
  });
  const HELP = "workbench.help";
  async function help(): Promise<HelpInfo | null> {
    const app = options.app;
    if (!app) return null;
    const stored = await (options.store ?? fallbackStore).get<{ mode?: HelpMode }>(HELP);
    const online = safeLink(app.manualUrl);
    const offline = safeLink(app.manualOffline);
    const sponsor = safeLink(app.sponsorUrl);
    // Without a choice: offline when the app ships its manual (works without internet), else online.
    const mode: HelpMode = stored?.mode ?? (offline ? "offline" : "online");
    return {
      mode,
      version: app.version,
      ...(online ? { online } : {}),
      ...(offline ? { offline } : {}),
      ...(sponsor ? { sponsor } : {}),
    };
  }
  const actor = async (request: Request) => (await options.rights.actor?.(request)) ?? "unknown";
  const body = async (request: Request): Promise<Record<string, unknown>> => {
    try {
      const value: unknown = await request.json();
      return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  const look = (options.lookApi ?? "/api/look").replace(/\/$/u, "");
  const designs = createDesigns({
    store: options.store ?? fallbackStore,
    logger,
    api: look,
    ...(options.brand ? { brand: options.brand } : {}),
  });
  const holidays = [...(options.holidays ?? []), ...BUILT_IN_HOLIDAYS];
  const regions = createRegions({ store: options.store ?? fallbackStore, logger, rules: holidays });
  const languages = createLanguages({
    store: options.store ?? fallbackStore,
    logger,
    source: { ...WORKBENCH_TEXTS.de, ...options.languages?.texts },
    ...(options.languages?.packs ? { packs: options.languages.packs } : {}),
  });
  const search = createSearch({
    areas: options.areas,
    search: options.search ?? {},
    logger,
    region: (language) => regions.answer(language),
    languages: () => languages.setting(),
    async texts(language) {
      const pack = await languages.texts(language);
      return createTexts(language, pack ? { [language]: pack.texts } : {});
    },
  });
  /** The person's language for names: "?lang=", else the first of Accept-Language, else German. */
  const languageOf = (request: Request) =>
    new URL(request.url).searchParams.get("lang") ??
    request.headers.get("accept-language")?.split(",")[0]?.split(";")[0]?.trim() ??
    "de";
  /** The same for the search, whose texts need a language that exists ("*" is none). */
  const searchLanguage = (request: Request) => {
    const language = languageOf(request);
    return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/iu.test(language) ? language : "de";
  };
  const person = async (request: Request) => (await options.rights.person?.(request)) ?? null;

  /** `<look>`, `<look>/logo/<id>`: for every page, without the Workbench's guard. */
  async function handleLook(request: Request, path: string, method: string) {
    const reading = method === "GET" || method === "HEAD";
    if (path === look) {
      if (reading) return json(await designs.look(await person(request)));
      if (method !== "PUT")
        return new Response(null, { status: 405, headers: { allow: "GET, HEAD, PUT" } });
      const who = await person(request);
      if (who === null) return json({ error: "not-signed-in" }, 401);
      await designs.choose(who, (await body(request)).id ?? null);
      return json(await designs.look(who));
    }
    if (path === `${look}/language`) {
      const who = await person(request);
      if (reading) return json(await languages.look(who, request.headers.get("accept-language")));
      if (method !== "PUT")
        return new Response(null, { status: 405, headers: { allow: "GET, HEAD, PUT" } });
      if (who === null) return json({ error: "not-signed-in" }, 401);
      await languages.choose(who, (await body(request)).language ?? null);
      return json(await languages.look(who, null));
    }
    if (path.startsWith(`${look}/texts/`)) {
      if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
      const texts = await languages.texts(decodeURIComponent(path.slice(`${look}/texts/`.length)));
      return texts ? json(texts) : json({ error: "language-unknown" }, 404);
    }
    if (path === `${look}/region`) {
      if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
      return json(await regions.region());
    }
    const id = path.slice(`${look}/logo/`.length);
    if (!path.startsWith(`${look}/logo/`) || !id || id.includes("/")) return null;
    if (!reading) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    const logo = await designs.logo(decodeURIComponent(id), (await person(request)) !== null);
    return new Response(logo.bytes, {
      headers: {
        "content-type": logo.mime,
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
        // An SVG opened on its own runs no script and loads nothing.
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }

  /** `<api>/designs…`: managing the designs, for people with the area "designs". */
  async function handleDesigns(request: Request, path: string, method: string) {
    const rest = path.slice(`${api}/designs`.length).split("/").filter(Boolean);
    const [id, part] = rest.map(decodeURIComponent);
    const allowed =
      rest.length === 0
        ? ["GET", "HEAD", "POST"]
        : rest.length === 1
          ? ["PUT", "DELETE"]
          : rest.length === 2 && part === "default"
            ? ["PUT"]
            : rest.length === 2 && part === "logo"
              ? ["PUT", "DELETE"]
              : null;
    if (!allowed) return null;
    if (!allowed.includes(method))
      return new Response(null, { status: 405, headers: { allow: allowed.join(", ") } });
    const result = await check(request);
    if ("answer" in result) return result.answer;
    const by = await actor(request);
    if (rest.length === 0)
      return method === "POST"
        ? json(await designs.create(await body(request), by), 201)
        : json(await designs.list());
    const which = id as string;
    if (part === "default") return json(await designs.setDefault(which, by));
    if (part === "logo") {
      if (method === "DELETE") return json(await designs.removeLogo(which, by));
      if (Number(request.headers.get("content-length") ?? 0) > LOGO_MAX)
        return json({ error: "logo-too-big" }, 413);
      return json(await designs.setLogo(which, new Uint8Array(await request.arrayBuffer()), by));
    }
    if (method === "DELETE") {
      await designs.remove(which, by);
      return new Response(null, { status: 204 });
    }
    return json(await designs.change(which, await body(request), by));
  }

  async function check(request: Request) {
    const managed = await options.rights.managedAreas(request);
    if (managed === false) return { answer: json({ error: "not-signed-in" }, 401) } as const;
    const path = new URL(request.url).pathname;
    const areas = areasOfRoute(rules, request.method, path);
    if (!mayUseRoute(managed, areas)) {
      logger.info(
        "Workbench route refused",
        { method: request.method, path },
        "workbench.log.line.route-refused",
      );
      return { answer: json({ error: "no-right" }, 403) } as const;
    }
    return { managed } as const;
  }

  return {
    rules,
    holidays,
    region: () => regions.region(),
    languages: () => languages.setting(),
    async language(request) {
      return (await languages.look(await person(request), request.headers.get("accept-language")))
        .language;
    },
    async guard(request) {
      const result = await check(request);
      return "answer" in result ? result.answer : null;
    },
    async handle(request) {
      const path = new URL(request.url).pathname;
      const method = request.method.toUpperCase();
      const reading = method === "GET" || method === "HEAD";
      try {
        if (path === look || path.startsWith(`${look}/`))
          return await handleLook(request, path, method);
        if (path === `${api}/designs` || path.startsWith(`${api}/designs/`))
          return await handleDesigns(request, path, method);
        if (path === `${api}/languages`) {
          if (!reading && method !== "PUT")
            return new Response(null, { status: 405, headers: { allow: "GET, HEAD, PUT" } });
          const result = await check(request);
          if ("answer" in result) return result.answer;
          return json(
            reading
              ? await languages.answer(languageOf(request))
              : await languages.save(
                  await body(request),
                  languageOf(request),
                  await actor(request),
                ),
          );
        }
        if (path === `${api}/region`) {
          if (!reading && method !== "PUT")
            return new Response(null, { status: 405, headers: { allow: "GET, HEAD, PUT" } });
          const result = await check(request);
          if ("answer" in result) return result.answer;
          return json(
            reading
              ? await regions.answer(languageOf(request))
              : await regions.save(await body(request), languageOf(request), await actor(request)),
          );
        }
      } catch (error) {
        if (error instanceof LanguageError)
          return json({ error: error.code, ...error.details }, error.status);
        if (error instanceof RegionError)
          return json({ error: error.code, problems: error.problems }, error.status);
        if (error instanceof DesignError)
          return json({ error: error.code, problems: error.problems }, error.status);
        throw error;
      }
      const routes: Record<string, "read" | "write" | "both" | "put"> = {
        [`${api}/frame`]: "read",
        [`${api}/counts`]: "read",
        [`${api}/search`]: "read",
        [`${api}/search/manual`]: "read",
        [`${api}/overview`]: "read",
        [`${api}/overview/reload`]: "write",
        [`${api}/overview/accept`]: "write",
        [`${api}/overview/lift`]: "write",
        [`${api}/overview/done`]: "write",
        [`${api}/view`]: "both",
        [`${api}/help`]: "put",
      };
      const kind = routes[path];
      if (!kind) return null;
      const allowed = {
        read: reading,
        write: method === "POST",
        both: reading || method === "PUT",
        put: method === "PUT",
      };
      if (!allowed[kind])
        return new Response(null, {
          status: 405,
          headers: {
            allow: { read: "GET, HEAD", write: "POST", both: "GET, HEAD, PUT", put: "PUT" }[kind],
          },
        });
      const result = await check(request);
      if ("answer" in result) return result.answer;
      const { managed } = result;
      if (path === `${api}/search`)
        return json(await search.load(request, managed, searchLanguage(request)));
      if (path === `${api}/search/manual`) {
        const language = searchLanguage(request);
        const start = manualHref(await help(), "", language);
        return json(await search.manual(language, options.app?.version ?? "", start));
      }
      try {
        if (path === `${api}/overview`) return json(await overview.load(request, managed));
        if (path === `${api}/overview/reload`)
          return json(
            await overview.reload(request, managed, await actor(request), await body(request)),
          );
        if (path === `${api}/overview/accept`)
          return json(
            await overview.accept(request, managed, await actor(request), await body(request)),
          );
        if (path === `${api}/overview/lift`)
          return json(await overview.lift(await actor(request), await body(request)));
        if (path === `${api}/overview/done`) {
          await overview.done(request, managed, await actor(request), await body(request));
          return new Response(null, { status: 204 });
        }
        if (path === `${api}/help`) {
          const mode = (await body(request)).mode;
          if (mode !== "online" && mode !== "offline")
            return json({ error: "online-or-offline" }, 422);
          await (options.store ?? fallbackStore).set(HELP, { mode });
          logger.info(
            "Workbench help switched",
            { mode, by: await actor(request) },
            "workbench.log.line.help-switched",
          );
          return json(await help());
        }
        if (path === `${api}/view`)
          return json(
            reading
              ? await views.load(await actor(request), managed)
              : await views.save(await actor(request), managed, await body(request)),
          );
      } catch (error) {
        if (error instanceof ViewError) return json({ error: error.code }, error.status);
        if (error instanceof OverviewError) return json({ error: error.code }, error.status);
        throw error;
      }
      const counts = await workbenchCounts(options.areas, counters, managed, logger, request);
      if (path === `${api}/counts`) return json(counts);
      const answer: FrameAnswer = { managed, counts, help: await help() };
      return json(answer);
    },
  };
}
