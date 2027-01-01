/**
 * The showcase app (#166): what an app on basis-app puts together. Its own strip on top, the
 * connection bar, the app bar (#181) with the work area "Rooms" next to the Workbench, and the
 * Workbench with the app's own areas next to the standard ones. Everything
 * here would look the same against a real server; only `main.tsx` puts the server in the browser.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  APP_BAR_TEXTS_DE,
  APP_BAR_TEXTS_EN,
  AppBar,
  CONNECTION_BAR_TEXTS_DE,
  CONNECTION_BAR_TEXTS_EN,
  ConnectionBar,
  MAINTENANCE_BAR_TEXTS_DE,
  MAINTENANCE_BAR_TEXTS_EN,
  MaintenanceBar,
  QUESTION_TEXTS_DE,
  QUESTION_TEXTS_EN,
  Questions,
  ask,
  type Reachability,
} from "@basis-app/ui";
import {
  AboutDialog,
  Assistant,
  BrandMark,
  CustomisePage,
  DesignEditor,
  DesignList,
  DiscoverPage,
  NewUser,
  ServiceAccountDetail,
  UserDetail,
  UserList,
  UsersLead,
  SignInProtection,
  PasswordOffSetting,
  ApprovalsPage,
  TrustedPeople,
  isSystemEntry,
  usersApi,
  useUsers,
  HealthPage,
  BackupPage,
  MaintenancePage,
  HiddenNote,
  LanguagesPage,
  LogDetail,
  LoggingPage,
  LogList,
  Overview,
  PackageList,
  PackagePage,
  ConnectionList,
  ConnectionPage,
  useConnections,
  connectionParts,
  connectionPresetOf,
  RegionPage,
  RightsPage,
  ServicesPage,
  AiAssistantList,
  AiAssistantPage,
  useAiAssistants,
  ToolList,
  CallList,
  callsOfHref,
  ApiKeyList,
  ApiKeyPage,
  useApiKeys,
  CallPage,
  CallsSettingsPage,
  useCalls,
  ToolPage,
  useTools,
  TipDetail,
  TipList,
  TipOfTheDay,
  TourDetail,
  TourList,
  TourPlayer,
  VersionsPage,
  Workbench,
  anchor,
  brandTitle,
  createTexts,
  designsApi,
  languageApi,
  languagesApi,
  lookApi,
  overviewApi,
  parseLocation,
  regionApi,
  useDesigns,
  useFrame,
  useWorkbenchSearch,
  fetchFrame,
  useLanguage,
  useLanguages,
  useLog,
  useLook,
  useNarrow,
  PHONE_UP_TO,
  useOverview,
  usePackages,
  useRegion,
  useView,
  viewApi,
  type AreaContent,
  type AreaList,
  type Discover,
  type AboutApp,
  type ReportProblemProps,
  type Router,
  MyAccountDialog,
  ReportDialog,
  errorsArea,
  MyDesign,
  MyLanguage,
  usePageBelow,
} from "@basis-app/workbench";
import { demoAccountFetcher } from "@basis-app/workbench/demo";
import { SHOWCASE_TEXTS } from "./texts.js";
import { showcaseAsk, showcaseManual } from "./assistant.js";
import { RoomList, RoomPage, useRooms } from "./Rooms.js";
import { Home } from "./Home.js";
import { BuildingBlocks, type StatusPlay } from "./Blocks.js";
import { Sample } from "./Sample.js";
import { SetupDemo } from "./Setup.js";
import type { ServerSession } from "../browser/fetch.js";

export interface AppProps {
  readonly areas: AreaList;
  /** Signed in at the image's server (#174); `null` on GitHub Pages, where the users are made up. */
  readonly session?: ServerSession | null;
  readonly router: Router;
  readonly discover: Discover;
  readonly reachability: Reachability;
  readonly status: StatusPlay;
  readonly version: string;
  /** Each page the person opens, for the details of a report. */
  readonly onPage: (path: string) => void;
  /** What goes along with "Report an error". */
  readonly reportDetails: ReportProblemProps["details"];
  /** Removes everything kept in this browser. */
  readonly restart: () => void;
}

const SOURCE = "https://github.com/motom001/basis-app/tree/main/examples/showcase";
const MANUAL = "https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.md";

export function App({
  areas,
  router,
  discover,
  reachability,
  status,
  version,
  onPage,
  reportDetails,
  restart,
  session = null,
}: AppProps) {
  // "My account" (#574) is a window with addresses of its own; the page below it stays.
  const accountBase = `${router.base}account`;
  const at = router.useLocation().pathname;
  const where = usePageBelow(
    router,
    (path) => path === accountBase || path.startsWith(`${accountBase}/`),
    `${router.base}rooms`,
  );
  // On GitHub Pages the account is made up as well.
  const [demoAccount] = useState(() => demoAccountFetcher());
  const [me, setMe] = useState<{ name: string; picture?: string | null }>({
    name: session?.name ?? "Anna Demo",
    ...(session ? { picture: session.picture } : {}),
  });
  const [open, setOpen] = useState<"report" | "about" | null>(null);
  const look = useLook(lookApi());
  const lang = useLanguage(languageApi());
  const language = lang.look?.language ?? (navigator.language.startsWith("de") ? "de" : "en");
  const texts = useMemo(
    () =>
      createTexts(language, {
        ...SHOWCASE_TEXTS,
        // Texts of an installed language pack for the chosen language.
        [language]: { ...SHOWCASE_TEXTS[language as "en" | "de"], ...lang.texts },
      }),
    [language, lang.texts],
  );
  const t = texts.t;
  const about: AboutApp = {
    name: t("showcase.name"),
    version,
    text: t("showcase.about"),
    licence: "Apache-2.0",
    source: SOURCE,
    manual: MANUAL,
  };
  const manual = useMemo(() => showcaseManual(language), [language]);
  const askManual = useMemo(() => showcaseAsk(language, manual), [language, manual]);
  const frame = useFrame(fetchFrame());
  // The rooms of the demo house stand in the Workbench's search beside its areas and settings (#577).
  const { rooms } = useRooms();
  const roomEntries = useMemo(
    () =>
      (rooms ?? []).map((r) => ({
        area: "rooms",
        id: r.id,
        title: r.name,
        ...(r.sensor ? { also: [r.sensor] } : {}),
      })),
    [rooms],
  );
  const search = useWorkbenchSearch({
    areas,
    texts,
    managed: frame.managed,
    entries: roomEntries,
  });
  const overview = useOverview(overviewApi());
  const view = useView(viewApi(), areas);
  const location = parseLocation(areas, where.pathname, where.search);
  const { area } = location;
  // The work area (#181): the rooms of the demo house, searched from the app bar.
  const workArea = `${router.base}rooms`;
  const inWorkArea = where.pathname === workArea || where.pathname.startsWith(`${workArea}/`);
  const [query, setQuery] = useState("");

  useEffect(() => onPage(where.pathname), [onPage, where.pathname]);
  useEffect(() => {
    if (location.redirect) router.go(location.redirect, true);
  }, [location.redirect, router]);
  useEffect(() => {
    document.documentElement.lang = language;
    const name = where.covered
      ? t("workbench.account.title")
      : inWorkArea
        ? t("showcase.rooms.title")
        : area === "overview"
          ? t("workbench.area.overview.name")
          : areas.get(area)
            ? t(`workbench.area.${area}.name`)
            : t("workbench.name");
    document.title = brandTitle(look.look?.brand, t("showcase.name"), name);
  }, [area, areas, inWorkArea, language, look.look?.brand, t, where.covered]);
  useEffect(() => {
    void discover.load();
  }, [discover, language]);

  const designs = useDesigns(designsApi());
  const region = useRegion(regionApi("/api/workbench", language));
  const languages = useLanguages(languagesApi("/api/workbench", language));
  const log = useLog({ visible: area === "log" });
  const callsOf = new URLSearchParams(where.search).get("who");
  const callsResult = new URLSearchParams(where.search).get("result");
  const calls = useCalls({ visible: area === "calls" || area === "call-log" });
  const apiKeys = useApiKeys({ visible: area === "api-keys" });
  const packages = usePackages({ visible: area === "packages" || area === "connections" });
  // The navigation lists the packages below "Connections" on every page, so they always load.
  const connections = useConnections(packages);
  const tools = useTools({ language: texts.language, visible: area === "tools" });
  const assistants = useAiAssistants({ texts, enabled: area === "ai-assistants" });
  const usersClient = useMemo(() => usersApi(), []);
  const users = useUsers(usersClient);
  const narrow = useNarrow(PHONE_UP_TO);
  const href = (to: string, entry?: string) => areas.href(to, entry);
  const areaName = (a: string) => (areas.get(a) ? t(`workbench.area.${a}.name`) : a);
  const start = `${router.base}workbench`;

  const content = (current: string, entry: string | undefined): AreaContent | null => {
    // Optional props stay away rather than `undefined` (exactOptionalPropertyTypes).
    const cur = entry === undefined ? {} : { current: entry };
    const at = entry === undefined ? {} : { id: entry };
    switch (current) {
      case "overview":
        // The overview fills the middle and the right column together.
        return {
          list: (
            <>
              <TipOfTheDay discover={discover} texts={texts} allHref={href("blocks")} />
              <Overview state={overview} texts={texts} />
            </>
          ),
        };
      case "customise":
        return {
          page: (
            <CustomisePage
              view={view}
              areas={areas}
              texts={texts}
              managed={frame.managed}
              sortable
            />
          ),
        };
      case "rooms":
        return {
          list: <RoomList texts={texts} {...cur} hrefOf={(r) => href("rooms", r)} />,
          page: (
            <RoomPage
              texts={texts}
              {...at}
              narrow={narrow}
              go={(r) => router.go(href("rooms", r ?? undefined))}
            />
          ),
        };
      case "blocks":
        return {
          page: (
            <BuildingBlocks
              setupHref={`${router.base}setup`}
              texts={texts}
              status={status}
              reachability={reachability}
              discover={discover}
              toursHref={href("tours")}
            />
          ),
        };
      case "packages":
        return {
          list: (
            <PackageList
              view={packages}
              texts={texts}
              {...cur}
              hrefOf={(p) => href("packages", p)}
              connections={connections.answer}
            />
          ),
          page: (
            <Sample texts={texts} what="packages">
              <PackagePage
                view={packages}
                texts={texts}
                {...at}
                narrow={narrow}
                hrefOf={(p) => href("packages", p)}
                connectionHref={(e, q) => href("connections", e) + (q ?? "")}
              />
            </Sample>
          ),
        };
      case "connections":
        return {
          list: (
            <ConnectionList
              connections={connections}
              texts={texts}
              {...cur}
              hrefOf={(e) => href("connections", e)}
              only={connectionPresetOf(where.search)?.package}
            />
          ),
          page: (
            <Sample texts={texts} what="packages">
              <ConnectionPage
                view={packages}
                connections={connections}
                texts={texts}
                entry={entry}
                narrow={narrow}
                hrefOf={(e) => href("connections", e)}
                packageHref={(p) => href("packages", p)}
                go={(to) => router.go(to)}
                preset={connectionPresetOf(where.search)}
              />
            </Sample>
          ),
        };
      case "tools":
        return {
          list: (
            <ToolList
              view={tools}
              texts={texts}
              {...cur}
              hrefOf={(e) => href("tools", e)}
              me="demo-admin"
            />
          ),
          page: (
            <Sample texts={texts} what="tools">
              <ToolPage
                view={tools}
                texts={texts}
                {...(entry === undefined ? {} : { entry })}
                narrow={narrow}
              />
            </Sample>
          ),
        };
      case "tours":
        return {
          list: <TourList texts={texts} {...cur} hrefOf={(k) => href("tours", k)} />,
          page: entry ? (
            <TourDetail
              texts={texts}
              id={entry}
              narrow={narrow}
              start={start}
              go={(k) => router.go(href("tours", k ?? undefined))}
            />
          ) : (
            <DiscoverPage discover={discover} texts={texts} areaName={areaName} />
          ),
        };
      case "tips":
        return {
          list: (
            <TipList texts={texts} {...cur} hrefOf={(k) => href("tips", k)} areaName={areaName} />
          ),
          page: entry ? (
            <TipDetail
              texts={texts}
              id={entry}
              narrow={narrow}
              start={start}
              go={(k) => router.go(href("tips", k ?? undefined))}
            />
          ) : (
            <DiscoverPage discover={discover} texts={texts} areaName={areaName} />
          ),
        };
      case "designs":
        return {
          list: (
            <DesignList
              state={designs}
              texts={texts}
              open={entry}
              href={(d) => href("designs", d)}
            />
          ),
          page: entry ? (
            <DesignEditor
              state={designs}
              id={entry}
              texts={texts}
              appName={t("showcase.name")}
              restore={() => void look.reload()}
              go={(to) => router.go(href("designs", to ?? undefined))}
            />
          ) : undefined,
        };
      case "region":
        return { page: <RegionPage state={region} texts={texts} /> };
      case "languages":
        return { page: <LanguagesPage state={languages} texts={texts} /> };
      case "calls":
        // Like the network panel of a browser (#322): the calls in the middle, one with its steps on the right.
        return {
          list: (
            <CallList
              view={calls}
              texts={texts}
              {...cur}
              hrefOf={(e) => href("calls", e)}
              {...(callsOf ? { who: callsOf } : {})}
              {...(callsResult ? { result: callsResult } : {})}
            />
          ),
          page: (
            <CallPage
              view={calls}
              texts={texts}
              {...(entry === undefined ? {} : { entry })}
              narrow={narrow}
              rightsHref={href("rights")}
              logHref={href("call-log")}
              connectionHref={(p, c) => (c ? href("connections", `${p}:${c}`) : null)}
              hrefOf={(e) => href("calls", e)}
              rightsApi="/api/rights"
            />
          ),
        };
      case "call-log":
        return {
          page: (
            <CallsSettingsPage view={calls} texts={texts} narrow={narrow} here={href("call-log")} />
          ),
        };
      case "log":
        return {
          list: <LogList log={log} texts={texts} {...cur} hrefOf={(e) => href("log", e)} />,
          page: (
            <LogDetail
              log={log}
              texts={texts}
              {...at}
              narrow={narrow}
              settingsHref={href("logging")}
            />
          ),
        };
      case "logging":
        return { page: <LoggingPage texts={texts} narrow={narrow} logHref={href("log")} /> };
      case "errors":
        return errorsArea({
          texts,
          entry,
          narrow,
          app: { name: t("showcase.name"), version, repository: "motom001/basis-app" },
          hrefOf: (e) => href("errors", e),
          onRemoved: () => router.go(href("errors")),
          nameOf: () => me.name,
        });
      case "users":
        return {
          list: (
            <UserList
              texts={texts}
              users={users}
              {...cur}
              me={session?.me ?? "demo-lea"}
              hrefOf={(e) => href("users", e)}
            />
          ),
          page:
            entry === "new" ? (
              <NewUser
                texts={texts}
                users={users}
                narrow={narrow}
                hrefOf={(e) => href("users", e)}
                onClose={() => router.go(href("users"))}
              />
            ) : entry && isSystemEntry(entry) ? (
              <ServiceAccountDetail
                texts={texts}
                users={users}
                entry={entry}
                narrow={narrow}
                hrefOf={(e) => href("users", e)}
                rightsHref={href("rights")}
                assistantHref={(id) => href("ai-assistants", id)}
                onRemoved={() => router.go(href("users"))}
              />
            ) : entry ? (
              <UserDetail
                texts={texts}
                users={users}
                id={entry}
                areas={areas}
                me={session?.me ?? "demo-lea"}
                viewerManagesAll={session?.managesAll ?? true}
                narrow={narrow}
                onRemoved={() => router.go(href("users"))}
                {...(session ? { signInAs: "/signin/as" } : {})}
              />
            ) : (
              <UsersLead texts={texts} narrow={narrow}>
                <SignInProtection texts={texts} passkeysApi="/api/passkeys/requirement" />
                <PasswordOffSetting texts={texts} />
              </UsersLead>
            ),
        };
      case "versions":
        return { page: <VersionsPage texts={texts} narrow={narrow} /> };
      case "approvals":
        return { page: <ApprovalsPage texts={texts} narrow={narrow} /> };
      case "maintenance-mode":
        return { page: <MaintenancePage texts={texts} narrow={narrow} /> };
      case "health":
        return {
          page: (
            <Sample texts={texts} what="health">
              <HealthPage texts={texts} narrow={narrow} every={0} />
            </Sample>
          ),
        };
      case "rights":
        return {
          page: (
            <Sample texts={texts} what="rights">
              <RightsPage
                texts={texts}
                narrow={narrow}
                packageHref={(name) => href("packages", name)}
              />
            </Sample>
          ),
        };
      case "backup":
        return {
          page: (
            <Sample texts={texts} what="backup">
              <BackupPage texts={texts} narrow={narrow} offsiteApi="/api/backup/offsite" />
              <TrustedPeople texts={texts} sheetHref="#" />
            </Sample>
          ),
        };
      case "ai-assistants":
        return {
          // Three columns like Users (#324): the help and the connected ones in the middle.
          list: (
            <AiAssistantList
              view={assistants}
              texts={texts}
              {...cur}
              hrefOf={(e) => href("ai-assistants", e)}
            />
          ),
          page: (
            <AiAssistantPage
              view={assistants}
              texts={texts}
              app="Showcase"
              {...(entry === undefined ? {} : { entry })}
              narrow={narrow}
              rightsHref={href("rights")}
              rightsApi="/api/rights"
              callsHref={(a) => callsOfHref(href("calls"), "assistant", a.id)}
              hrefOf={(e) => href("ai-assistants", e)}
              go={(to) => router.go(to)}
            />
          ),
        };
      case "api-keys":
        return {
          list: (
            <ApiKeyList view={apiKeys} texts={texts} {...cur} hrefOf={(e) => href("api-keys", e)} />
          ),
          page: (
            <ApiKeyPage
              view={apiKeys}
              texts={texts}
              {...(entry === undefined ? {} : { entry })}
              narrow={narrow}
              here={href("api-keys", entry)}
            />
          ),
        };
      case "services":
        return {
          page: (
            <Sample texts={texts} what="services">
              <ServicesPage texts={texts} narrow={narrow} />
            </Sample>
          ),
        };
      default:
        return null;
    }
  };

  const languageChoice = (code: string, label: string): ReactNode => (
    <button
      type="button"
      className="showcase-bar__lang"
      aria-pressed={language === code}
      onClick={() => {
        void lang.choose(code).then(() => discover.load());
      }}
    >
      {label}
    </button>
  );

  // The setup of an app (#524) fills the page: before it there is no Workbench and no account.
  if (where.pathname === `${router.base}setup`)
    return <SetupDemo texts={texts} onLeave={() => router.go(href("blocks"))} />;

  return (
    <div className="showcase">
      <header className="showcase-bar" {...anchor("showcase.bar")}>
        <a className="showcase-bar__brand" href={start}>
          <BrandMark brand={look.look?.brand} name={t("showcase.name")} />
        </a>
        <nav className="showcase-bar__links" aria-label={t("showcase.bar.label")}>
          <span
            role="group"
            aria-label={t("showcase.bar.language")}
            className="showcase-bar__langs"
          >
            {languageChoice("de", "DE")}
            {languageChoice("en", "EN")}
          </span>
          <a href={MANUAL} target="_blank" rel="noreferrer">
            {t("showcase.bar.manual")} ↗
          </a>
          <a href={SOURCE} target="_blank" rel="noreferrer">
            {t("showcase.bar.source")} ↗
          </a>
          <button
            type="button"
            className="showcase-bar__restart"
            onClick={async () => {
              const yes = t("showcase.bar.restart");
              const title = t("showcase.bar.restart.title");
              const text = t("showcase.bar.restart.ask");
              if (await ask({ title, text, yes, danger: true })) restart();
            }}
          >
            {t("showcase.bar.restart")}
          </button>
        </nav>
      </header>
      <p className="showcase-banner" role="note">
        <strong>{t("showcase.banner.title")}</strong>{" "}
        {t(session ? "showcase.bar.note-server" : "showcase.bar.note")}
      </p>
      <ConnectionBar
        reachability={reachability}
        appName={t("showcase.name")}
        texts={language === "de" ? CONNECTION_BAR_TEXTS_DE : CONNECTION_BAR_TEXTS_EN}
        reload={() => status.reload()}
      />
      <MaintenanceBar
        admin
        href={href("maintenance-mode")}
        reachability={reachability}
        texts={language === "de" ? MAINTENANCE_BAR_TEXTS_DE : MAINTENANCE_BAR_TEXTS_EN}
      />
      <AppBar
        brand={<BrandMark brand={look.look?.brand} name={t("showcase.name")} />}
        home={start}
        appName={t("showcase.name")}
        areas={[
          { id: "rooms", label: t("showcase.rooms.title"), href: workArea },
          { id: "workbench", label: t("workbench.name"), href: start },
        ]}
        current={inWorkArea ? "rooms" : "workbench"}
        {...(inWorkArea
          ? {
              search: {
                value: query,
                onChange: setQuery,
                label: t("showcase.search.label"),
                placeholder: t("showcase.search.placeholder"),
              },
              action: (
                <a
                  className="ba-button ba-button--create ba-button--small"
                  href={href("rooms", "new")}
                >
                  {t("showcase.action.new")}
                </a>
              ),
            }
          : { search })}
        account={{
          name: me.name,
          picture: me.picture ?? null,
          accountHref: accountBase,
          report: { onSelect: () => setOpen("report") },
          about: { onSelect: () => setOpen("about") },
        }}
        texts={language === "de" ? APP_BAR_TEXTS_DE : APP_BAR_TEXTS_EN}
      />
      <main className={inWorkArea ? "showcase-main showcase-main--work" : "showcase-main"}>
        {inWorkArea ? (
          <Home
            texts={texts}
            query={query}
            home={workArea}
            entry={
              inWorkArea && where.pathname !== workArea
                ? decodeURIComponent(where.pathname.slice(workArea.length + 1))
                : undefined
            }
            floor={new URLSearchParams(where.search).get("floor")}
            setUpHref={(r) => href("rooms", r)}
          />
        ) : (
          <Workbench
            areas={areas}
            texts={texts}
            location={location}
            frame={frame}
            notices={overview.notices}
            shown={view.shown}
            order={view.order}
            navNote={<HiddenNote view={view} areas={areas} texts={texts} managed={frame.managed} />}
            content={content}
            parts={{
              connections: connectionParts(
                connections.answer,
                texts,
                (e) => href("connections", e),
                area === "connections"
                  ? { entry: location.id, only: connectionPresetOf(where.search)?.package }
                  : {},
              ),
            }}
            person="you"
            storagePrefix="basis-app-showcase:"
          />
        )}
      </main>
      {where.covered && (
        <MyAccountDialog
          texts={texts}
          {...(session ? {} : { fetcher: demoAccount })}
          {...accountPlace(at.slice(accountBase.length))}
          hrefOf={(g, i) => `${accountBase}/${g}${i ? `/${i}` : ""}`}
          onSection={(g, i) => router.go(`${accountBase}/${g}${i ? `/${i}` : ""}`)}
          onClose={() => router.go(where.path)}
          onAccount={(a) =>
            setMe({
              name: a.account.name || a.account.email,
              ...(a.picture === undefined ? {} : { picture: a.picture }),
            })
          }
          hide={session ? ["passkeys", "keys", "apps", "packages"] : []}
          language={<MyLanguage look={lang.look} choose={lang.choose} texts={texts} />}
          display={<MyDesign look={look.look} choose={look.choose} texts={texts} />}
          discover={discover}
          person="you"
          columns={["work", "workbench", "account"]}
          storagePrefix="basis-app-showcase:"
          about={about}
        />
      )}
      {open === "report" && (
        <ReportDialog texts={texts} details={reportDetails} onClose={() => setOpen(null)} />
      )}
      {open === "about" && (
        <AboutDialog
          texts={texts}
          app={about}
          logo={look.look?.brand.logo}
          onClose={() => setOpen(null)}
        />
      )}
      <Questions texts={language === "de" ? QUESTION_TEXTS_DE : QUESTION_TEXTS_EN} />
      <TourPlayer discover={discover} texts={texts} />
      <Assistant
        texts={texts}
        discover={discover}
        allTipsHref={href("tours")}
        manual={manual}
        ask={askManual}
      />
    </div>
  );
}

/** Group and item of "My account" from the rest of its address, such as "/security/passkeys". */
function accountPlace(rest: string): { section?: string; item?: string } {
  const [section, item] = rest.split("/").filter(Boolean);
  return { ...(section ? { section } : {}), ...(item ? { item } : {}) };
}
