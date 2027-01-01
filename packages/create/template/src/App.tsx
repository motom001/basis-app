/** The page: connection bar, app bar, the work area, the Workbench, and "My account" as a window over them. */
import { useEffect, useMemo, useState } from "react";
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
  type Reachability,
} from "@basis-app/ui";
import {
  AboutDialog,
  BrandMark,
  CustomisePage,
  DesignEditor,
  DesignList,
  HealthPage,
  HiddenNote,
  LanguagesPage,
  LogDetail,
  LoggingPage,
  LogList,
  MaintenancePage,
  NewUser,
  Overview,
  PHONE_UP_TO,
  RegionPage,
  ReportDialog,
  SetUpNotice,
  UserDetail,
  UserList,
  UsersLead,
  VersionsPage,
  WorkArea,
  Workbench,
  brandTitle,
  createTexts,
  designsApi,
  errorsArea,
  fetchFrame,
  languageApi,
  languagesApi,
  lookApi,
  overviewApi,
  parseLocation,
  regionApi,
  useDesigns,
  useFrame,
  useLanguage,
  useLanguages,
  useLog,
  useLook,
  useNarrow,
  useOverview,
  usePageBelow,
  useRegion,
  useUsers,
  useView,
  useWorkbenchSearch,
  usersApi,
  viewApi,
  type AreaContent,
  type Router,
  type Texts,
  type Where,
} from "@basis-app/workbench";
import { repository } from "../package.json";
import { isAccountPage } from "../shared/account.ts";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";
import { areas } from "../shared/areas.ts";
import { TEXTS } from "../shared/texts.ts";
import { isWorkPage, WORK, workEntry, workHref } from "../shared/work.ts";
import { ABOUT } from "./about.ts";
import { AccountWindow } from "./Account.tsx";
import { NoteList, NotePage } from "./Notes.tsx";
import { reportDetails, trail } from "./report.ts";
import { version } from "./version.ts";

/** What `GET /api/account` says about the signed-in person. */
export interface Me {
  readonly account: { readonly id: string; readonly name: string; readonly email: string };
  /** Address of the profile picture; null shows the initials. */
  readonly picture?: string | null | undefined;
  readonly adminAreas: readonly string[] | null;
  /** Required by the sign-in protection and not set up yet. */
  readonly setUp?: "passkey" | "second-factor" | null;
}

interface AreaProps {
  readonly texts: Texts;
  readonly entry: string | undefined;
  readonly narrow: boolean;
  readonly router: Router;
  readonly me: Me;
}

// One client each for the whole page, so nothing is loaded twice.
const api = {
  look: lookApi(),
  language: languageApi(),
  overview: overviewApi(),
  view: viewApi(),
  designs: designsApi(),
  users: usersApi(),
};
const loadFrame = fetchFrame();
const href = (area: string, entry?: string) => areas.href(area, entry);
// A missing entry is left out instead of `undefined` (exactOptionalPropertyTypes).
const current = (entry: string | undefined) => (entry === undefined ? {} : { current: entry });
const idOf = (entry: string | undefined) => (entry === undefined ? {} : { id: entry });

export function App({
  router,
  reachability,
  me: start,
}: {
  readonly router: Router;
  readonly reachability: Reachability;
  readonly me: Me;
}) {
  // Name and picture may change in "My account".
  const [me, setMe] = useState(start);
  // "My account" is a window: the page below stays the one the person came from.
  const below = usePageBelow(router, isAccountPage, WORK);
  const working = isWorkPage(below.pathname);
  // The Workbench is for people who manage something; the server checks the same.
  const manages = me.adminAreas === null || me.adminAreas.length > 0;
  const look = useLook(api.look);
  const own = useLanguage(api.language);
  const { look: chosen, texts: packs } = own;
  const language = chosen?.language ?? (navigator.language.startsWith("de") ? "de" : "en");
  const texts = useMemo(() => createTexts(language, { ...TEXTS, ...packs }), [language, packs]);
  const search = useWorkbenchSearch({ areas, texts, managed: me.adminAreas });
  const german = language.startsWith("de");
  const account = below.covered;
  const brand = look.look?.brand;
  // The two windows of the menu under the person's name.
  const [open, setOpen] = useState<"report" | "about" | null>(null);

  useEffect(() => trail.visit(below.pathname), [below.pathname]);

  useEffect(() => {
    document.documentElement.lang = language;
    // The Workbench names its own pages.
    if (account || working)
      document.title = brandTitle(
        brand,
        APP.name,
        texts.t(account ? "workbench.account.title" : "app.work"),
      );
  }, [account, brand, language, texts, working]);

  return (
    <div className="app">
      <ConnectionBar
        reachability={reachability}
        appName={APP.name}
        texts={german ? CONNECTION_BAR_TEXTS_DE : CONNECTION_BAR_TEXTS_EN}
      />
      <MaintenanceBar
        admin={manages}
        {...(areas.mayOpen(me.adminAreas, "maintenance-mode")
          ? { href: href("maintenance-mode") }
          : {})}
        onSignedOut={() => window.location.assign("/signin")}
        reachability={reachability}
        texts={german ? MAINTENANCE_BAR_TEXTS_DE : MAINTENANCE_BAR_TEXTS_EN}
      />
      <AppBar
        brand={<BrandMark brand={brand} name={APP.name} />}
        home={WORK}
        appName={APP.name}
        areas={[
          { id: "work", label: texts.t("app.work"), href: WORK },
          ...(manages
            ? [{ id: "workbench", label: texts.t("workbench.name"), href: "/workbench" }]
            : []),
        ]}
        current={working ? "work" : "workbench"}
        // Give the work area a search of its own as soon as there is enough to look for.
        {...(working ? {} : { search })}
        account={{
          name: me.account.name,
          detail: me.account.email,
          id: me.account.id,
          picture: me.picture ?? null,
          accountHref: "/account",
          // Reports arrive in the area "errors" of the Workbench: keep both or neither.
          report: { onSelect: () => setOpen("report") },
          about: { onSelect: () => setOpen("about") },
          signOut: () => void signOut(),
        }}
        texts={german ? APP_BAR_TEXTS_DE : APP_BAR_TEXTS_EN}
      />
      <SetUpNotice texts={texts} needs={me.setUp} />
      <main className="app-main">
        {working ? (
          <WorkPage
            router={router}
            texts={texts}
            entry={workEntry(below.pathname)}
            person={me.account.id}
          />
        ) : (
          <WorkbenchPage
            router={router}
            where={below}
            titled={!account}
            me={me}
            texts={texts}
            look={look}
          />
        )}
      </main>
      {account && (
        <AccountWindow
          texts={texts}
          router={router}
          below={below.path}
          onAccount={({ account: { id, name, email }, picture }) =>
            setMe((old) => ({ ...old, account: { id, name, email }, picture }))
          }
          person={me.account.id}
          look={look}
          language={own}
        />
      )}
      {open === "report" && (
        <ReportDialog texts={texts} details={reportDetails} onClose={() => setOpen(null)} />
      )}
      {open === "about" && (
        <AboutDialog texts={texts} app={ABOUT} logo={brand?.logo} onClose={() => setOpen(null)} />
      )}
      {/* `ask()` of @basis-app/ui shows its questions here. */}
      <Questions texts={german ? QUESTION_TEXTS_DE : QUESTION_TEXTS_EN} />
    </div>
  );
}

/** The work area in two columns: the notes and the chosen one. `views` adds a third on the left. */
function WorkPage({
  router,
  texts,
  entry,
  person,
}: {
  readonly router: Router;
  readonly texts: Texts;
  readonly entry: string | undefined;
  readonly person: string;
}) {
  const narrow = useNarrow(PHONE_UP_TO);
  return (
    <WorkArea
      name={texts.t("app.work")}
      texts={texts}
      open={entry}
      home={WORK}
      list={<NoteList texts={texts} {...current(entry)} hrefOf={workHref} />}
      page={
        <NotePage
          texts={texts}
          {...idOf(entry)}
          narrow={narrow}
          go={(id) => router.go(workHref(id ?? undefined))}
        />
      }
      person={person}
      storagePrefix={STORAGE_PREFIX}
      support={APP.sponsor}
    />
  );
}

/** The Workbench with the content of its areas. */
function WorkbenchPage({
  router,
  where,
  titled,
  me,
  texts,
  look,
}: {
  readonly router: Router;
  readonly where: Where;
  /** The title of the window is the Workbench's to set, not of a window over it. */
  readonly titled: boolean;
  readonly me: Me;
  readonly texts: Texts;
  readonly look: ReturnType<typeof useLook>;
}) {
  const location = parseLocation(areas, where.pathname, where.search);
  const { area } = location;
  const frame = useFrame(loadFrame);
  const overview = useOverview(api.overview);
  const view = useView(api.view, areas);
  const narrow = useNarrow(PHONE_UP_TO);
  const users = useUsers(api.users);
  const designs = useDesigns(api.designs);
  const log = useLog({ visible: area === "log" });

  useEffect(() => {
    if (location.redirect) router.go(location.redirect, true);
  }, [location.redirect, router]);
  useEffect(() => {
    if (!titled) return;
    const title = areas.get(area) ? `workbench.area.${area}.name` : "workbench.name";
    document.title = brandTitle(look.look?.brand, APP.name, texts.t(title));
  }, [area, look.look?.brand, texts, titled]);

  const mayManage = (path: string) => frame.managed === null || !!frame.managed?.includes(path);
  // The log knows accounts by their id.
  const nameOf = (id: string) => users.list?.find((u) => u.id === id)?.name ?? id;

  const content = (path: string, entry: string | undefined): AreaContent | null => {
    const props: AreaProps = { texts, entry, narrow, router, me };
    switch (path) {
      case "overview":
        return { list: <Overview state={overview} texts={texts} /> };
      case "customise":
        return {
          page: (
            <CustomisePage view={view} areas={areas} texts={texts} managed={frame.managed ?? []} />
          ),
        };
      case "users":
        return {
          list: (
            <UserList
              texts={texts}
              users={users}
              {...current(entry)}
              me={me.account.id}
              hrefOf={(id) => href("users", id)}
            />
          ),
          page: <UsersPage {...props} users={users} />,
        };
      case "region":
        return { page: <RegionArea {...props} /> };
      case "languages":
        return { page: <LanguagesArea {...props} /> };
      case "designs":
        return {
          list: (
            <DesignList
              state={designs}
              texts={texts}
              open={entry}
              href={(id) => href("designs", id)}
            />
          ),
          page: entry ? (
            <DesignEditor
              state={designs}
              id={entry}
              texts={texts}
              appName={APP.name}
              restore={() => void look.reload()}
              go={(id) => router.go(href("designs", id ?? undefined))}
            />
          ) : undefined,
        };
      case "log":
        return {
          list: (
            <LogList
              log={log}
              texts={texts}
              {...current(entry)}
              hrefOf={(id) => href("log", id)}
              nameOf={nameOf}
            />
          ),
          page: (
            <LogDetail
              log={log}
              texts={texts}
              {...idOf(entry)}
              narrow={narrow}
              nameOf={nameOf}
              {...(mayManage("logging") ? { settingsHref: href("logging") } : {})}
            />
          ),
        };
      case "logging":
        return {
          page: (
            <LoggingPage
              texts={texts}
              narrow={narrow}
              {...(mayManage("log") ? { logHref: href("log") } : {})}
            />
          ),
        };
      case "errors":
        return errorsArea({
          texts,
          entry,
          narrow,
          app: { name: APP.name, version, repository },
          hrefOf: (id) => href("errors", id),
          onRemoved: () => router.go(href("errors")),
          nameOf: (id) => users.list?.find((a) => a.id === id)?.name ?? id,
        });
      case "health":
        return { page: <HealthPage texts={texts} narrow={narrow} /> };
      case "maintenance-mode":
        return { page: <MaintenancePage texts={texts} narrow={narrow} /> };
      case "versions":
        return { page: <VersionsPage texts={texts} narrow={narrow} /> };
      default:
        return null;
    }
  };

  return (
    <Workbench
      areas={areas}
      texts={texts}
      location={location}
      frame={frame}
      notices={overview.notices}
      shown={view.shown}
      navNote={<HiddenNote view={view} areas={areas} texts={texts} managed={frame.managed} />}
      content={content}
      person={me.account.id}
      storagePrefix={STORAGE_PREFIX}
    />
  );
}

async function signOut() {
  await fetch("/signout", { method: "POST" });
  window.location.assign("/signin");
}

function UsersPage({
  texts,
  entry,
  narrow,
  router,
  me,
  users,
}: AreaProps & { readonly users: ReturnType<typeof useUsers> }) {
  if (entry === "new")
    return (
      <NewUser
        texts={texts}
        users={users}
        narrow={narrow}
        hrefOf={(id) => href("users", id)}
        onClose={() => router.go(href("users"))}
      />
    );
  if (entry)
    return (
      <UserDetail
        texts={texts}
        users={users}
        id={entry}
        areas={areas}
        me={me.account.id}
        viewerManagesAll={me.adminAreas === null}
        narrow={narrow}
        onRemoved={() => router.go(href("users"))}
      />
    );
  // Sign-in protection comes along with the users: the Workbench shows its page by itself.
  return <UsersLead texts={texts} narrow={narrow} />;
}

function RegionArea({ texts }: AreaProps) {
  const client = useMemo(() => regionApi("/api/workbench", texts.language), [texts.language]);
  return <RegionPage state={useRegion(client)} texts={texts} />;
}

function LanguagesArea({ texts }: AreaProps) {
  const client = useMemo(() => languagesApi("/api/workbench", texts.language), [texts.language]);
  return <LanguagesPage state={useLanguages(client)} texts={texts} />;
}
