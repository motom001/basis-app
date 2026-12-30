/** The page: connection bar, app bar and the Workbench with the app's own area and the standard ones. */
import { useEffect, useMemo } from "react";
import {
  APP_BAR_TEXTS_DE,
  APP_BAR_TEXTS_EN,
  AppBar,
  CONNECTION_BAR_TEXTS_DE,
  CONNECTION_BAR_TEXTS_EN,
  ConnectionBar,
  type Reachability,
} from "@basis-app/ui";
import {
  BrandMark,
  CustomisePage,
  DesignEditor,
  DesignList,
  ErrorDetail,
  ErrorList,
  ErrorsLead,
  HiddenNote,
  LanguagesPage,
  LogDetail,
  LogList,
  NewUser,
  Overview,
  PHONE_UP_TO,
  RegionPage,
  SignInProtection,
  UserDetail,
  UserList,
  UsersLead,
  VersionsPage,
  Workbench,
  brandTitle,
  createTexts,
  designsApi,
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
  useRegion,
  useUsers,
  useView,
  usersApi,
  viewApi,
  type AreaContent,
  type Router,
  type Texts,
} from "@basis-app/workbench";
import { repository, version } from "../package.json";
import { isAccountPage } from "../shared/account.ts";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";
import { areas } from "../shared/areas.ts";
import { TEXTS } from "../shared/texts.ts";
import { AccountPage } from "./Account.tsx";
import { NoteList, NotePage } from "./Notes.tsx";

/** What `GET /api/account` says about the signed-in person. */
export interface Me {
  readonly account: { readonly id: string; readonly name: string; readonly email: string };
  readonly adminAreas: readonly string[] | null;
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
  me,
}: {
  readonly router: Router;
  readonly reachability: Reachability;
  readonly me: Me;
}) {
  const { pathname } = router.useLocation();
  const look = useLook(api.look);
  const own = useLanguage(api.language);
  const { look: chosen, texts: packs } = own;
  const language = chosen?.language ?? (navigator.language.startsWith("de") ? "de" : "en");
  const texts = useMemo(() => createTexts(language, { ...TEXTS, ...packs }), [language, packs]);
  const german = language.startsWith("de");
  const account = isAccountPage(pathname);
  const brand = look.look?.brand;

  useEffect(() => {
    document.documentElement.lang = language;
    if (account) document.title = brandTitle(brand, APP.name, texts.t("workbench.account.title"));
  }, [account, brand, language, texts]);

  return (
    <div className="app">
      <ConnectionBar
        reachability={reachability}
        appName={APP.name}
        texts={german ? CONNECTION_BAR_TEXTS_DE : CONNECTION_BAR_TEXTS_EN}
      />
      <AppBar
        brand={<BrandMark brand={brand} name={APP.name} />}
        home="/workbench"
        appName={APP.name}
        areas={[]}
        account={{
          name: me.account.name,
          detail: me.account.email,
          accountHref: "/account",
          signOut: () => void signOut(),
        }}
        texts={german ? APP_BAR_TEXTS_DE : APP_BAR_TEXTS_EN}
      />
      <main className="app-main">
        {account ? (
          <AccountPage
            texts={texts}
            router={router}
            person={me.account.id}
            look={look}
            language={own}
          />
        ) : (
          <WorkbenchPage router={router} me={me} texts={texts} look={look} />
        )}
      </main>
    </div>
  );
}

/** The Workbench with the content of its areas. */
function WorkbenchPage({
  router,
  me,
  texts,
  look,
}: {
  readonly router: Router;
  readonly me: Me;
  readonly texts: Texts;
  readonly look: ReturnType<typeof useLook>;
}) {
  const where = router.useLocation();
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
    const title = areas.get(area) ? `workbench.area.${area}.name` : "workbench.name";
    document.title = brandTitle(look.look?.brand, APP.name, texts.t(title));
  }, [area, look.look?.brand, texts]);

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
      case "notes":
        return {
          list: <NoteList texts={texts} {...current(entry)} hrefOf={(id) => href("notes", id)} />,
          page: (
            <NotePage
              texts={texts}
              {...idOf(entry)}
              narrow={narrow}
              go={(id) => router.go(href("notes", id ?? undefined))}
            />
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
            <LogList log={log} texts={texts} {...current(entry)} hrefOf={(id) => href("log", id)} />
          ),
          page: <LogDetail log={log} texts={texts} {...idOf(entry)} narrow={narrow} />,
        };
      case "errors":
        return {
          list: <ErrorList texts={texts} {...current(entry)} hrefOf={(id) => href("errors", id)} />,
          page: entry ? (
            <ErrorDetail
              texts={texts}
              id={entry}
              narrow={narrow}
              app={{ name: APP.name, version, repository }}
              onRemoved={() => router.go(href("errors"))}
            />
          ) : (
            <ErrorsLead texts={texts} narrow={narrow} />
          ),
        };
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
  return (
    <UsersLead texts={texts} narrow={narrow}>
      <SignInProtection texts={texts} />
    </UsersLead>
  );
}

function RegionArea({ texts }: AreaProps) {
  const client = useMemo(() => regionApi("/api/workbench", texts.language), [texts.language]);
  return <RegionPage state={useRegion(client)} texts={texts} />;
}

function LanguagesArea({ texts }: AreaProps) {
  const client = useMemo(() => languagesApi("/api/workbench", texts.language), [texts.language]);
  return <LanguagesPage state={useLanguages(client)} texts={texts} />;
}
