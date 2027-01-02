import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Button,
  ButtonRow,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Dialog,
  DialogStep,
  DialogSteps,
  Disclosure,
  EntryList,
  Facts,
  ListEntry,
  Markdown,
  Notice,
  SectionTitle,
  TabPanel,
  Tabs,
  Tag,
  type Tone,
  ListHead,
  sameState,
} from "@basis-app/ui";
import { countsChangedOnChange } from "../web/changed.js";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { LookupField } from "./LookupField.js";
import {
  confirmationsOf,
  isPackagePage,
  localName,
  matches,
  offeredPackages,
  PACKAGE_PAGES,
  packageRows,
  resultCounts,
  size,
  versionTexts,
  type CallResult,
  type CatalogueVersion,
  type FetchedCatalogue,
  type HistoryEntry,
  type LookupResult,
  type HistoryLine,
  type InstallPlan,
  type InstalledPackage,
  type InstancesAnswer,
  type ConnectionCheck,
  type PackageItemAnswer,
  type PackageUsersAnswer,
  type PackageRow,
  type PackageUsage,
  type PackageTest,
  type PackageSettings,
  type KnownNetwork,
  type AddressCertificate,
  type PairingDevice,
  type PairingResult,
  type TrustedCertificateEntry,
  type SettingValue,
  type TestResult,
  fileTypeFits,
  type PackagesAnswer,
  type RemovePlan,
  type RunResult,
  type Source,
  type NewVersion,
  type UpdateSearch,
} from "./packages.js";
import { browserFetch } from "../web/fetch.js";
import { checkRange, rangeEntries } from "@basis-app/packages/ranges";
import { NEW_CONNECTION, connectionEntry, connectionPresetQuery } from "./connections.js";
import { ConnectionMark } from "./ConnectionMark.js";
import { useUnsavedSettings } from "./unsaved.js";

/**
 * Workbench → Build → Packages (#54 to #58). After Ablago (motom001/dms), paths
 * web/src/werkbank/Pakete.tsx, PaketeVerfuegbar.tsx, PaketeAlle.tsx, PaketAnzeigen.tsx,
 * PaketVorschau.tsx, PaketVerlauf.tsx, PaketeDazuholen.tsx, PaketAktionen.tsx, PaketDaten.tsx and
 * PaketAblauf.tsx, on the server routes of `createPackagesServer`.
 *
 * In the middle the packages, installed and (after "Fetch catalogue") available, with search and
 * categories; on the right the chosen package, or the preview of a step, the catalogues, the
 * history or the upload. The page itself fetches nothing from a catalogue; an app may do so when the area opens
 * (`fetchCatalogues(false, { quiet: true })`).
 *
 * `usePackages` holds the state; the app calls it once and gives it to `PackageList` and
 * `PackagePage`.
 */
export interface UsePackagesOptions {
  readonly api?: string;
  readonly fetcher?: typeof fetch;
  /** Loads only while the area is open. */
  readonly visible?: boolean;
}

/** An answer of the server that is not OK: its message (translated by the package manager). */
export class PackageRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "PackageRequestError";
  }
}

type Plan = InstallPlan | RemovePlan;

/**
 * Why something could not be loaded, so the notice names it: the server is not reachable (it may be
 * restarting), the sign-in ran out, or the server answered with an error.
 */
export type LoadFailure =
  | { readonly kind: "offline" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "server"; readonly reason: string };

export function loadFailure(e: unknown): LoadFailure {
  if (e instanceof PackageRequestError) {
    if (e.status === 401) return { kind: "signed-out" };
    // A proxy in front of a restarting app answers 502 to 504.
    if (e.status >= 502 && e.status <= 504) return { kind: "offline" };
    return { kind: "server", reason: e.message };
  }
  return { kind: "offline" };
}

/** One notice for a failed load, with its reason and a button to try again. */
function LoadFailed({
  texts,
  failure,
  retry,
}: {
  texts: Texts;
  failure: LoadFailure;
  retry?: (() => void) | undefined;
}) {
  const t = texts.t;
  const text =
    failure.kind === "server"
      ? t("workbench.packages.failed.server", { reason: failure.reason })
      : t(`workbench.packages.failed.${failure.kind}`);
  return (
    <Notice tone="bad">
      {text}
      {retry && (
        <>
          {" "}
          <Button small kind="link" onClick={retry}>
            {t("workbench.packages.failed.retry")}
          </Button>
        </>
      )}
    </Notice>
  );
}

export function usePackages({
  api = "/api/workbench",
  fetcher = browserFetch,
  visible = true,
}: UsePackagesOptions = {}) {
  const base = `${api}/packages`;
  const [answer, setAnswer] = useState<PackagesAnswer | null>(null);
  const [failed, setFailed] = useState<LoadFailure | null>(null);
  const [catalogues, setCatalogues] = useState<{
    readonly list: readonly FetchedCatalogue[];
    readonly fetched: string;
    /** Newer versions of installed packages in these catalogues. */
    readonly updates: readonly NewVersion[];
  } | null>(null);
  /** The app fetches the catalogue by itself; nobody pressed the button. */
  const [fetchingQuietly, setFetchingQuietly] = useState(false);
  const fetches = useRef(0);
  const [search, setSearch] = useState<UpdateSearch | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetcher(`${base}${path}`, {
        credentials: "same-origin",
        ...init,
        headers: {
          accept: "application/json",
          ...(typeof init?.body === "string" ? { "content-type": "application/json" } : {}),
          ...(init?.body instanceof Blob ? { "content-type": "application/octet-stream" } : {}),
        },
      });
      const value = (await response.json().catch(() => null)) as
        (T & { error?: string; details?: Record<string, unknown> }) | null;
      if (!response.ok)
        throw new PackageRequestError(
          response.status,
          value && typeof value.error === "string" ? value.error : String(response.status),
          value?.details ?? {},
        );
      return value as T;
    },
    [base, fetcher],
  );

  // An install or removal changes the count beside "Packages" (and "Connections").
  const [installedChanged] = useState(countsChangedOnChange);
  const reload = useCallback(async () => {
    try {
      const next = await call<PackagesAnswer>("");
      setAnswer(next);
      installedChanged(next.installed.length);
      setFailed(null);
    } catch (e) {
      setFailed(loadFailure(e));
    }
  }, [call, installedChanged]);
  useEffect(() => {
    if (visible) void reload();
  }, [reload, visible]);
  // While the server is not reachable (e.g. restarting), try again now and then and when the window
  // comes back; a new answer reloads what the open page shows.
  const offline = visible && failed?.kind === "offline";
  useEffect(() => {
    if (!offline) return;
    const again = () => void reload();
    const timer = setInterval(again, 10_000);
    window.addEventListener("focus", again);
    window.addEventListener("online", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", again);
      window.removeEventListener("online", again);
    };
  }, [offline, reload]);

  /** Runs one step with a busy marker; its error shows above the page. */
  const step = useCallback(async <T,>(name: string, f: () => Promise<T>): Promise<T | null> => {
    setBusy(name);
    setError(null);
    try {
      return await f();
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  /**
   * Fetches the official catalogue, with `all` the switched-on further ones too. `quiet` is for an app that fetches
   * by itself, e.g. when the area opens: the button does not spin, a line in the list says it instead.
   */
  const fetchCatalogues = useCallback(
    async (all = true, { quiet = false }: { readonly quiet?: boolean } = {}) => {
      const mine = ++fetches.current;
      const load = async () => {
        const got = await call<{
          catalogues: FetchedCatalogue[];
          fetched: string;
          updates?: NewVersion[];
        }>("/catalogues", {
          method: "POST",
          body: JSON.stringify({ all }),
        });
        const updates = got.updates ?? [];
        // A later fetch wins: a slow quiet one must not replace what the person fetched meanwhile.
        if (mine === fetches.current)
          setCatalogues({ list: got.catalogues, fetched: got.fetched, updates });
        return { ...got, updates };
      };
      if (!quiet) return step("fetch", load);
      setFetchingQuietly(true);
      try {
        return await load();
      } catch (e) {
        if (mine === fetches.current) setError((e as Error).message);
        return null;
      } finally {
        setFetchingQuietly(false);
      }
    },
    [call, step],
  );

  const searchUpdates = useCallback(
    () =>
      step("search", async () => {
        const found = await call<UpdateSearch>("/updates/search", { method: "POST" });
        setSearch(found);
        return found;
      }),
    [call, step],
  );

  const setDaily = useCallback(
    (daily: boolean) =>
      step("daily", async () => {
        await call("/updates/daily", { method: "PUT", body: JSON.stringify({ daily }) });
        await reload();
      }),
    [call, reload, step],
  );

  const open = useCallback(
    (name: string, f: () => Promise<Plan>) =>
      step(name, async () => {
        const made = await f();
        setResult(null);
        setPlan(made);
        return made;
      }),
    [step],
  );

  const planInstall = useCallback(
    (requests: readonly { id: string; version?: string; source?: string }[]) =>
      open("plan", () =>
        call<InstallPlan>("/plan", {
          method: "POST",
          body: JSON.stringify({ kind: "install", requests }),
        }),
      ),
    [call, open],
  );
  const planRemove = useCallback(
    (ids: readonly string[]) =>
      open("plan", () =>
        call<RemovePlan>("/plan", {
          method: "POST",
          body: JSON.stringify({ kind: "remove", ids }),
        }),
      ),
    [call, open],
  );
  const planUpdates = useCallback(
    (ids?: readonly string[]) =>
      open("plan", () =>
        call<InstallPlan>("/plan", {
          method: "POST",
          body: JSON.stringify({ kind: "updates", ...(ids ? { ids } : {}) }),
        }),
      ),
    [call, open],
  );
  const planUpload = useCallback(
    (file: Blob) =>
      open("upload", () => call<InstallPlan>("/plan/upload", { method: "POST", body: file })),
    [call, open],
  );

  const run = useCallback(
    (given: {
      readonly origin?: boolean;
      readonly rights?: boolean;
      readonly publisher?: boolean;
      readonly keepData?: boolean;
    }) =>
      step("run", async () => {
        if (!plan) return null;
        const done = await call<RunResult>("/run", {
          method: "POST",
          body: JSON.stringify({ plan: plan.id, ...given }),
        });
        setPlan(null);
        setResult(done);
        setSearch(null);
        await reload();
        return done;
      }),
    [call, plan, reload, step],
  );

  const closePlan = useCallback(() => {
    setPlan(null);
    setResult(null);
    setError(null);
  }, []);

  return {
    api,
    base,
    fetcher,
    call,
    answer,
    failed,
    reload,
    catalogues,
    fetchCatalogues,
    fetchingQuietly,
    search,
    searchUpdates,
    setDaily,
    plan,
    result,
    planInstall,
    planRemove,
    planUpdates,
    planUpload,
    run,
    closePlan,
    busy,
    error,
  };
}
export type PackagesView = ReturnType<typeof usePackages>;

const dateTime = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });
const date = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language, { dateStyle: "medium" });

/**
 * Newer versions known now: from the search on button press, else from "Fetch catalogue", else from the daily
 * search. Only while the package still has the version they were found for: after an update they are done.
 */
const newerOf = (view: PackagesView): readonly NewVersion[] => {
  const found =
    view.search?.updates ?? view.catalogues?.updates ?? view.answer?.updates?.updates ?? [];
  const installed = view.answer?.installed ?? [];
  return found.filter((n) =>
    installed.some(
      (p) => (p.id === n.id || p.replaces.includes(n.id)) && p.version === n.installed,
    ),
  );
};

/** The rows of the list, from what is installed and the fetched catalogues. */
export function useRows(view: PackagesView, language: string): PackageRow[] {
  return useMemo(
    () =>
      packageRows(
        view.answer?.installed ?? [],
        offeredPackages(view.catalogues?.list ?? []),
        newerOf(view),
        language,
      ),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- newerOf reads only view.search and view.answer, both listed
    [view.answer, view.catalogues, view.search, language],
  );
}

// ------------------------------------------------------------------------------------ list

export interface PackageListProps {
  readonly view: PackagesView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (id: string) => string;
  /**
   * The connections (ADR 0004), from `useConnections`: with them an installed package that connects to something
   * says how often it is used ("used 3×") or, in yellow, that it is unused (#316).
   */
  readonly connections?: InstancesAnswer | null;
}

/** The text of a change in the history; a step of a connection says which (#653). */
const historyKey = (h: { readonly action: string; readonly step?: string }) =>
  h.action === "instance"
    ? `workbench.packages.history.connection-${h.step ?? "renamed"}`
    : `workbench.packages.history.${h.action}`;

/** How many connections of each package are set up: their required settings are there. */
export function usesOf(answer: InstancesAnswer | null | undefined): ReadonlyMap<string, number> {
  const uses = new Map<string, number>();
  for (const p of answer?.packages ?? [])
    uses.set(p.id, p.instances.filter((i) => i.state?.reason !== "missing").length);
  return uses;
}

type Shown = "installed" | "updates" | "available";

export function PackageList({ view, texts, current, hrefOf, connections }: PackageListProps) {
  const t = texts.t;
  const uses = useMemo(() => usesOf(connections), [connections]);
  const ids = useId();
  const [shown, setShown] = useState<Shown>("installed");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const rows = useRows(view, texts.language);
  const newer = newerOf(view);
  const installedRows = rows.filter((r) => r.installed);
  const availableRows = rows.filter((r) => !r.installed && r.offered);
  const updateRows = installedRows.filter((r) => r.newer);
  // Three tabs with a count each, the same in every app (#416); "New versions" says 0 when all is current.
  const tab: Shown = shown;
  const rowsOf = (which: Shown) =>
    which === "installed" ? installedRows : which === "updates" ? updateRows : availableRows;
  const categories = useMemo(
    () => [...new Set(availableRows.flatMap((r) => r.categories))].sort(),
    [availableRows],
  );
  const list = rowsOf(tab)
    .filter((r) => matches(r, query))
    .filter((r) => tab !== "available" || !category || r.categories.includes(category))
    .sort((a, b) =>
      tab === "available"
        ? (a.offered?.recommended ?? 99) - (b.offered?.recommended ?? 99) ||
          a.name.localeCompare(b.name, texts.language)
        : 0,
    );
  const canUpdate = view.answer?.canUpdate === true;

  return (
    <div className="ba-pk-list">
      {/* Neither button changes the tab: the numbers in the tabs and the line below say what was found. */}
      <ListHead
        title={t("workbench.packages.title")}
        action={
          <Button
            small
            busy={view.busy === "fetch"}
            busyText={t("workbench.packages.fetching")}
            onClick={() => {
              void view.fetchCatalogues(true);
            }}
          >
            {t("workbench.packages.fetch")}
          </Button>
        }
      />
      {canUpdate && (
        <ButtonRow>
          <Button
            small
            busy={view.busy === "search"}
            busyText={t("workbench.packages.searching")}
            onClick={() => {
              void view.searchUpdates();
            }}
          >
            {t("workbench.packages.search-updates")}
          </Button>
        </ButtonRow>
      )}
      <p className="ba-pk__quiet">
        {view.catalogues
          ? t("workbench.packages.fetched-at", {
              time: dateTime(view.catalogues.fetched, texts.language),
            })
          : t(
              view.fetchingQuietly
                ? "workbench.packages.fetching-quietly"
                : "workbench.packages.not-fetched",
            )}
      </p>
      {(view.search || view.catalogues) && (
        <p className="ba-pk__quiet" role="status">
          {newer.length === 0
            ? t("workbench.packages.all-current")
            : t("workbench.packages.newer-found", { count: newer.length })}
        </p>
      )}
      {(view.search?.errors ?? []).map((e) => (
        <Notice key={e.url} tone="warn">
          {t("workbench.packages.catalogue-failed", { url: e.url, error: e.error })}
        </Notice>
      ))}
      {(view.catalogues?.list ?? [])
        .filter((c) => c.error)
        .map((c) => (
          <Notice key={c.url} tone="warn">
            {t("workbench.packages.catalogue-failed", { url: c.url, error: c.error ?? "" })}
          </Notice>
        ))}
      <Tabs
        id={`${ids}-shown`}
        label={t("workbench.packages.show")}
        value={tab}
        onChange={setShown}
        choices={(["installed", "updates", "available"] as const).map((which) => ({
          value: which,
          label: t(`workbench.packages.tab.${which}`),
          count: rowsOf(which).length,
        }))}
      />
      <TabPanel id={`${ids}-shown`} value={tab}>
        {tab === "updates" && newer.length > 0 && (
          <div className="ba-pk-update-all">
            <Button
              kind="primary"
              busy={view.busy === "plan"}
              onClick={() => {
                void view.planUpdates();
              }}
            >
              {t("workbench.packages.update-all", { count: newer.length })}
            </Button>
          </div>
        )}
        <div className="ba-pk-filter">
          <label htmlFor={`${ids}-search`} className="ba-pk__hidden">
            {t("workbench.packages.search")}
          </label>
          <input
            id={`${ids}-search`}
            type="search"
            placeholder={t("workbench.packages.search")}
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
            }}
          />
          {tab === "available" && categories.length > 0 && (
            <>
              <label htmlFor={`${ids}-category`} className="ba-pk__hidden">
                {t("workbench.packages.category")}
              </label>
              <select
                id={`${ids}-category`}
                value={category}
                onChange={(e) => {
                  setCategory(e.currentTarget.value);
                }}
              >
                <option value="">{t("workbench.packages.all-categories")}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {texts.has(`workbench.packages.categories.${c}`)
                      ? t(`workbench.packages.categories.${c}`)
                      : c}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        {view.failed && (
          <LoadFailed
            texts={texts}
            failure={view.failed}
            retry={() => {
              void view.reload();
            }}
          />
        )}
        {view.answer && list.length === 0 && (
          <p className="ba-pk__quiet">
            {t(
              query || category
                ? "workbench.packages.none-found"
                : tab === "updates"
                  ? "workbench.packages.all-current"
                  : tab !== "available"
                    ? "workbench.packages.none-installed"
                    : view.catalogues
                      ? "workbench.packages.none-available"
                      : view.fetchingQuietly
                        ? "workbench.packages.fetching-quietly"
                        : "workbench.packages.fetch-first",
            )}
          </p>
        )}
        {list.length > 0 && (
          <EntryList label={t(`workbench.packages.tab.${tab}`)}>
            {list.map((row) => (
              <ListEntry
                key={row.id}
                href={hrefOf(row.id)}
                current={row.id === current}
                title={row.name}
                tag={
                  row.installed && uses.has(row.id) ? (
                    <>
                      {rowTag(row, texts)} <UseTag count={uses.get(row.id) ?? 0} texts={texts} />
                    </>
                  ) : (
                    rowTag(row, texts)
                  )
                }
                sub={rowSub(row, texts)}
              />
            ))}
          </EntryList>
        )}
      </TabPanel>
      <nav className="ba-pk-more" aria-label={t("workbench.packages.more")}>
        <a
          href={hrefOf(PACKAGE_PAGES.upload)}
          aria-current={current === PACKAGE_PAGES.upload ? "page" : undefined}
        >
          {t("workbench.packages.page.upload")}
        </a>
        <a
          href={hrefOf(PACKAGE_PAGES.sources)}
          aria-current={current === PACKAGE_PAGES.sources ? "page" : undefined}
        >
          {t("workbench.packages.page.sources")}
        </a>
        <a
          href={hrefOf(PACKAGE_PAGES.certificates)}
          aria-current={current === PACKAGE_PAGES.certificates ? "page" : undefined}
        >
          {t("workbench.packages.page.certificates")}
        </a>
        <a
          href={hrefOf(PACKAGE_PAGES.history)}
          aria-current={current === PACKAGE_PAGES.history ? "page" : undefined}
        >
          {t("workbench.packages.page.history")}
        </a>
      </nav>
    </div>
  );
}

/** "used 3×", "used once" or, in yellow, "unused" (#316). */
function UseTag({ count, texts }: { count: number; texts: Texts }) {
  return (
    <Tag tone={count ? "muted" : "warn"} small>
      {count === 0
        ? texts.t("workbench.packages.unused")
        : count === 1
          ? texts.t("workbench.packages.used-once")
          : texts.t("workbench.packages.used", { count })}
    </Tag>
  );
}

function rowTag(row: PackageRow, texts: Texts): ReactNode {
  const t = texts.t;
  if (row.newer)
    return (
      <Tag tone="warn" small>
        {t("workbench.packages.tag.newer", { version: row.newer.available })}
      </Tag>
    );
  if (row.installed)
    return (
      <Tag tone="good" small>
        {row.installed.version}
      </Tag>
    );
  if (row.offered?.recommended !== null && row.offered?.recommended !== undefined)
    return (
      <Tag tone="info" small>
        {t("workbench.packages.tag.start")}
      </Tag>
    );
  return null;
}

function rowSub(row: PackageRow, texts: Texts): string {
  const parts: string[] = [];
  if (row.description) parts.push(row.description);
  if (row.installed && !row.installed.chosen) parts.push(texts.t("workbench.packages.came-along"));
  if (row.offered && !row.offered.official) parts.push(new URL(row.offered.source).host);
  return parts.join(" · ");
}

// ------------------------------------------------------------------------------------ page

export interface PackagePageProps {
  readonly view: PackagesView;
  readonly texts: Texts;
  /** The chosen package, or one of `PACKAGE_PAGES`. */
  readonly id?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly hrefOf: (id: string) => string;
  /**
   * Where a connection is shown (ADR 0004), `entry` as in `ConnectionPage` and `search` a preset query. With it the
   * Connections tab lists the package's connections and offers a new one.
   */
  readonly connectionHref?: (entry: string, search?: string) => string;
  /**
   * The public page of a package on the website of the official catalogue, in the person's language ("de", "en").
   * With it the head of a package links there, as long as the official catalogue offers it.
   */
  readonly cataloguePageHref?: (id: string, language: string) => string;
}

/** The right column: a preview first, then the chosen page or package, else the start. */
export function PackagePage(props: PackagePageProps) {
  const { view, texts, id } = props;
  const t = texts.t;
  const head = (title: string, lead?: ReactNode) => (
    <PageHead
      title={title}
      {...(props.help ? { help: props.help } : {})}
      narrow={props.narrow === true}
      texts={texts}
    >
      {lead}
    </PageHead>
  );
  // Choosing another entry in the list leaves a preview or the summary of a run (#261): they belong to the entry
  // they were opened from, and would otherwise stay until "Close".
  const { closePlan, busy } = view;
  const shown = useRef(id);
  useEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    if (busy !== "run") closePlan();
  }, [id, busy, closePlan]);
  let page: ReactNode;
  if (id === PACKAGE_PAGES.sources) page = <SourcesPage view={view} texts={texts} head={head} />;
  else if (id === PACKAGE_PAGES.certificates)
    page = <CertificatesPage view={view} texts={texts} head={head} />;
  else if (id === PACKAGE_PAGES.history)
    page = <HistoryPage view={view} texts={texts} head={head} hrefOf={props.hrefOf} />;
  else if (id === PACKAGE_PAGES.upload) page = <UploadPage view={view} texts={texts} head={head} />;
  else if (id && !isPackagePage(id))
    page = (
      <PackageDetail
        key={id}
        view={view}
        texts={texts}
        id={id}
        {...(props.connectionHref ? { connectionHref: props.connectionHref } : {})}
        {...(props.cataloguePageHref ? { cataloguePageHref: props.cataloguePageHref } : {})}
      />
    );
  else page = <StartPage view={view} texts={texts} head={head} />;
  return (
    <div className="ba-wb-page ba-pk">
      {view.error && !view.plan && <Notice tone="bad">{view.error}</Notice>}
      {page}
      {/* Installing, updating and removing run in one window over the page, like a setup wizard (#416). */}
      {(view.plan ?? view.result) && <PackageFlow view={view} texts={texts} />}
      {!view.answer && !view.failed && (
        <p className="ba-pk__quiet">{t("workbench.packages.loading")}</p>
      )}
    </div>
  );
}

type Head = (title: string, lead?: ReactNode) => ReactNode;

function StartPage({ view, texts, head }: { view: PackagesView; texts: Texts; head: Head }) {
  const t = texts.t;
  const a = view.answer;
  const notice = a?.updates;
  return (
    <>
      {head(t("workbench.packages.title"), <p>{t("workbench.packages.lead")}</p>)}
      {notice && (
        <Notice tone="warn">
          {t("workbench.packages.daily-found", {
            count: notice.updates.length,
            time: dateTime(notice.checked, texts.language),
          })}
        </Notice>
      )}
      {a && (
        <Facts
          rows={[
            { label: t("workbench.packages.installed-count"), value: String(a.installed.length) },
            {
              label: t("workbench.packages.with-code"),
              value: String(a.installed.filter((p) => p.code).length),
            },
          ]}
        />
      )}
      {a?.settings && (
        <section aria-labelledby="pk-daily">
          <SectionTitle id="pk-daily">{t("workbench.packages.daily")}</SectionTitle>
          <label className="ba-pk-check">
            <input
              type="checkbox"
              checked={a.settings.daily}
              disabled={view.busy === "daily"}
              onChange={(e) => {
                void view.setDaily(e.currentTarget.checked);
              }}
            />{" "}
            {t("workbench.packages.daily-switch")}
          </label>
          <p className="ba-pk__quiet">{t("workbench.packages.daily-lead")}</p>
        </section>
      )}
      <p className="ba-pk__quiet">{t("workbench.packages.pick")}</p>
    </>
  );
}

// ------------------------------------------------------------------------------------ one package

/** An uploaded file counts as official only when its checksum stands in the official catalogue (#218). */
const originKey = (check: { kind: string; official?: boolean }) =>
  check.kind === "file" && !check.official ? "file-unlisted" : check.kind;

const ORIGIN_TONE: Record<string, Tone> = {
  project: "good",
  provider: "info",
  file: "good",
  "file-unlisted": "warn",
  unsigned: "warn",
  unchecked: "warn",
  invalid: "bad",
};

function PackageDetail({
  view,
  texts,
  id,
  connectionHref,
  cataloguePageHref,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  connectionHref?: PackagePageProps["connectionHref"];
  cataloguePageHref?: PackagePageProps["cataloguePageHref"];
}) {
  const t = texts.t;
  const lang = texts.language;
  const rows = useRows(view, lang);
  const row = rows.find((r) => r.id === id);
  const [item, setItem] = useState<PackageItemAnswer | null>(null);
  const [itemFailed, setItemFailed] = useState<LoadFailure | null>(null);
  const [readme, setReadme] = useState(false);
  const [older, setOlder] = useState(false);
  const [tab, setTab] = usePackageTab();
  // The unsaved settings (#176) stay while switching between Settings and Test, as in Ablago.
  const [draft, setDraft] = useState<Draft | null>(null);
  useUnsavedSettings(draft !== null, texts);
  const ids = useId();
  const { call } = view;
  const installed = row?.installed ?? item?.installed ?? null;

  const load = useCallback(async () => {
    try {
      setItem(await call<PackageItemAnswer>(`/item/${encodeURIComponent(id)}`));
      setItemFailed(null);
    } catch (e) {
      setItemFailed(loadFailure(e));
    }
  }, [call, id]);
  useEffect(() => {
    void load();
  }, [load, view.answer]);

  const offered = row?.offered ?? null;
  const entry = offered?.entry ?? null;
  const current: CatalogueVersion | undefined =
    entry?.versions.find((v) => v.version === entry.current) ?? entry?.versions[0];
  const name = row?.name ?? installed?.name ?? id;
  const description = row?.description ?? "";

  if (!row && !installed && item)
    return (
      <>
        <PageHead title={id} texts={texts} />
        <p className="ba-pk__quiet">{t("workbench.packages.unknown")}</p>
        {/* Opened from a suggestion of the overview (#311): the catalogue is one click away. */}
        {!view.catalogues && (
          <ButtonRow>
            <Button
              small
              busy={view.busy === "fetch"}
              busyText={t("workbench.packages.fetching")}
              onClick={() => void view.fetchCatalogues(true)}
            >
              {t("workbench.packages.fetch")}
            </Button>
          </ButtonRow>
        )}
      </>
    );

  const publisher = installed?.publisher ?? entry?.publisher ?? null;
  const checked = installed ? installed.publisherChecked : offered?.official === true;
  const facts = [
    {
      label: t("workbench.packages.fact.version"),
      value: installed ? (
        <>
          {installed.version}
          {row?.newer && (
            <>
              {" "}
              <Tag tone="warn" small>
                {t("workbench.packages.tag.newer", { version: row.newer.available })}
              </Tag>
            </>
          )}
        </>
      ) : (
        (current?.version ?? "")
      ),
    },
    {
      label: t("workbench.packages.fact.publisher"),
      value: publisher ? (
        <>
          <code>{publisher}</code>{" "}
          {!checked && (
            <span className="ba-pk__quiet">{t("workbench.packages.publisher-unchecked")}</span>
          )}
        </>
      ) : (
        t("workbench.packages.publisher-none")
      ),
    },
    ...(installed
      ? [
          { label: t("workbench.packages.fact.origin"), value: originText(installed, texts) },
          {
            label: t("workbench.packages.fact.installed"),
            value: t("workbench.packages.installed-by", {
              date: date(installed.installed, lang),
              by: installed.by,
            }),
          },
          ...(installed.updated !== installed.installed
            ? [
                {
                  label: t("workbench.packages.fact.updated"),
                  value: date(installed.updated, lang),
                },
              ]
            : []),
        ]
      : []),
    ...(entry
      ? [
          { label: t("workbench.packages.fact.licence"), value: entry.licence },
          {
            label: t("workbench.packages.fact.author"),
            value: entry.author.github ? (
              <a
                href={`https://github.com/${entry.author.github}`}
                target="_blank"
                rel="noreferrer"
              >
                {entry.author.name}
              </a>
            ) : (
              entry.author.name
            ),
          },
        ]
      : []),
    ...(current
      ? [{ label: t("workbench.packages.fact.size"), value: size(current.size, lang) }]
      : []),
    {
      label: t("workbench.packages.fact.code"),
      value: installed?.code
        ? t(
            installed.code.network.length || installed.code.addresses.length
              ? "workbench.packages.code.network"
              : "workbench.packages.code.local",
          )
        : current?.code
          ? t(`workbench.packages.code.${current.level ?? "local"}`)
          : t("workbench.packages.code.templates"),
    },
  ];
  const dependencies = Object.entries(installed?.dependencies ?? current?.dependencies ?? {});

  const head = (
    <PageHead title={name} over={t("workbench.packages.title")} texts={texts}>
      {description && <p>{description}</p>}
      {/* Other catalogues may have no website, so only the official one is linked. */}
      {cataloguePageHref && offered?.official && (
        <p>
          <a
            className="ba-pk-catalogue-page"
            href={cataloguePageHref(id, lang)}
            target="_blank"
            rel="noreferrer"
          >
            {t("workbench.packages.catalogue-page")} <span aria-hidden="true">↗</span>
            <span className="ba-sr"> ({t("workbench.foot.new-tab")})</span>
          </a>
        </p>
      )}
    </PageHead>
  );
  const buttons = (
    <ButtonRow>
      {!installed && current && offered && (
        <Button
          kind="primary"
          busy={view.busy === "plan"}
          onClick={() => {
            void view.planInstall([{ id, source: offered.source }]);
          }}
        >
          {t("workbench.packages.install")}
        </Button>
      )}
      {installed && row?.newer && (
        <Button
          kind="primary"
          busy={view.busy === "plan"}
          onClick={() => {
            const n = row.newer;
            if (n) void view.planInstall([{ id: n.id, version: n.available, source: n.source }]);
          }}
        >
          {t("workbench.packages.update-to", { version: row.newer.available })}
        </Button>
      )}
      {installed && (
        <Button
          kind="danger"
          busy={view.busy === "plan"}
          onClick={() => {
            void view.planRemove([id]);
          }}
        >
          {t("workbench.packages.remove")}
        </Button>
      )}
    </ButtonRow>
  );
  const contents = current && Object.keys(current.contents).length > 0 && (
    <section aria-labelledby="pk-contents">
      <SectionTitle id="pk-contents">{t("workbench.packages.contents")}</SectionTitle>
      <ul className="ba-pk-contents">
        {Object.entries(current.contents).map(([kind, named]) => (
          <li key={kind}>
            <strong>{kindName(kind, texts)}</strong>: {named.map((n) => n.name).join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
  const needs = dependencies.length > 0 && (
    <section aria-labelledby="pk-needs">
      <SectionTitle id="pk-needs">{t("workbench.packages.needs")}</SectionTitle>
      <ul className="ba-pk-contents">
        {dependencies.map(([dep, range]) => (
          <li key={dep}>
            <code>{dep}</code> {range}
          </li>
        ))}
      </ul>
    </section>
  );
  const shown = current ? versionTexts(current, lang) : null;
  const more = shown?.readme && (
    <section>
      <Disclosure
        open={readme}
        onToggle={() => {
          setReadme(!readme);
        }}
        controls={`${ids}-readme`}
        framed
      >
        {t("workbench.packages.readme")}
      </Disclosure>
      {readme && (
        <div id={`${ids}-readme`}>
          <Markdown source={shown.readme} headingLevel={3} withoutTitle className="ba-pk-doc" />
          {shown.changelog && (
            <>
              <h3>{t("workbench.packages.changelog")}</h3>
              <Markdown
                source={shown.changelog}
                headingLevel={3}
                withoutTitle
                className="ba-pk-doc"
              />
            </>
          )}
        </div>
      )}
    </section>
  );
  const versions = entry && entry.versions.length > 1 && (
    <section>
      <Disclosure
        open={older}
        onToggle={() => {
          setOlder(!older);
        }}
        controls={`${ids}-versions`}
        framed
      >
        {t("workbench.packages.versions", { count: entry.versions.length })}
      </Disclosure>
      {older && (
        <div id={`${ids}-versions`}>
          <ul className="ba-pk-versions">
            {entry.versions.map((v) => (
              <li key={v.version}>
                <strong>{v.version}</strong> · {date(v.published, lang)} ·{" "}
                {t("workbench.packages.needs-app", { range: v.app })}
                {offered && v.version !== installed?.version && (
                  <>
                    {" "}
                    <Button
                      small
                      kind="link"
                      onClick={() => {
                        void view.planInstall([{ id, version: v.version, source: offered.source }]);
                      }}
                    >
                      {t("workbench.packages.install-version", { version: v.version })}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
  // One notice for the page: the list's own failure, else the package's (#254).
  const failure = view.failed ?? itemFailed;
  const failedNotice = failure && (
    <LoadFailed
      texts={texts}
      failure={failure}
      retry={() => {
        void view.reload();
        void load();
      }}
    />
  );

  // Not installed: one page to decide on installing, without tabs (as in Ablago).
  if (!installed)
    return (
      <>
        {head}
        {buttons}
        <Facts rows={facts} />
        {more}
        {contents}
        {needs}
        {versions}
        {failedNotice}
      </>
    );

  const errors = item?.state?.history.filter((l) => l.ok === false).length ?? 0;
  const tabs = packageTabs(installed);
  // Several connections live in the Connections area (ADR 0004); this tab lists them and links there.
  const many = (installed.instances ?? installed.code?.instances) === "many";
  // Connections of users' own (#396): each person sets theirs up under My account.
  const perUser = installed.code?.instances === "user";
  // The tab looks the same for every package that connects to something (#408): the list of its connections, with
  // "+ Connection" only where it allows several. Without a Connections area the one connection keeps its form here.
  const listed =
    !perUser &&
    connectionHref !== undefined &&
    (many || (installed.code?.settings ?? installed.settings ?? []).length > 0);
  const open = tabs.includes(tab) ? tab : "overview";
  return (
    <>
      {head}
      <Tabs
        id={`${ids}-tabs`}
        label={t("workbench.packages.tabs")}
        value={open}
        onChange={setTab}
        choices={tabs.map((value) => ({
          value,
          label: t(
            value === "settings" && (many || listed)
              ? "workbench.packages.tab.connections"
              : `workbench.packages.tab.${value}`,
          ),
          ...(value === "history" && errors
            ? { errors, errorLabel: t("workbench.packages.tab.errors", { count: errors }) }
            : {}),
        }))}
      />
      <TabPanel id={`${ids}-tabs`} value={open}>
        {failedNotice}
        {open === "overview" && (
          <>
            {buttons}
            {listed && (
              <FirstConnection
                key={id}
                view={view}
                texts={texts}
                id={id}
                connectionHref={connectionHref}
              />
            )}
            <Facts rows={facts} />
            {more}
            {installed.code && <CodeRights texts={texts} code={installed.code} />}
            {/* An app may hand in calls of a package without code too: they stand in the history. */}
            {installed.code && item?.state && (
              <CodeState
                view={view}
                texts={texts}
                id={id}
                item={item}
                reload={load}
                toHistory={() => {
                  setTab("history");
                }}
              />
            )}
            {contents}
            {needs}
            {versions}
          </>
        )}
        {open === "settings" && (
          <>
            {perUser ? (
              <PackageUsers
                view={view}
                texts={texts}
                id={id}
                name={localName(installed, texts.language).name}
              />
            ) : many || listed ? (
              <PackageConnections
                view={view}
                texts={texts}
                id={id}
                many={many}
                {...(connectionHref ? { connectionHref } : {})}
              />
            ) : (
              <PackageSettingsTab
                view={view}
                texts={texts}
                id={id}
                draft={draft}
                setDraft={setDraft}
                quiet={failure !== null}
              />
            )}
            {item && item.data.length > 0 && (
              <StoredData
                view={view}
                texts={texts}
                id={id}
                item={item}
                reload={load}
                setItem={setItem}
              />
            )}
          </>
        )}
        {open === "test" && installed.code?.test && (
          <PackageTestTab
            view={view}
            texts={texts}
            id={id}
            test={installed.code.test}
            draft={draft}
            toSettings={() => {
              setTab("settings");
            }}
          />
        )}
        {open === "history" && item && (
          <PackageHistory view={view} texts={texts} id={id} item={item} many={many} />
        )}
      </TabPanel>
    </>
  );
}

/** The tabs of an installed package (#175): the same for every package. */
export type PackageTab = "overview" | "settings" | "test" | "history";
type PackageInstance = InstancesAnswer["packages"][number]["instances"][number];

/**
 * The Connections tab (ADR 0004, #408): the connections of the package, each linked to its page under Connections, and
 * "+ Connection" when the package allows several. A package that allows only one lists that one the same way.
 */
function PackageConnections({
  view,
  texts,
  id,
  many,
  connectionHref,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  many: boolean;
  connectionHref?: PackagePageProps["connectionHref"];
}) {
  const t = texts.t;
  const { call } = view;
  const [list, setList] = useState<readonly PackageInstance[] | null>(null);
  const linked = connectionHref !== undefined;
  useEffect(() => {
    if (!linked) return;
    call<PackageInstance[]>(`/item/${encodeURIComponent(id)}/instances`).then(setList, () =>
      setList([]),
    );
  }, [call, id, linked]);
  if (!connectionHref)
    return <p className="ba-pk__quiet">{t("workbench.packages.connections.many")}</p>;
  return (
    <section className="ba-pk-card" aria-label={t("workbench.connections.list")}>
      <ListHead
        title={t("workbench.connections.list")}
        {...(many || list?.length === 0
          ? {
              action: (
                <a
                  className="ba-button ba-button--create ba-button--small"
                  href={connectionHref(NEW_CONNECTION, connectionPresetQuery({ package: id }))}
                >
                  {t("workbench.connections.add")}
                </a>
              ),
            }
          : {})}
      />
      {list === null ? (
        <p className="ba-pk__quiet">{t("workbench.packages.loading")}</p>
      ) : list.length === 0 ? (
        <p>{t("workbench.packages.connections.empty")}</p>
      ) : (
        <EntryList label={t("workbench.connections.list")}>
          {list.map((i) => (
            <ListEntry
              key={i.id}
              title={i.name}
              id={`@${i.id}`}
              tag={<ConnectionMark state={i.state} texts={texts} />}
              href={connectionHref(connectionEntry(id, i.id))}
            />
          ))}
        </EntryList>
      )}
      {(many || !!list?.length) && (
        <p className="ba-pk__quiet">
          {t(many ? "workbench.packages.connections.many" : "workbench.packages.connections.one")}
        </p>
      )}
    </section>
  );
}

/** The next step after an install (#657): a package that needs settings has no connection until one is added. */
function FirstConnection({
  view,
  texts,
  id,
  connectionHref,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  connectionHref: NonNullable<PackagePageProps["connectionHref"]>;
}) {
  const t = texts.t;
  const { call } = view;
  const [none, setNone] = useState(false);
  useEffect(() => {
    call<PackageInstance[]>(`/item/${encodeURIComponent(id)}/instances`).then(
      (list) => setNone(list.length === 0),
      () => setNone(false),
    );
  }, [call, id]);
  if (!none) return null;
  return (
    <Notice tone="info">
      {t("workbench.packages.connections.empty")}{" "}
      <a
        className="ba-button ba-button--create ba-button--small"
        href={connectionHref(NEW_CONNECTION, connectionPresetQuery({ package: id }))}
      >
        {t("workbench.connections.add")}
      </a>
    </Notice>
  );
}

const PACKAGE_TABS: readonly PackageTab[] = ["overview", "settings", "test", "history"];
/** Overview, Settings and History always; Test when the package names `code.test` (#178). */
export const packageTabs = (installed: InstalledPackage): PackageTab[] =>
  PACKAGE_TABS.filter((tab) => tab !== "test" || !!installed.code?.test);

/** The open tab, from `?tab=` in the address when the page opens, and back into it. */
function usePackageTab(): [PackageTab, (tab: PackageTab) => void] {
  const [tab, setTab] = useState<PackageTab>(() => {
    const asked =
      typeof location === "undefined" ? null : new URLSearchParams(location.search).get("tab");
    return PACKAGE_TABS.find((x) => x === asked) ?? "overview";
  });
  const change = useCallback((next: PackageTab) => {
    setTab(next);
    if (typeof location === "undefined" || typeof history === "undefined") return;
    const url = new URL(location.href);
    if (next === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    history.replaceState(history.state, "", url);
  }, []);
  return [tab, change];
}

/** One entry of the History tab: a call or log line of the code, or an install, update or removal. */
type TimelineEntry =
  | { readonly kind: "line"; readonly at: string; readonly line: HistoryLine }
  | { readonly kind: "change"; readonly at: string; readonly change: HistoryEntry };

/** A log line at level 2 (stderr, warning) or above counts as an error, as a failed call does. */
const lineFailed = (l: HistoryLine) => l.ok === false || (l.kind === "log" && (l.level ?? 1) >= 2);

const seconds = (ms: number, language: string) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: ms < 10_000 ? 1 : 0 }).format(ms / 1000);
const number = (n: number, language: string) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(n);

/**
 * History tab (#175, #177): usage over a period, then every entry with search and "Only show errors". A package with
 * several connections (ADR 0004) names the connection of each entry and can show those of one connection only.
 */
function PackageHistory({
  view,
  texts,
  id,
  item,
  many = false,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  item: PackageItemAnswer;
  many?: boolean;
}) {
  const t = texts.t;
  const lang = texts.language;
  const ids = useId();
  const [search, setSearch] = useState("");
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [connection, setConnection] = useState("");
  const [known, setKnown] = useState<readonly PackageInstance[]>([]);
  const { call } = view;
  useEffect(() => {
    if (!many) return;
    let on = true;
    call<PackageInstance[]>(`/item/${encodeURIComponent(id)}/instances`).then(
      (list) => {
        if (on) setKnown(list);
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [call, id, many]);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const entries = useMemo<TimelineEntry[]>(
    () =>
      [
        ...(item.state?.history ?? []).map((line) => ({
          kind: "line" as const,
          at: line.at,
          line,
        })),
        ...item.history.map((change) => ({ kind: "change" as const, at: change.at, change })),
      ].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)),
    [item],
  );
  const titleOf = (e: TimelineEntry) =>
    e.kind === "change"
      ? t(historyKey(e.change), {
          name: e.change.name,
          from: e.change.from ?? "",
          to: e.change.to ?? "",
        })
      : e.line.kind === "call"
        ? t(`workbench.packages.log.${e.line.call ?? "event"}`, { name: e.line.name ?? "" })
        : e.line.kind === "test"
          ? t("workbench.packages.log.test")
          : e.line.text;
  const instanceOf = (e: TimelineEntry) =>
    e.kind === "line" ? e.line.instance : e.change.instance;
  // Connections by id: those there are now, then those only the history still names (removed ones).
  const connections = new Map(known.map((i) => [i.id, i.name]));
  if (many)
    for (const e of entries) {
      const instance = instanceOf(e);
      if (instance && !connections.has(instance)) connections.set(instance, instance);
    }
  const connectionName = (instance: string | undefined) =>
    instance ? (connections.get(instance) ?? instance) : null;
  const needle = search.trim().toLowerCase();
  const shown = entries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !connection || instanceOf(e) === connection)
    .filter(({ e }) => !onlyErrors || (e.kind === "line" && lineFailed(e.line)))
    .filter(
      ({ e }) =>
        !needle ||
        [
          titleOf(e),
          e.kind === "line" ? `${e.line.error ?? ""} ${e.line.item ?? ""}` : e.change.by,
          (many && connectionName(instanceOf(e))) || "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    );
  const toggle = (i: number) => {
    const next = new Set(open);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setOpen(next);
  };

  return (
    <>
      {item.installed?.code && item.state && <UsageCard view={view} texts={texts} id={id} />}
      <section aria-labelledby="pk-history" className="ba-pk-card">
        <SectionTitle id="pk-history">{t("workbench.packages.tab.history")}</SectionTitle>
        <p className="ba-pk__quiet">{t("workbench.packages.log.lead")}</p>
        <div className="ba-pk-log-tools">
          <input
            type="search"
            aria-label={t("workbench.packages.log.search")}
            placeholder={t("workbench.packages.log.search")}
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value);
            }}
          />
          <label className="ba-pk-check">
            <input
              type="checkbox"
              checked={onlyErrors}
              onChange={(e) => {
                setOnlyErrors(e.currentTarget.checked);
              }}
            />{" "}
            {t("workbench.packages.log.only-errors")}
          </label>
          {connections.size > 1 && (
            <select
              aria-label={t("workbench.packages.log.connection")}
              value={connection}
              onChange={(e) => {
                setConnection(e.currentTarget.value);
              }}
            >
              <option value="">{t("workbench.packages.log.connection.all")}</option>
              {[...connections].map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="ba-pk__quiet">
            {t(
              entries.length ? "workbench.packages.log.none-found" : "workbench.packages.log.none",
            )}
          </p>
        ) : (
          <ul className="ba-pk-log">
            {shown.map(({ e, i }) => {
              const line = e.kind === "line" ? e.line : null;
              const failed = line ? lineFailed(line) : false;
              const details = line?.kind === "call";
              const isOpen = open.has(i);
              const head = (
                <>
                  <time dateTime={e.at}>{dateTime(e.at, lang)}</time>{" "}
                  <span className="ba-pk-log__title">{titleOf(e)}</span>{" "}
                  {many && instanceOf(e) && (
                    <span className="ba-pk__quiet">· {connectionName(instanceOf(e))} </span>
                  )}
                  {failed && (
                    <Tag tone={line?.kind === "log" ? "warn" : "bad"} small>
                      {t(
                        line?.kind === "log"
                          ? "workbench.packages.log.warning"
                          : line?.limit
                            ? `workbench.packages.log.limit.${line.limit}`
                            : "workbench.packages.run.error",
                      )}
                    </Tag>
                  )}
                  {(line?.kind === "call" || line?.kind === "test") && line.ms !== undefined && (
                    <span className="ba-pk__quiet">
                      {" "}
                      ·{" "}
                      {t("workbench.packages.log.measure", {
                        seconds: seconds(line.ms, lang),
                        mb: number(line.memoryMB ?? 0, lang),
                      })}
                    </span>
                  )}
                  {e.kind === "change" && <span className="ba-pk__quiet"> · {e.change.by}</span>}
                </>
              );
              return (
                <li key={`${e.at}-${i}`} data-failed={failed ? "yes" : undefined}>
                  {details ? (
                    <Disclosure
                      open={isOpen}
                      onToggle={() => {
                        toggle(i);
                      }}
                      controls={`${ids}-entry-${i}`}
                    >
                      {head}
                    </Disclosure>
                  ) : (
                    <div className="ba-pk-log__plain">{head}</div>
                  )}
                  {details && isOpen && line && (
                    <div id={`${ids}-entry-${i}`} className="ba-pk-log__details">
                      <Facts
                        rows={[
                          {
                            label: t("workbench.packages.log.kind"),
                            value: t(`workbench.packages.log.kind.${line.call ?? "event"}`),
                          },
                          ...(line.item
                            ? [
                                {
                                  label: t("workbench.packages.log.item"),
                                  value: <code>{line.item}</code>,
                                },
                              ]
                            : []),
                          {
                            label: t("workbench.packages.log.result"),
                            value: line.ok ? (
                              t(
                                line.refused
                                  ? "workbench.connections.refused.why"
                                  : "workbench.packages.log.ok",
                              )
                            ) : (
                              <span className="ba-pk-bad">{line.error ?? line.text}</span>
                            ),
                          },
                        ]}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/** "Usage" (#177): how much the code ran in a period, and the limits that hold for every package. */
function UsageCard({ view, texts, id }: { view: PackagesView; texts: Texts; id: string }) {
  const t = texts.t;
  const lang = texts.language;
  const [days, setDays] = useState(7);
  const [usage, setUsage] = useState<PackageUsage | null>(null);
  const [failed, setFailed] = useState<LoadFailure | null>(null);
  const { call } = view;
  useEffect(() => {
    let on = true;
    call<PackageUsage>(`/item/${encodeURIComponent(id)}/usage?days=${days}`).then(
      (u) => {
        if (!on) return;
        setUsage(u);
        setFailed(null);
      },
      (e: unknown) => {
        if (on) setFailed(loadFailure(e));
      },
    );
    return () => {
      on = false;
    };
  }, [call, id, days]);
  return (
    <section aria-labelledby="pk-usage" className="ba-pk-card">
      <div className="ba-pk-card__head">
        <SectionTitle id="pk-usage">{t("workbench.packages.usage")}</SectionTitle>
        <select
          aria-label={t("workbench.packages.usage.period")}
          value={days}
          onChange={(e) => {
            setDays(Number(e.currentTarget.value));
          }}
        >
          {[1, 7, 30].map((d) => (
            <option key={d} value={d}>
              {t(`workbench.packages.usage.days-${d}`)}
            </option>
          ))}
        </select>
      </div>
      {failed && !view.failed && <LoadFailed texts={texts} failure={failed} />}
      {usage && (
        <>
          {usage.calls === 0 && (
            <p className="ba-pk__quiet">{t("workbench.packages.usage.no-calls")}</p>
          )}
          <Facts
            rows={[
              {
                label: t("workbench.packages.usage.calls"),
                value: t("workbench.packages.usage.calls-value", {
                  count: usage.calls,
                  perDay: number(usage.perDay, lang),
                }),
              },
              { label: t("workbench.packages.usage.failures"), value: String(usage.failures) },
              {
                label: t("workbench.packages.usage.duration"),
                value:
                  usage.msMean === null || usage.msMax === null
                    ? "–"
                    : t("workbench.packages.usage.duration-value", {
                        mean: seconds(usage.msMean, lang),
                        max: seconds(usage.msMax, lang),
                      }),
              },
              {
                label: t("workbench.packages.usage.memory"),
                value:
                  usage.memoryMaxMB === null
                    ? "–"
                    : t("workbench.packages.usage.mb", { mb: number(usage.memoryMaxMB, lang) }),
              },
              {
                label: t("workbench.packages.usage.limit-hit"),
                value: t("workbench.packages.usage.limit-hit-value", {
                  time: usage.limitTime,
                  memory: usage.limitMemory,
                }),
              },
              {
                label: t("workbench.packages.usage.limits"),
                value: (
                  <>
                    {t("workbench.packages.usage.limits-value", {
                      mb: usage.limits.memoryMB,
                      seconds: usage.limits.seconds,
                      parallel: usage.limits.parallel,
                    })}
                    <br />
                    <small className="ba-pk__quiet">
                      {t("workbench.packages.usage.limits-hint")}
                    </small>
                  </>
                ),
              },
              {
                label: t("workbench.packages.usage.events"),
                value: t("workbench.packages.usage.events-value", {
                  delivered: usage.events.delivered,
                  open: usage.events.open,
                }),
              },
            ]}
          />
        </>
      )}
    </section>
  );
}

export type Draft = Record<string, SettingValue | undefined>;

/** Name, help and option labels in the person's language. */
const inGerman = (texts: Texts) => texts.language.startsWith("de");

/** Without empty values: an empty secret means "keep the stored one". */
const filled = (d: Draft): Record<string, SettingValue> =>
  Object.fromEntries(
    Object.entries(d).filter(
      (e): e is [string, SettingValue] =>
        e[1] !== undefined && e[1] !== "" && !(Array.isArray(e[1]) && e[1].length === 0),
    ),
  );

/**
 * The certificate of a saved HTTPS service address (#193): shows what the device presents and lets the admin trust
 * exactly that certificate, for devices at home with a self-signed one.
 */
/** Where the settings of a package live, or those of one of its instances (ADR 0004). */
export const settingsPath = (id: string, instance?: string) =>
  instance
    ? `/item/${encodeURIComponent(id)}/instances/${encodeURIComponent(instance)}/settings`
    : `/item/${encodeURIComponent(id)}/settings`;

/** The host of an address, for texts; the address itself when it is none. */
const hostOf = (address: string) => {
  try {
    return new URL(address).hostname;
  } catch {
    return address;
  }
};

function CertificateCheck({
  view,
  texts,
  id,
  instance,
  setting,
  saved,
  pinned,
  changed,
  onSettings,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  instance?: string | undefined;
  setting: string;
  saved: string;
  pinned: string | null;
  changed: boolean;
  onSettings: (s: PackageSettings) => void;
}) {
  const t = texts.t;
  const [cert, setCert] = useState<AddressCertificate | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!saved.startsWith("https://")) return null;
  const path = `${settingsPath(id, instance)}/certificate/${setting}`;
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await step();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const check = () =>
    run(async () => {
      setCert(await view.call<AddressCertificate>(path));
    });
  const pin = (fingerprint: string | null) =>
    run(async () => {
      const next = await view.call<PackageSettings>(
        path,
        fingerprint
          ? { method: "PUT", body: JSON.stringify({ fingerprint }) }
          : { method: "DELETE" },
      );
      onSettings(next);
      setCert((c) =>
        c
          ? {
              ...c,
              pinned: fingerprint,
              matches: fingerprint === c.fingerprint,
              listed: c.listed || fingerprint === c.fingerprint,
            }
          : c,
      );
    });
  return (
    <div className="ba-pk-cert">
      <small className="ba-pk__quiet">
        {pinned ? t("workbench.packages.cert.pinned") : t("workbench.packages.cert.none")}
      </small>
      {changed ? (
        <small className="ba-pk__quiet">{t("workbench.packages.cert.save-first")}</small>
      ) : (
        <ButtonRow>
          <Button onClick={() => void check()} busy={busy && !cert}>
            {t("workbench.packages.cert.check")}
          </Button>
          {pinned && (
            <Button kind="danger" onClick={() => void pin(null)}>
              {t("workbench.packages.cert.untrust")}
            </Button>
          )}
        </ButtonRow>
      )}
      {cert && !changed && (
        <>
          <Facts
            rows={[
              {
                label: t("workbench.packages.cert.fingerprint"),
                value: <code className="ba-pk-cert__fp">{cert.fingerprint}</code>,
              },
              { label: t("workbench.packages.cert.subject"), value: cert.subject },
              ...(cert.names?.length
                ? [{ label: t("workbench.packages.cert.names"), value: cert.names.join(", ") }]
                : []),
              { label: t("workbench.packages.cert.issuer"), value: cert.issuer },
              {
                label: t("workbench.packages.cert.valid"),
                value: t("workbench.packages.cert.valid-range", {
                  from: date(cert.validFrom, texts.language),
                  to: date(cert.validTo, texts.language),
                }),
              },
              {
                label: t("workbench.packages.cert.signature"),
                value: [
                  cert.selfSigned ? t("workbench.packages.cert.self-signed") : "",
                  cert.trusted
                    ? t("workbench.packages.cert.trusted")
                    : t("workbench.packages.cert.untrusted"),
                ]
                  .filter(Boolean)
                  .join(", "),
              },
            ]}
          />
          {cert.matches ? (
            <Notice tone="good">
              {cert.pinned === cert.fingerprint
                ? t("workbench.packages.cert.matches")
                : t("workbench.packages.cert.from-list")}
            </Notice>
          ) : !cert.pinned && cert.trusted ? (
            <Notice tone="good">{t("workbench.packages.cert.authority")}</Notice>
          ) : (
            <>
              <Notice tone={cert.pinned ? "bad" : "info"}>
                {cert.pinned
                  ? t("workbench.packages.cert.changed")
                  : cert.listed
                    ? t("workbench.packages.cert.listed-elsewhere", {
                        host: hostOf(cert.address),
                      })
                    : t("workbench.packages.cert.compare")}
              </Notice>
              {cert.covers && (cert.names?.length ?? 0) > 0 && (
                <small className="ba-pk__quiet">
                  {t("workbench.packages.cert.counts-for", { names: cert.names!.join(", ") })}
                </small>
              )}
              <ButtonRow>
                <Button kind="primary" busy={busy} onClick={() => void pin(cert.fingerprint)}>
                  {t("workbench.packages.cert.trust")}
                </Button>
              </ButtonRow>
            </>
          )}
        </>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
    </div>
  );
}

/**
 * Pairing by a button on the device (#563): address, press the button, done. The server fetches the key, checks the
 * certificate and saves both; a device its maker did not sign for needs a clear yes first.
 */
function Pairing({
  view,
  texts,
  id,
  instance,
  data,
  form,
  onPaired,
  onProblem,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  instance?: string | undefined;
  data: PackageSettings;
  form: Draft;
  onPaired: (s: PackageSettings) => void;
  /** Problems of other fields of the form. */
  onProblem: (fields: Record<string, string>) => void;
}) {
  const t = texts.t;
  const de = inGerman(texts);
  const ids = useId();
  const info = data.pairing!;
  const paired = data.secretsSet.includes(info.key);
  const [open, setOpen] = useState(!paired);
  const [device, setDevice] = useState<PairingDevice | null>(null);
  const [mine, setMine] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = data.fields.find((f) => f.key === info.address);
  // Not a draft of the form: the server completes a bare IP address, and nothing is saved before the key is there.
  const [address, setAddress] = useState(() => {
    const v = form[info.address];
    return typeof v === "string" ? v : "";
  });
  const path = `${settingsPath(id, instance)}/pairing`;
  const back = () => {
    setDevice(null);
    setMine(false);
    setWaiting(false);
    setProblem(null);
  };
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    setWaiting(false);
    try {
      await step();
    } catch (e) {
      const fields = e instanceof PackageRequestError ? e.details.fields : undefined;
      const all = fields && typeof fields === "object" ? (fields as Record<string, string>) : {};
      setProblem(all[info.address] ?? (e as Error).message);
      onProblem(all);
    } finally {
      setBusy(false);
    }
  };
  const look = () =>
    run(async () => {
      setDevice(
        await view.call<PairingDevice>(path, {
          method: "POST",
          body: JSON.stringify({ address }),
        }),
      );
    });
  const fetchKey = () =>
    run(async () => {
      const got = await view.call<PairingResult>(path, {
        method: "PUT",
        body: JSON.stringify({
          address: device!.address,
          fingerprint: device!.fingerprint,
          confirmed: mine,
          values: form,
        }),
      });
      if (!got.paired) {
        setWaiting(true);
        return;
      }
      back();
      setOpen(false);
      onPaired(got.settings);
    });
  const deviceHelp = de && info.deviceDe ? info.deviceDe : info.device;
  if (!open)
    return (
      <div className="ba-pk-pairing ba-pk-pairing--closed">
        <Button onClick={() => setOpen(true)}>{t("workbench.packages.pairing.again")}</Button>
      </div>
    );
  return (
    <form
      className="ba-pk-settings ba-pk-pairing"
      aria-labelledby={`${ids}-title`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!device) void look();
      }}
    >
      <strong id={`${ids}-title`}>{t("workbench.packages.pairing.title")}</strong>
      {!device && (
        <>
          <p className="ba-pk__quiet">{t("workbench.packages.pairing.lead")}</p>
          <div className="ba-pk-settings__field">
            <label htmlFor={`${ids}-address`} className="ba-pk-settings__label">
              {de && field?.nameDe ? field.nameDe : field?.name}
            </label>
            <input
              id={`${ids}-address`}
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={field?.example?.replace(/^https?:\/\//u, "") ?? ""}
              value={address}
              onChange={(e) => {
                setAddress(e.currentTarget.value);
              }}
            />
            {(de && field?.helpDe ? field.helpDe : field?.help) && (
              <small className="ba-pk__quiet">
                {de && field?.helpDe ? field.helpDe : field?.help}
              </small>
            )}
          </div>
          <ButtonRow>
            <Button type="submit" kind="primary" busy={busy} disabled={!address.trim()}>
              {t("workbench.packages.pairing.connect")}
            </Button>
            {paired && (
              <Button onClick={() => setOpen(false)}>
                {t("workbench.packages.pairing.cancel")}
              </Button>
            )}
          </ButtonRow>
        </>
      )}
      {device?.confirm && !mine && (
        <>
          <Notice tone="warn">
            {t("workbench.packages.pairing.unsure", { device: device.device ?? "–" })}
          </Notice>
          {deviceHelp && <p className="ba-pk__quiet">{deviceHelp}</p>}
          <small className="ba-pk__quiet">
            {t("workbench.packages.cert.fingerprint")}:{" "}
            <code className="ba-pk-cert__fp">{device.fingerprint}</code>
          </small>
          <ButtonRow>
            <Button kind="primary" onClick={() => setMine(true)}>
              {t("workbench.packages.pairing.mine")}
            </Button>
            <Button onClick={back}>{t("workbench.packages.pairing.cancel")}</Button>
          </ButtonRow>
        </>
      )}
      {device && (!device.confirm || mine) && (
        <>
          {!mine && (
            <Notice tone="good">
              {device.verified && device.device
                ? t("workbench.packages.pairing.real", { device: device.device })
                : device.fingerprint && device.device
                  ? t("workbench.packages.pairing.known", { device: device.device })
                  : t("workbench.packages.pairing.found", { address: device.address })}
            </Notice>
          )}
          <div className="ba-pk-pairing__press" role="status">
            <strong>{t("workbench.packages.pairing.press")}</strong>
            <p>{de && info.pressDe ? info.pressDe : info.press}</p>
          </div>
          {waiting && <Notice tone="warn">{t("workbench.packages.pairing.waiting")}</Notice>}
          <ButtonRow>
            <Button kind="primary" busy={busy} onClick={() => void fetchKey()}>
              {t("workbench.packages.pairing.pressed")}
            </Button>
            <Button onClick={back}>{t("workbench.packages.pairing.cancel")}</Button>
          </ButtonRow>
        </>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
    </form>
  );
}

/**
 * A package whose connection each person sets up for themselves (#396): who is connected (never their details) and
 * which hosts users may enter although they are in the home network.
 */
export function PackageUsers({
  view,
  texts,
  id,
  name,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  name: string;
}) {
  const t = texts.t;
  const ids = useId();
  const [data, setData] = useState<PackageUsersAnswer | null>(null);
  const [hosts, setHosts] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const { call } = view;
  const path = `/item/${encodeURIComponent(id)}/users`;
  useEffect(() => {
    call<PackageUsersAnswer>(path).then(
      (d) => {
        setData(d);
        setHosts(d.homeHosts.join("\n"));
      },
      (e: unknown) => {
        setProblem((e as Error).message);
      },
    );
  }, [call, path]);
  const save = async () => {
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const d = await call<PackageUsersAnswer>(path, {
        method: "PUT",
        body: JSON.stringify({ homeHosts: hosts.split(/[\s,]+/u).filter(Boolean) }),
      });
      setData(d);
      setHosts(d.homeHosts.join("\n"));
      setSaved(true);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ba-pk-settings ba-pk-users" aria-labelledby={`${ids}-title`}>
      <SectionTitle id={`${ids}-title`}>
        {t("workbench.packages.users.title", { name })}
      </SectionTitle>
      <p className="ba-pk__quiet">{t("workbench.packages.users.lead", { name })}</p>
      {data && (
        <>
          <h3 className="ba-pk__subtitle">{t("workbench.packages.users.connected")}</h3>
          {data.connected.length ? (
            <ul className="ba-pk__plain">
              {data.connected.map((c) => (
                <li key={c.user}>
                  {c.name ?? c.user}{" "}
                  <span className="ba-pk__quiet">
                    {t("workbench.packages.users.since", {
                      time: dateTime(c.since, texts.language),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ba-pk__quiet">{t("workbench.packages.users.nobody")}</p>
          )}
          <h3 className="ba-pk__subtitle">
            <label htmlFor={`${ids}-hosts`}>{t("workbench.packages.users.home")}</label>
          </h3>
          <textarea
            id={`${ids}-hosts`}
            rows={3}
            aria-describedby={`${ids}-hosts-help`}
            value={hosts}
            onChange={(e) => {
              setSaved(false);
              setHosts(e.currentTarget.value);
            }}
          />
          <p id={`${ids}-hosts-help`} className="ba-pk__quiet">
            {t("workbench.packages.users.home-help")}
          </p>
          <ButtonRow>
            <Button small busy={busy} onClick={() => void save()}>
              {t("workbench.packages.users.save")}
            </Button>
          </ButtonRow>
          {saved && <Notice tone="good">{t("workbench.packages.users.saved")}</Notice>}
        </>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
    </section>
  );
}

/** Settings tab (#176): a form from the package's manifest; the draft stays while switching to Test. */
/**
 * The address a setting's `link` leads to (where to get a token or key): `{<setting>}` takes the value of that
 * setting from the form, without a trailing slash. Only web addresses; none while the address is still empty.
 */
export function settingLink(
  link: string | undefined,
  values: Readonly<Record<string, SettingValue | undefined>>,
): string | null {
  if (!link) return null;
  const filled = link.replace(/^\{([a-z][a-z0-9_]{0,59})\}/u, (_, key: string) => {
    const v = values[key];
    return typeof v === "string" ? v.trim().replace(/\/+$/u, "") : "";
  });
  try {
    const url = new URL(filled);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The settings form as a step of a window whose foot has the buttons. */
export interface SettingsFlow {
  /** The id of the form, for the submit button in the foot. */
  readonly formId: string;
  /** What to say at which field when the form opens, e.g. after a test the device refused. */
  readonly marks: Record<string, string>;
  /** Saved, by the form or by pairing. */
  readonly onSaved: (settings: PackageSettings) => void;
  readonly onBusy: (busy: boolean) => void;
  /** False while the key still has to be fetched by the button on the device. */
  readonly onReady: (ready: boolean) => void;
}

export function PackageSettingsTab({
  view,
  texts,
  id,
  instance,
  draft,
  setDraft,
  quiet = false,
  bare = false,
  disabled = false,
  flow,
  onChange,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  /** The instance whose settings these are (ADR 0004); none: the package's own. */
  instance?: string | undefined;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  /** The page already shows why loading failed: no second notice. */
  quiet?: boolean;
  /** Inside a section that already carries the title (the connection page): no card, no title. */
  bare?: boolean;
  /** The connection is disabled (#653): its settings can be changed, but nothing tests it. */
  disabled?: boolean;
  /** One step of a window (`ConnectionWizard`): the window has the buttons and tests by itself. */
  flow?: SettingsFlow | undefined;
  /** After a save or a connection test, e.g. to update the marks in the connections list. */
  onChange?: () => void;
}) {
  const t = texts.t;
  const de = inGerman(texts);
  const ids = useId();
  const [data, setData] = useState<PackageSettings | null>(null);
  const [failed, setFailed] = useState<LoadFailure | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>(flow?.marks ?? {});
  const [paired, setPaired] = useState(false);
  const [handOpen, setHandOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<ConnectionCheck | null>(null);
  const { call } = view;
  useEffect(() => {
    call<PackageSettings>(settingsPath(id, instance)).then(
      (d) => {
        setData(d);
        setFailed(null);
      },
      (e: unknown) => {
        setFailed(loadFailure(e));
      },
    );
    // A new answer of the list (e.g. after the server is back) loads the settings again.
  }, [call, id, instance, view.answer]);
  // With pairing, the marked address or key stands folded: it opens, and the first marked field gets the focus.
  const loaded = data !== null;
  const byHandMarked =
    !!data?.pairing && (data.pairing.address in fieldErrors || data.pairing.key in fieldErrors);
  useEffect(() => {
    if (byHandMarked) setHandOpen(true);
  }, [byHandMarked]);
  const marked = !!flow && Object.keys(flow.marks).length > 0;
  useEffect(() => {
    if (loaded && marked)
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [loaded, marked]);
  const ready = loaded && (!data.pairing || data.secretsSet.includes(data.pairing.key) || handOpen);
  const onReady = flow?.onReady;
  useEffect(() => onReady?.(ready), [onReady, ready]);
  if (failed) return quiet || view.failed ? null : <LoadFailed texts={texts} failure={failed} />;
  if (!data) return <p className="ba-pk__quiet">{t("workbench.packages.loading")}</p>;
  if (!data.fields.length && !flow)
    return bare ? (
      <p className="ba-pk__quiet">{t("workbench.packages.settings-none")}</p>
    ) : (
      <section aria-labelledby="pk-settings">
        <SectionTitle id="pk-settings">{t("workbench.packages.tab.settings")}</SectionTitle>
        <p className="ba-pk__quiet">{t("workbench.packages.settings-none")}</p>
      </section>
    );
  // The values of a finding fill in only some fields; the others keep what is saved, or their default.
  const form: Draft = { ...data.values, ...draft };
  const set = (key: string, value: SettingValue | undefined) => {
    setSaved(false);
    setPaired(false);
    setChecked(null);
    // What was wrong with this field was said about its old value.
    setFieldErrors(({ [key]: _gone, ...rest }) => rest);
    const next = { ...form, [key]: value };
    // Back to what is saved: nothing is left to save or to lose.
    setDraft(!flow && sameState(next, data.values) ? null : next);
  };
  const save = async () => {
    setSaving(true);
    flow?.onBusy(true);
    setProblem(null);
    setFieldErrors({});
    try {
      const next = await call<PackageSettings>(settingsPath(id, instance), {
        method: "PUT",
        body: JSON.stringify({ values: form }),
      });
      setData(next);
      setDraft(null);
      setSaved(!flow);
      setChecked(null);
      onChange?.();
      flow?.onSaved(next);
    } catch (e) {
      setProblem((e as Error).message);
      const fields = e instanceof PackageRequestError ? e.details.fields : undefined;
      if (fields && typeof fields === "object") setFieldErrors(fields as Record<string, string>);
    } finally {
      setSaving(false);
      flow?.onBusy(false);
    }
  };
  // "Test connection" (with the saved settings): the package calls its first read tool, logged like any call.
  const canCheck = view.answer?.canRun === true && data.saved !== null && !disabled;
  const check = async () => {
    setChecking(true);
    setChecked(null);
    try {
      setChecked(
        await call<ConnectionCheck>(settingsPath(id, instance).replace(/\/settings$/u, "/check"), {
          method: "POST",
        }),
      );
    } catch (e) {
      setChecked({ ok: false, ms: 0, tool: "", error: (e as Error).message });
    } finally {
      setChecking(false);
      onChange?.();
    }
  };
  // With pairing (#563), address and key stand folded below: nobody has to fill them in by hand.
  const byHand = data.pairing ? [data.pairing.address, data.pairing.key] : [];
  const renderField = (f: PackageSettings["fields"][number]) => {
    const fid = `${ids}-${f.key}`;
    const help = de && f.helpDe ? f.helpDe : f.help;
    const link = settingLink(f.link, form);
    const error = fieldErrors[f.key];
    const described = [help ? `${fid}-help` : "", error ? `${fid}-error` : ""]
      .filter(Boolean)
      .join(" ");
    const value = form[f.key];
    const common = {
      id: fid,
      ...(described ? { "aria-describedby": described } : {}),
      ...(error ? { "aria-invalid": true } : {}),
      ...(f.required ? { required: true } : {}),
    };
    const label = (de && f.nameDe ? f.nameDe : f.name) + (f.required ? " *" : "");
    const optionLabel = (o: { label: string; labelDe?: string }) =>
      de && o.labelDe ? o.labelDe : o.label;
    let input: ReactNode;
    if (f.type === "yesno")
      input = (
        <input
          {...common}
          type="checkbox"
          checked={value === true}
          onChange={(e) => {
            set(f.key, e.currentTarget.checked);
          }}
        />
      );
    else if (f.type === "multiline" && f.lookup && view.answer?.canRun === true && !disabled)
      input = (
        <LookupField
          {...common}
          labelId={`${fid}-label`}
          value={typeof value === "string" ? value : ""}
          all={de && f.lookupAllDe ? f.lookupAllDe : f.lookupAll}
          allValue={f.lookupAllValue}
          texts={texts}
          load={() =>
            call<LookupResult>(`${settingsPath(id, instance)}/lookup/${f.key}`, {
              method: "POST",
              body: JSON.stringify({ values: form }),
            })
          }
          onChange={(v) => {
            set(f.key, v);
          }}
        />
      );
    else if (f.type === "multiline")
      input = (
        <textarea
          {...common}
          rows={4}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => {
            set(f.key, e.currentTarget.value);
          }}
        />
      );
    else if (f.type === "choice")
      input = (
        <select
          {...common}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => {
            set(f.key, e.currentTarget.value || undefined);
          }}
        >
          {!f.required || value === undefined ? (
            <option value="">{t("workbench.packages.settings.none-chosen")}</option>
          ) : null}
          {f.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {optionLabel(o)}
            </option>
          ))}
        </select>
      );
    else if (f.type === "multichoice") {
      const chosen = Array.isArray(value) ? value : [];
      input = (
        <span className="ba-pk-settings__choices" role="group" aria-labelledby={`${fid}-label`}>
          {f.options?.map((o) => (
            <label key={o.value} className="ba-pk-check">
              <input
                type="checkbox"
                checked={chosen.includes(o.value)}
                onChange={(e) => {
                  set(
                    f.key,
                    e.currentTarget.checked
                      ? [...chosen, o.value]
                      : chosen.filter((x) => x !== o.value),
                  );
                }}
              />{" "}
              {optionLabel(o)}
            </label>
          ))}
        </span>
      );
    } else if (f.type === "ranges")
      input = (
        <RangesInput
          id={fid}
          labelId={`${fid}-label`}
          value={typeof value === "string" ? value : ""}
          example={f.example ?? ""}
          networks={data.networks ?? []}
          texts={texts}
          invalid={!!error}
          onChange={(v) => {
            set(f.key, v);
          }}
        />
      );
    else if (f.type === "number")
      input = (
        <input
          {...common}
          type="number"
          {...(f.min !== undefined ? { min: f.min } : {})}
          {...(f.max !== undefined ? { max: f.max } : {})}
          {...(f.step !== undefined ? { step: f.step } : {})}
          value={typeof value === "number" ? value : ""}
          onChange={(e) => {
            const v = e.currentTarget.value;
            set(f.key, v === "" ? undefined : Number(v));
          }}
        />
      );
    else
      input = (
        <input
          {...common}
          type={
            f.type === "secret"
              ? "password"
              : f.type === "date"
                ? "date"
                : f.type === "address"
                  ? "url"
                  : "text"
          }
          autoComplete={f.type === "secret" ? "new-password" : "off"}
          placeholder={
            f.type === "secret" && data.secretsSet.includes(f.key)
              ? t("workbench.packages.settings.secret-set")
              : (f.example ?? "")
          }
          value={typeof value === "string" ? value : ""}
          onChange={(e) => {
            set(f.key, e.currentTarget.value);
          }}
        />
      );
    return (
      <div key={f.key} className="ba-pk-settings__field" data-type={f.type}>
        {f.type === "multichoice" || f.type === "ranges" ? (
          <span id={`${fid}-label`} className="ba-pk-settings__label">
            {label}
          </span>
        ) : (
          <label htmlFor={fid} id={`${fid}-label`} className="ba-pk-settings__label">
            {label}
          </label>
        )}
        {/* A list of ranges grows downwards: its help stands above it (#403). */}
        {f.type !== "ranges" && input}
        {(help || link) && (
          <small id={`${fid}-help`} className="ba-pk__quiet">
            {help}
            {help && link && " "}
            {link && (
              <a href={link} target="_blank" rel="noopener noreferrer">
                {t("workbench.packages.settings.link")} ↗
              </a>
            )}
          </small>
        )}
        {f.type === "ranges" && input}
        {error && (
          <small id={`${fid}-error`} className="ba-pk-bad">
            {error}
          </small>
        )}
        {f.type === "address" && typeof data.values[f.key] === "string" && (
          <CertificateCheck
            view={view}
            texts={texts}
            id={id}
            instance={instance}
            setting={f.key}
            saved={data.values[f.key] as string}
            pinned={data.pins?.[f.key] ?? null}
            changed={value !== data.values[f.key]}
            onSettings={setData}
          />
        )}
      </div>
    );
  };
  const others = data.fields.filter((f) => !byHand.includes(f.key));
  // Nothing to save while address and key are folded and there is no other field.
  const editing = others.length > 0 || handOpen;
  const body = (
    <>
      {data.saved && !flow && (
        <p className="ba-pk__quiet">
          {t("workbench.packages.settings.saved-by", {
            time: dateTime(data.saved, texts.language),
            by: data.by ?? "",
          })}
        </p>
      )}
      {data.pairing && (
        <Pairing
          view={view}
          texts={texts}
          id={id}
          instance={instance}
          data={data}
          form={form}
          onProblem={setFieldErrors}
          onPaired={(next) => {
            setData(next);
            setDraft(null);
            setFieldErrors({});
            setProblem(null);
            if (flow) return flow.onSaved(next);
            setPaired(true);
            // The proof that it works: the first read tool of the package, as "Test connection".
            if (view.answer?.canRun) void check();
            else onChange?.();
          }}
        />
      )}
      {paired && <Notice tone="good">{t("workbench.packages.pairing.done")}</Notice>}
      <form
        ref={formRef}
        {...(flow ? { id: flow.formId } : {})}
        className="ba-pk-settings"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {others.map(renderField)}
        {byHand.length > 0 && (
          <details
            className="ba-pk-pairing__by-hand"
            open={handOpen}
            onToggle={(e) => {
              setHandOpen(e.currentTarget.open);
            }}
          >
            <summary>{t("workbench.packages.pairing.by-hand")}</summary>
            {data.fields.filter((f) => byHand.includes(f.key)).map(renderField)}
          </details>
        )}
        {!flow && (
          <ButtonRow>
            {editing && (
              <Button type="submit" kind="primary" busy={saving} disabled={!draft}>
                {t("workbench.packages.settings.save")}
              </Button>
            )}
            {editing && draft && (
              <Button
                onClick={() => {
                  setDraft(null);
                  setFieldErrors({});
                  setProblem(null);
                }}
              >
                {t("workbench.packages.settings.discard")}
              </Button>
            )}
            {canCheck && (
              <Button
                busy={checking}
                disabled={!!draft}
                onClick={() => {
                  void check();
                }}
              >
                {t("workbench.packages.connection-test")}
              </Button>
            )}
          </ButtonRow>
        )}
        {editing && draft && !flow && (
          <p className="ba-pk__quiet">{t("workbench.packages.settings.unsaved")}</p>
        )}
        {checked &&
          (checked.ok ? (
            <Notice tone="good">
              {t("workbench.packages.connection-test.ok", { ms: String(checked.ms) })}
            </Notice>
          ) : checked.tool === null ? (
            <Notice tone="warn">{t("workbench.packages.connection-test.none")}</Notice>
          ) : (
            <Notice tone="bad">
              {t("workbench.packages.connection-test.failed", { error: checked.error ?? "" })}
            </Notice>
          ))}
        {checked?.tool && <CheckDetails checked={checked} texts={texts} />}
        {saved && <Notice tone="good">{t("workbench.packages.settings.done")}</Notice>}
        {problem && <Notice tone="bad">{problem}</Notice>}
      </form>
    </>
  );
  if (bare) return body;
  return (
    <section aria-labelledby="pk-settings" className="ba-pk-card">
      <SectionTitle id="pk-settings">{t("workbench.packages.tab.settings")}</SectionTitle>
      {body}
    </section>
  );
}

/** One range of a `ranges` setting: what it covers, or why it is not taken (with the range likely meant). */
function rangeNote(entry: string, texts: Texts): { bad: boolean; text: string } | null {
  const t = texts.t;
  if (!entry.trim()) return null;
  const r = checkRange(entry);
  if (!r.ok)
    return {
      bad: true,
      text:
        r.problem === "wide"
          ? t("workbench.packages.ranges.wide", { entry: r.entry, block: r.block, meant: r.meant })
          : t(`workbench.packages.ranges.${r.problem}`, { entry: r.entry }),
    };
  const hosts =
    Number(r.hosts) <= Number.MAX_SAFE_INTEGER
      ? Number(r.hosts).toLocaleString(texts.language)
      : r.hosts;
  const text = t("workbench.packages.ranges.ok", {
    cidr: r.cidr,
    first: r.first,
    last: r.last,
    hosts,
  });
  return {
    bad: false,
    text: r.mask ? `${text}, ${t("workbench.packages.ranges.mask", { mask: r.mask })}` : text,
  };
}

/** The range an entry means, written plainly, to compare entries with known networks; the entry when not taken. */
const plainRange = (entry: string) => {
  const r = checkRange(entry);
  return r.ok ? r.cidr : entry.trim();
};

/**
 * A setting of type `ranges` as a list (#403): one row per range, checked as the admin types, with a button to
 * remove it and one to add a row; below, the networks the app knows, a tap adds or removes one. It is saved as
 * the same text as before (entries joined by ", "), so packages read it unchanged.
 */
export function RangesInput({
  id,
  labelId,
  value,
  example,
  networks,
  texts,
  invalid,
  onChange,
}: {
  id: string;
  labelId: string;
  value: string;
  example: string;
  networks: readonly KnownNetwork[];
  texts: Texts;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const join = (list: readonly string[]) =>
    list
      .map((x) => x.trim())
      .filter(Boolean)
      .join(", ");
  // Rows are kept here, so an empty row stays while the admin types; a new value from outside (discard) wins.
  const [rows, setRows] = useState<string[]>(() => rangeEntries(value));
  const focus = useRef<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (join(rows) !== join(rangeEntries(value))) setRows(rangeEntries(value));
    // Only a change of the value from outside resets the rows.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- rows are compared, not followed
  }, [value]);
  useEffect(() => {
    if (focus.current === null) return;
    list.current?.querySelectorAll("input")[focus.current]?.focus();
    focus.current = null;
  });
  const change = (next: string[]) => {
    setRows(next);
    onChange(join(next));
  };
  const shown = rows.length ? rows : [""];
  const chosen = new Set(rows.map(plainRange));
  return (
    <div className="ba-pk-ranges" role="group" aria-labelledby={labelId}>
      <ol ref={list} className="ba-pk-ranges__rows">
        {shown.map((row, i) => {
          const note = rangeNote(row, texts);
          const rowId = i === 0 ? id : `${id}-${i}`;
          return (
            <li key={i} className="ba-pk-ranges__row">
              <input
                id={rowId}
                type="text"
                autoComplete="off"
                spellCheck={false}
                inputMode="text"
                aria-label={t("workbench.packages.ranges.entry", { n: String(i + 1) })}
                {...(note ? { "aria-describedby": `${rowId}-note` } : {})}
                {...(note?.bad || (invalid && !note) ? { "aria-invalid": true } : {})}
                placeholder={i === 0 ? example : ""}
                value={row}
                onChange={(e) => {
                  const next = [...shown];
                  next[i] = e.currentTarget.value;
                  change(next);
                }}
              />
              <Button
                small
                aria-label={t("workbench.packages.ranges.remove", {
                  entry: row.trim() || String(i + 1),
                })}
                disabled={shown.length === 1 && !row}
                onClick={() => {
                  focus.current = Math.max(0, i - 1);
                  change(shown.filter((_, j) => j !== i));
                }}
              >
                ×
              </Button>
              {note && (
                <small id={`${rowId}-note`} className={note.bad ? "ba-pk-bad" : "ba-pk__quiet"}>
                  {note.text}
                </small>
              )}
            </li>
          );
        })}
      </ol>
      <span>
        <Button
          small
          onClick={() => {
            focus.current = shown.length;
            setRows([...shown, ""]);
          }}
        >
          {t("workbench.packages.ranges.add")}
        </Button>
      </span>
      {networks.length > 0 && (
        <div className="ba-pk-ranges__found" role="group" aria-labelledby={`${id}-found`}>
          <span id={`${id}-found`} className="ba-pk-settings__label">
            {t("workbench.packages.ranges.found")}
          </span>
          <small className="ba-pk__quiet">{t("workbench.packages.ranges.found-help")}</small>
          <span className="ba-pk-ranges__chips">
            {networks.map((n) => {
              const on = chosen.has(n.range);
              return (
                <button
                  key={n.range}
                  type="button"
                  className="ba-pk-ranges__chip"
                  aria-pressed={on}
                  onClick={() => {
                    change(
                      on
                        ? rows.filter((r) => plainRange(r) !== n.range)
                        : [...rows.filter((r) => r.trim()), n.range],
                    );
                  }}
                >
                  <span aria-hidden="true">{on ? "✓" : "+"}</span> {n.range}{" "}
                  <span className="ba-pk__quiet">· {de && n.labelDe ? n.labelDe : n.label}</span>
                </button>
              );
            })}
          </span>
        </div>
      )}
    </div>
  );
}

/** What "Test connection" did: the tool and its input, what it answered, what it logged and whom it called. */
function CheckDetails({ checked, texts }: { checked: ConnectionCheck; texts: Texts }) {
  const t = texts.t;
  const input =
    checked.input && Object.keys(checked.input).length
      ? JSON.stringify(checked.input)
      : t("workbench.packages.connection-test.no-input");
  return (
    <details className="ba-pk-check" open={!!checked.answer || !!checked.log?.length}>
      <summary>
        {t("workbench.packages.connection-test.what", { tool: checked.tool ?? "" })},{" "}
        {t("workbench.packages.connection-test.input", { input })}
      </summary>
      {checked.answer && (
        <>
          <h4>{t("workbench.packages.connection-test.answer")}</h4>
          <pre>{checked.answer}</pre>
        </>
      )}
      {!!checked.log?.length && (
        <>
          <h4>{t("workbench.packages.connection-test.log")}</h4>
          <pre>{checked.log.join("\n")}</pre>
        </>
      )}
      {!!checked.net?.length && (
        <>
          <h4>{t("workbench.packages.connection-test.net")}</h4>
          <ul>
            {checked.net.map((n, i) => (
              <li key={i}>
                {n.method} {n.host}: {n.status ?? "–"}
                {n.count > 1 ? ` (${n.count}×)` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** File as base64, without "data:…," in front. */
const asBase64 = (file: File) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => {
      done(String(reader.result).replace(/^data:[^,]*,/u, ""));
    };
    reader.onerror = () => {
      fail(reader.error ?? new Error("file"));
    };
    reader.readAsDataURL(file);
  });

/** A file the package made, as an address in the browser to view and download. */
const asAddress = (f: { type: string; data: string }) =>
  URL.createObjectURL(
    new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.type }),
  );

/** Test tab (#178, Ablago's "Ausprobieren"): a sample file through the package, nothing changes. */
function PackageTestTab({
  view,
  texts,
  id,
  test,
  draft,
  toSettings,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  test: PackageTest;
  draft: Draft | null;
  toSettings: () => void;
}) {
  const t = texts.t;
  const ids = useId();
  const [file, setFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);
  const fits = !file || fileTypeFits(test.fileTypes, file.type);
  const help = texts.language.startsWith("de") && test.helpDe ? test.helpDe : test.help;
  const start = async () => {
    if (!file) return;
    setRunning(true);
    setProblem(null);
    setResult(null);
    try {
      setResult(
        await view.call<TestResult>(`/item/${encodeURIComponent(id)}/test`, {
          method: "POST",
          body: JSON.stringify({
            name: file.name,
            type: file.type,
            data: await asBase64(file),
            settings: draft ? filled(draft) : {},
          }),
        }),
      );
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setRunning(false);
    }
  };
  return (
    <>
      <section aria-labelledby="pk-test" className="ba-pk-card">
        <SectionTitle id="pk-test">{t("workbench.packages.test.title")}</SectionTitle>
        <p className="ba-pk__quiet">{help ?? t("workbench.packages.test.lead")}</p>
        {draft && (
          <p className="ba-pk__quiet">
            {t("workbench.packages.test.with-draft")}{" "}
            <Button small kind="link" onClick={toSettings}>
              {t("workbench.packages.test.to-settings")}
            </Button>
          </p>
        )}
        <div className="ba-pk-test-file">
          <label htmlFor={`${ids}-file`}>{t("workbench.packages.test.file")}</label>
          <input
            id={`${ids}-file`}
            type="file"
            accept={test.fileTypes.join(",")}
            aria-describedby={`${ids}-types`}
            onChange={(e) => {
              setFile(e.currentTarget.files?.[0] ?? null);
              setResult(null);
              setProblem(null);
            }}
          />
          <small id={`${ids}-types`} className="ba-pk__quiet">
            {t("workbench.packages.test.types", { types: test.fileTypes.join(", ") })}
          </small>
        </div>
        {!fits && <Notice tone="bad">{t("workbench.packages.test.type-wrong")}</Notice>}
        <ButtonRow>
          <Button
            kind="primary"
            busy={running}
            disabled={!file || !fits}
            onClick={() => {
              void start();
            }}
          >
            {t("workbench.packages.test.start")}
          </Button>
        </ButtonRow>
        <p className="ba-pk__quiet">{t("workbench.packages.test.thrown-away")}</p>
        {problem && <Notice tone="bad">{problem}</Notice>}
      </section>
      {result && <TestOutcome texts={texts} result={result} />}
    </>
  );
}

/** What a test gave: ok or not, time and memory, lines, notes per page and the files it made. */
function TestOutcome({ texts, result }: { texts: Texts; result: TestResult }) {
  const t = texts.t;
  const lang = texts.language;
  const addresses = useMemo(() => result.files.map(asAddress), [result]);
  useEffect(
    () => () => {
      for (const a of addresses) URL.revokeObjectURL(a);
    },
    [addresses],
  );
  const nothing = result.ok && !result.lines.length && !result.notes.length && !result.files.length;
  return (
    <section aria-labelledby="pk-test-result" className="ba-pk-card">
      <SectionTitle id="pk-test-result">{t("workbench.packages.test.result")}</SectionTitle>
      <p>
        <Tag tone={result.ok ? "good" : "bad"} small>
          {t(result.ok ? "workbench.packages.test.ok" : "workbench.packages.run.error")}
        </Tag>{" "}
        <span className="ba-pk__quiet">
          {t("workbench.packages.log.measure", {
            seconds: seconds(result.ms, lang),
            mb: number(result.memoryMB, lang),
          })}
        </span>
      </p>
      {result.error && <Notice tone="bad">{result.error}</Notice>}
      {result.notes.length > 0 && (
        <ul className="ba-pk-contents" aria-label={t("workbench.packages.test.notes")}>
          {result.notes.map((n, i) => (
            <li key={i}>
              {n.page !== undefined && (
                <strong>{t("workbench.packages.test.page", { page: n.page })} </strong>
              )}
              {n.text}
            </li>
          ))}
        </ul>
      )}
      {result.lines.length > 0 && (
        <ol className="ba-pk-lines" aria-label={t("workbench.packages.run.lines")}>
          {result.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      )}
      {result.files.length > 0 && (
        <ul className="ba-pk-contents" aria-label={t("workbench.packages.test.files")}>
          {result.files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <code>{f.name}</code> ·{" "}
              <a href={addresses[i]} target="_blank" rel="noreferrer">
                {t("workbench.packages.test.view")}
              </a>{" "}
              ·{" "}
              <a href={addresses[i]} download={f.name}>
                {t("workbench.packages.test.download")}
              </a>
            </li>
          ))}
        </ul>
      )}
      {nothing && <p className="ba-pk__quiet">{t("workbench.packages.test.nothing")}</p>}
    </section>
  );
}

function originText(p: InstalledPackage, texts: Texts): ReactNode {
  const t = texts.t;
  if (p.origin.kind === "catalogue")
    return t("workbench.packages.origin.catalogue", { host: new URL(p.origin.url).host });
  return t(`workbench.packages.origin.${p.origin.kind}`);
}

/** "French and Dutch" in the person's language; codes stay when the browser knows no names. */
export function languageNames(codes: readonly string[], language: string): string {
  let names: string[];
  try {
    const display = new Intl.DisplayNames([language], { type: "language" });
    names = codes.map((c) => display.of(c) ?? c);
  } catch {
    names = [...codes];
  }
  try {
    return new Intl.ListFormat(language, { type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}

/**
 * The name of a content kind: the Workbench's own text, else the app's text that the kind names as its label (an
 * app's own kind such as `custoshome.kind.discovery`), else the label or the kind as it is.
 */
const kindName = (kind: string, texts: Texts, label?: string) =>
  texts.has(`workbench.packages.kind.${kind}`)
    ? texts.t(`workbench.packages.kind.${kind}`)
    : label && texts.has(label)
      ? texts.t(label)
      : (label ?? kind);

function CodeRights({
  texts,
  code,
}: {
  texts: Texts;
  code: NonNullable<InstalledPackage["code"]>;
}) {
  const t = texts.t;
  const de = texts.language.split("-")[0] === "de";
  const locked = (code.tools ?? []).filter((x) => x.assistant);
  const lines = [
    ...code.rights.map((r) => t("workbench.packages.right.right", { name: r })),
    ...code.network.map((n) => t("workbench.packages.right.network", { name: n })),
    ...code.addresses.map((n) => t("workbench.packages.right.address", { name: n })),
    ...code.events.map((n) => t("workbench.packages.right.event", { name: n })),
    ...(code.actions ? [t("workbench.packages.right.actions")] : []),
    // Tools locked for AI assistants until an admin allows them (#344).
    ...(locked.length
      ? [
          t("workbench.packages.right.locked", {
            names: locked.map((x) => (de ? x.titleDe : x.title)).join(", "),
          }),
        ]
      : []),
  ];
  return (
    <section aria-labelledby="pk-rights">
      <SectionTitle id="pk-rights">{t("workbench.packages.rights")}</SectionTitle>
      {lines.length ? (
        <ul className="ba-pk-contents">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <p className="ba-pk__quiet">{t("workbench.packages.rights-none")}</p>
      )}
    </section>
  );
}

/** The code of a package on the overview: state, account, counts, last call and its actions (#58). */
function CodeState({
  view,
  texts,
  id,
  item,
  reload,
  toHistory,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  item: PackageItemAnswer;
  reload: () => Promise<void>;
  toHistory: () => void;
}) {
  const t = texts.t;
  const ids = useId();
  const state = item.state;
  const [action, setAction] = useState("");
  const [data, setData] = useState("");
  const [result, setResult] = useState<CallResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  if (!state) return null;
  const actions = item.installed?.code?.actions === true;

  const start = async () => {
    setProblem(null);
    let parsed: unknown = {};
    if (data.trim()) {
      try {
        parsed = JSON.parse(data);
      } catch {
        setProblem(t("workbench.packages.action-json"));
        return;
      }
    }
    setRunning(true);
    try {
      setResult(
        await view.call<CallResult>(`/item/${encodeURIComponent(id)}/action`, {
          method: "POST",
          body: JSON.stringify({ action, data: parsed }),
        }),
      );
      await reload();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section aria-labelledby="pk-run">
      <SectionTitle id="pk-run">{t("workbench.packages.run")}</SectionTitle>
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <Facts
        rows={[
          {
            label: t("workbench.packages.run.state"),
            value: (
              <Tag tone={state.loaded ? "good" : "bad"} small>
                {t(
                  state.loaded ? "workbench.packages.run.loaded" : "workbench.packages.run.stopped",
                )}
              </Tag>
            ),
          },
          {
            label: t("workbench.packages.run.account"),
            value: state.account ? <code>{state.account.name ?? state.account.id}</code> : "–",
          },
          {
            label: t("workbench.packages.run.calls"),
            value: t("workbench.packages.run.calls-value", {
              calls: state.calls,
              failures: state.failures,
            }),
          },
          ...(state.lastCall
            ? [
                {
                  label: t("workbench.packages.run.last"),
                  value: dateTime(state.lastCall, texts.language),
                },
              ]
            : []),
        ]}
      />
      <ButtonRow>
        <Button small onClick={toHistory}>
          {t("workbench.packages.run.to-history")}
        </Button>
      </ButtonRow>
      {actions && (
        <form
          className="ba-pk-action"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <label htmlFor={`${ids}-action`}>{t("workbench.packages.action")}</label>
          <input
            id={`${ids}-action`}
            value={action}
            required
            onChange={(e) => {
              setAction(e.currentTarget.value);
            }}
          />
          <label htmlFor={`${ids}-data`}>{t("workbench.packages.action-data")}</label>
          <textarea
            id={`${ids}-data`}
            rows={3}
            value={data}
            placeholder="{}"
            onChange={(e) => {
              setData(e.currentTarget.value);
            }}
          />
          <div>
            <Button type="submit" small busy={running} disabled={!action.trim()}>
              {t("workbench.packages.action-start")}
            </Button>
          </div>
          {problem && <Notice tone="bad">{problem}</Notice>}
          {result && (
            <Notice tone={result.ok ? "good" : "bad"}>
              {result.ok
                ? t("workbench.packages.action-done", { ms: result.ms })
                : t("workbench.packages.action-failed", { error: result.error ?? "" })}
            </Notice>
          )}
          {result?.result && <pre className="ba-pk-text">{result.result}</pre>}
        </form>
      )}
    </section>
  );
}

/** What the code of a package stored for itself, and "Delete stored data" (#58). */
function StoredData({
  view,
  texts,
  id,
  item,
  setItem,
}: {
  view: PackagesView;
  texts: Texts;
  id: string;
  item: PackageItemAnswer;
  reload: () => Promise<void>;
  setItem: (item: PackageItemAnswer) => void;
}) {
  const t = texts.t;
  const [sure, setSure] = useState(false);
  const total = item.data.reduce((n, d) => n + d.size, 0);
  return (
    <section aria-labelledby="pk-data">
      <SectionTitle id="pk-data">{t("workbench.packages.data")}</SectionTitle>
      <p className="ba-pk__quiet">
        {t("workbench.packages.data-lead", {
          count: item.data.length,
          size: size(total, texts.language),
        })}
      </p>
      <dl className="ba-pk-data">
        {item.data.map((d) => (
          <div key={d.key}>
            <dt>
              <code>{d.key}</code> · {size(d.size, texts.language)}
            </dt>
            <dd>{d.preview ?? t("workbench.packages.data-binary")}</dd>
          </div>
        ))}
      </dl>
      {sure ? (
        <>
          <Notice tone="warn">{t("workbench.packages.data-sure")}</Notice>
          <ButtonRow>
            <Button
              small
              kind="danger"
              onClick={() => {
                void view
                  .call<PackageItemAnswer>(`/item/${encodeURIComponent(id)}/data`, {
                    method: "DELETE",
                  })
                  .then(setItem)
                  .finally(() => {
                    setSure(false);
                  });
              }}
            >
              {t("workbench.packages.data-delete")}
            </Button>
            <Button
              small
              onClick={() => {
                setSure(false);
              }}
            >
              {t("workbench.packages.cancel")}
            </Button>
          </ButtonRow>
        </>
      ) : (
        <Button
          small
          kind="danger"
          onClick={() => {
            setSure(true);
          }}
        >
          {t("workbench.packages.data-delete")}
        </Button>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------------ preview

type PlanCode = NonNullable<InstallPlan["items"][number]["code"]>;
type MayPoint = PlanCode["rights"][number];

/**
 * What a package's code may do, in the reader's language (#261): read tools in one line, a tool that changes
 * something marked, an address by the name of its setting. Lines the app names itself (its events and rights)
 * come as the server wrote them.
 */
function MayDo({ texts, code }: { texts: Texts; code: PlanCode }) {
  const t = texts.t;
  const de = texts.language.split("-")[0] === "de";
  const name = (r: MayPoint) => (de ? (r.nameDe ?? r.name) : r.name) ?? r.key;
  const reads = code.rights.filter((r) => r.kind === "tool" && r.tool !== "write" && !r.assistant);
  const locked = code.rights.filter((r) => r.kind === "tool" && r.assistant);
  const lines: { key: string; text: string; new: boolean; changes?: boolean }[] = [];
  for (const fresh of [false, true]) {
    const group = reads.filter((r) => r.new === fresh);
    if (group.length)
      lines.push({
        key: `read-${String(fresh)}`,
        text: t("workbench.packages.preview.may-read", { names: group.map(name).join(", ") }),
        new: fresh,
      });
  }
  for (const r of code.rights) {
    const key = `${r.kind}-${r.key}`;
    const line = (text: string, changes?: boolean) => {
      lines.push({ key, text, new: r.new, ...(changes ? { changes } : {}) });
    };
    if (r.kind === "tool") {
      if (r.tool === "write")
        line(t("workbench.packages.preview.may-write", { name: name(r) }), true);
    } else if (r.kind === "address")
      line(t("workbench.packages.preview.may-address", { name: name(r) }));
    else if (r.kind === "network")
      line(t("workbench.packages.preview.may-internet", { address: r.key }));
    else if (r.kind === "actions") line(t("workbench.packages.preview.may-actions"));
    else line(r.text);
  }
  // Tools that reach far stay locked for AI assistants until an admin allows them (#344).
  if (locked.length)
    lines.push({
      key: "locked",
      text: t("workbench.packages.preview.may-locked", { names: locked.map(name).join(", ") }),
      new: locked.some((r) => r.new),
    });
  return (
    <>
      <h3 className="ba-pk-item__sub">{t("workbench.packages.preview.may")}</h3>
      <p className="ba-pk__quiet">{t(`workbench.packages.preview.may-${code.level}`)}</p>
      <ul className="ba-pk-contents">
        {lines.map((l) => (
          <li key={l.key}>
            {l.text}
            {l.changes && (
              <>
                {" "}
                <Tag small tone="warn">
                  {t("workbench.packages.preview.may-changes")}
                </Tag>
              </>
            )}
            {l.new && (
              <>
                {" "}
                <Tag small tone="warn">
                  {t("workbench.packages.preview.new")}
                </Tag>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** What only a person can confirm before an install: a doubtful origin or a newly named publisher (#261). */
export function PlanConfirmations({
  plan,
  texts,
  given,
  onGive,
}: {
  plan: InstallPlan;
  texts: Texts;
  given: Record<string, boolean>;
  onGive: (given: Record<string, boolean>) => void;
}) {
  const t = texts.t;
  const needed = confirmationsOf(plan);
  if (needed.length === 0) return null;
  return (
    <DialogSteps>
      {needed.map((k, i) => (
        <DialogStep
          key={k}
          state="ask"
          nr={i + 1}
          title={t(`workbench.packages.confirm.${k}`, { ids: plan.confirm[k].join(", ") })}
        >
          <p>{t(`workbench.packages.confirm.${k}-why`)}</p>
          <label className="ba-pk-check">
            <input
              type="checkbox"
              checked={given[k] === true}
              onChange={(e) => {
                onGive({ ...given, [k]: e.currentTarget.checked });
              }}
            />{" "}
            {t("workbench.packages.preview.agree")}
          </label>
        </DialogStep>
      ))}
    </DialogSteps>
  );
}

/** One package of an install plan: where it comes from, what it brings and what it may do. */
export function PlanItem({ item, texts }: { item: InstallPlan["items"][number]; texts: Texts }) {
  const t = texts.t;
  const lang = texts.language;
  return (
    <section className="ba-pk-item" aria-label={item.name}>
      <h2 className="ba-pk-item__title">
        {localName(item, lang).name}{" "}
        <Tag small tone={item.action === "install" ? "info" : "warn"}>
          {item.installed
            ? t("workbench.packages.preview.from-to", {
                from: item.installed,
                to: item.version,
              })
            : item.version}
        </Tag>{" "}
        {!item.chosen && (
          <Tag small tone="muted">
            {t("workbench.packages.comes-along")}
          </Tag>
        )}
      </h2>
      <Facts
        rows={[
          {
            label: t("workbench.packages.fact.origin"),
            value: (
              <Tag small tone={ORIGIN_TONE[originKey(item.check)] ?? "muted"}>
                {t(`workbench.packages.check.${originKey(item.check)}`)}
              </Tag>
            ),
          },
          {
            label: t("workbench.packages.fact.publisher"),
            value: item.publisher ? (
              <>
                <code>{item.publisher}</code>{" "}
                {!item.publisherChecked && (
                  <span className="ba-pk__quiet">
                    {t("workbench.packages.publisher-unchecked")}
                  </span>
                )}
              </>
            ) : (
              t("workbench.packages.publisher-none")
            ),
          },
          { label: t("workbench.packages.fact.licence"), value: item.licence },
          { label: t("workbench.packages.fact.size"), value: size(item.size, lang) },
        ]}
      />
      {item.contents.length > 0 && (
        <ul className="ba-pk-contents">
          {item.contents.map((c) => (
            <li key={c.kind}>
              <strong>{kindName(c.kind, texts, c.label)}</strong>
              {c.added.length > 0 &&
                ` · ${t("workbench.packages.preview.added")}: ${c.added.join(", ")}`}
              {c.changed.length > 0 &&
                ` · ${t("workbench.packages.preview.changed")}: ${c.changed.join(", ")}`}
              {c.removed.length > 0 &&
                ` · ${t("workbench.packages.preview.removed")}: ${c.removed.join(", ")}`}
            </li>
          ))}
        </ul>
      )}
      {item.code && <MayDo texts={texts} code={item.code} />}
      {item.dependencies.length > 0 && (
        <p className="ba-pk__quiet">
          {t("workbench.packages.needs")}:{" "}
          {item.dependencies
            .map((d) => `${d.id} ${d.range}${d.installed ? ` (${d.installed})` : ""}`)
            .join(", ")}
        </p>
      )}
      {item.missingLanguages && item.missingLanguages.length > 0 && (
        <Notice tone="warn">
          {t("workbench.packages.preview.language-missing", {
            languages: languageNames(item.missingLanguages, lang),
          })}
        </Notice>
      )}
      {item.notes.map((n) => (
        <Notice key={n} tone="info">
          {n}
        </Notice>
      ))}
    </section>
  );
}

/**
 * The window of a package flow (#416, after the dialog of #413): the preview of installing, updating or removing,
 * then the run, then what came of it, all in one window over the page. Only what the app's own settings do not
 * already allow is asked: a doubtful origin or a newly named publisher (#261). While it runs it cannot be closed.
 */
function PackageFlow({ view, texts }: { view: PackagesView; texts: Texts }) {
  const t = texts.t;
  const lang = texts.language;
  const plan = view.plan;
  const result = view.result;
  const needed = plan ? confirmationsOf(plan) : [];
  const [given, setGiven] = useState<Record<string, boolean>>({});
  const [keepData, setKeepData] = useState(true);
  const dialogTexts = lang.split("-")[0] === "de" ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN;
  const running = view.busy === "run";
  const close = running ? undefined : view.closePlan;

  if (result && !plan) {
    const counts = resultCounts(result);
    return (
      <Dialog
        title={t("workbench.packages.done")}
        intro={<span role="status">{t("workbench.packages.done-lead", counts)}</span>}
        texts={dialogTexts}
        onClose={view.closePlan}
        actions={
          <Button kind="primary" onClick={view.closePlan}>
            {t("workbench.packages.close")}
          </Button>
        }
      >
        <RunSteps texts={texts} result={result} />
      </Dialog>
    );
  }
  if (!plan) return null;

  const ready = plan.problems.length === 0 && needed.every((k) => given[k] === true);
  const updating = plan.kind === "install" && plan.items.every((i) => i.action !== "install");
  const title =
    plan.kind === "remove"
      ? t("workbench.packages.preview.remove")
      : updating
        ? t("workbench.packages.preview.update")
        : t("workbench.packages.preview.install");
  const action =
    plan.kind === "remove"
      ? t("workbench.packages.remove")
      : updating
        ? t("workbench.packages.update")
        : t("workbench.packages.install");
  // Pressing the button confirms what the preview lists; a preview that cannot run offers only "Close", with the
  // reasons above it.
  const blocked = plan.problems.length > 0 || plan.items.length === 0;
  const hint = blocked
    ? undefined
    : !ready
      ? t("workbench.packages.preview.tick-first")
      : undefined;
  const actions = blocked ? (
    <Button kind="primary" onClick={view.closePlan}>
      {t("workbench.packages.close")}
    </Button>
  ) : (
    <>
      <Button onClick={view.closePlan} disabled={running}>
        {t("workbench.packages.cancel")}
      </Button>
      <Button
        kind={plan.kind === "remove" ? "danger" : "primary"}
        disabled={!ready}
        busy={running}
        busyText={t("workbench.packages.running")}
        onClick={() => {
          void view.run(
            plan.kind === "remove"
              ? { keepData }
              : {
                  origin: given.origin === true,
                  rights: true,
                  publisher: given.publisher === true,
                },
          );
        }}
      >
        {action}
      </Button>
    </>
  );

  return (
    <Dialog
      title={title}
      intro={
        blocked
          ? t("workbench.packages.preview.blocked")
          : plan.kind === "remove"
            ? t("workbench.packages.preview.remove-lead")
            : t("workbench.packages.preview.lead", {
                count: plan.items.length,
                size: size(plan.size, lang),
                action,
              })
      }
      texts={dialogTexts}
      onClose={close}
      hint={hint}
      actions={actions}
    >
      {view.error && <Notice tone="bad">{view.error}</Notice>}
      {plan.problems.map((p) => (
        <Notice key={p} tone="bad">
          {p}
        </Notice>
      ))}
      {plan.kind === "remove" && (
        <label className="ba-pk-check">
          <input
            type="checkbox"
            checked={keepData}
            onChange={(e) => {
              setKeepData(e.currentTarget.checked);
            }}
          />{" "}
          {t("workbench.packages.preview.keep-data")}
        </label>
      )}
      {plan.kind === "install" && (
        <PlanConfirmations plan={plan} texts={texts} given={given} onGive={setGiven} />
      )}
      {plan.kind === "install"
        ? plan.items.map((item) => <PlanItem key={item.id} item={item} texts={texts} />)
        : plan.items.map((item) => (
            <section key={item.id} className="ba-pk-item" aria-label={item.name}>
              <h2 className="ba-pk-item__title">
                {item.name} <Tag small>{item.version}</Tag>
              </h2>
              {item.dependents.length > 0 && (
                <Notice tone="bad">
                  {t("workbench.packages.preview.needed-by", { ids: item.dependents.join(", ") })}
                </Notice>
              )}
              <ul className="ba-pk-contents">
                {item.contents.map((c) => (
                  <li key={c.kind}>
                    <strong>{kindName(c.kind, texts, c.label)}</strong>
                    {c.removed.length > 0 &&
                      ` · ${t("workbench.packages.preview.goes")}: ${c.removed.join(", ")}`}
                    {c.kept.length > 0 &&
                      ` · ${t("workbench.packages.preview.stays")}: ${c.kept.join(", ")}`}
                  </li>
                ))}
              </ul>
            </section>
          ))}
    </Dialog>
  );
}

/** What came of a run, one step per package: done, skipped (waiting) or failed. */
function RunSteps({ texts, result }: { texts: Texts; result: RunResult }) {
  const t = texts.t;
  return (
    <DialogSteps label={t("workbench.packages.done")}>
      {result.packages.map((p) => (
        <DialogStep
          key={p.id}
          state={p.ok ? "done" : p.skipped ? "waiting" : "failed"}
          stateLabel={t(
            p.ok
              ? "workbench.packages.result.ok"
              : p.skipped
                ? "workbench.packages.result.skipped"
                : "workbench.packages.result.failed",
          )}
          title={`${p.name}${p.version ? ` ${p.version}` : ""}`}
        >
          {p.message}
        </DialogStep>
      ))}
    </DialogSteps>
  );
}

// ------------------------------------------------------------------------------------ further pages

function SourcesPage({ view, texts, head }: { view: PackagesView; texts: Texts; head: Head }) {
  const t = texts.t;
  const ids = useId();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [url, setUrl] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { call } = view;
  const load = useCallback(async () => {
    try {
      setSources(await call<Source[]>("/sources"));
    } catch (e) {
      setProblem((e as Error).message);
    }
  }, [call]);
  useEffect(() => {
    void load();
  }, [load]);
  const change = async (init: RequestInit, path = "/sources") => {
    setProblem(null);
    try {
      setSources(await call<Source[]>(path, init));
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    }
  };
  return (
    <>
      {head(t("workbench.packages.page.sources"), <p>{t("workbench.packages.sources-lead")}</p>)}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {sources && (
        <ul className="ba-pk-sources">
          {sources.map((s) => (
            <li key={s.url}>
              <div className="ba-pk-sources__head">
                <code>{s.url}</code>{" "}
                {s.official ? (
                  <Tag small tone="good">
                    {t("workbench.packages.source.official")}
                  </Tag>
                ) : (
                  <Tag small tone={s.active ? "info" : "muted"}>
                    {t(s.active ? "workbench.packages.source.on" : "workbench.packages.source.off")}
                  </Tag>
                )}
              </div>
              {s.fingerprint && (
                <p className="ba-pk__quiet">
                  {t("workbench.packages.source.key", { fingerprint: s.fingerprint })}
                </p>
              )}
              {s.locked && (
                <Notice tone="bad">
                  {t("workbench.packages.source.locked", { fingerprint: s.locked.fingerprint })}{" "}
                  <Button
                    small
                    onClick={() => {
                      void change(
                        {
                          method: "POST",
                          body: JSON.stringify({ url: s.url, fingerprint: s.locked?.fingerprint }),
                        },
                        "/sources/key",
                      );
                    }}
                  >
                    {t("workbench.packages.source.confirm-key")}
                  </Button>
                </Notice>
              )}
              {!s.official && (
                <ButtonRow>
                  <Button
                    small
                    onClick={() => {
                      void change({
                        method: "PATCH",
                        body: JSON.stringify({ url: s.url, active: !s.active }),
                      });
                    }}
                  >
                    {t(
                      s.active
                        ? "workbench.packages.source.switch-off"
                        : "workbench.packages.source.switch-on",
                    )}
                  </Button>
                  <Button
                    small
                    kind="danger"
                    onClick={() => {
                      void change(
                        { method: "DELETE" },
                        `/sources?url=${encodeURIComponent(s.url)}`,
                      );
                    }}
                  >
                    {t("workbench.packages.source.remove")}
                  </Button>
                </ButtonRow>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="ba-pk-add"
        onSubmit={(e) => {
          e.preventDefault();
          void change({
            method: "POST",
            body: JSON.stringify({ url, ...(fingerprint.trim() ? { fingerprint } : {}) }),
          }).then((ok) => {
            if (ok) {
              setUrl("");
              setFingerprint("");
            }
          });
        }}
      >
        <SectionTitle id={`${ids}-add`}>{t("workbench.packages.source.add")}</SectionTitle>
        <label htmlFor={`${ids}-url`}>{t("workbench.packages.source.url")}</label>
        <input
          id={`${ids}-url`}
          type="url"
          required
          placeholder="https://"
          value={url}
          onChange={(e) => {
            setUrl(e.currentTarget.value);
          }}
        />
        <label htmlFor={`${ids}-fingerprint`}>{t("workbench.packages.source.fingerprint")}</label>
        <input
          id={`${ids}-fingerprint`}
          value={fingerprint}
          onChange={(e) => {
            setFingerprint(e.currentTarget.value);
          }}
        />
        <p className="ba-pk__quiet">{t("workbench.packages.source.fingerprint-lead")}</p>
        <div>
          <Button type="submit" small>
            {t("workbench.packages.source.add-button")}
          </Button>
        </div>
      </form>
    </>
  );
}

/** Days before the end of a trusted certificate from which the list warns (#277). */
const CERT_SOON_DAYS = 30;

/**
 * The trusted certificates (#277): one list for every connection. Each counts at every confirmed HTTPS address it
 * names; it shows where it is used, warns before it runs out, and stops trusting one everywhere.
 */
function CertificatesPage({ view, texts, head }: { view: PackagesView; texts: Texts; head: Head }) {
  const t = texts.t;
  const [list, setList] = useState<TrustedCertificateEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { call } = view;
  useEffect(() => {
    let live = true;
    call<TrustedCertificateEntry[]>("/certificates").then(
      (l) => live && setList(l),
      (e: unknown) => live && setProblem((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [call]);
  const untrust = async (fingerprint: string) => {
    setBusy(true);
    setProblem(null);
    try {
      setList(
        await call<TrustedCertificateEntry[]>(
          `/certificates/${encodeURIComponent(fingerprint.replace(/:/g, ""))}`,
          { method: "DELETE" },
        ),
      );
      setAsking(null);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const now = Date.now();
  const nameOf = (u: TrustedCertificateEntry["usedBy"][number]) =>
    texts.language.startsWith("de") && u.de?.name ? u.de.name : u.name;
  return (
    <>
      {head(t("workbench.packages.page.certificates"), <p>{t("workbench.packages.certs.lead")}</p>)}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {list?.length === 0 && <p className="ba-pk__quiet">{t("workbench.packages.certs.none")}</p>}
      {list && list.length > 0 && (
        <ul className="ba-pk-sources ba-pk-trusted">
          {list.map((c) => {
            const ends = c.listed ? Date.parse(c.validTo) : Number.NaN;
            const ended = ends < now;
            const soon = !ended && ends - now < CERT_SOON_DAYS * 86_400_000;
            const title = c.listed
              ? (c.names[0] ?? c.subject.replace(/^.*CN=([^,]+).*$/u, "$1"))
              : `${c.fingerprint.slice(0, 23)}…`;
            return (
              <li key={c.fingerprint} aria-label={title}>
                <div className="ba-pk-sources__head">
                  <strong>{title}</strong>{" "}
                  {ended ? (
                    <Tag small tone="bad">
                      {t("workbench.packages.certs.ended")}
                    </Tag>
                  ) : soon ? (
                    <Tag small tone="warn">
                      {t("workbench.packages.certs.soon")}
                    </Tag>
                  ) : null}{" "}
                  {c.listed && c.selfSigned && (
                    <Tag small tone="muted">
                      {t("workbench.packages.cert.self-signed")}
                    </Tag>
                  )}
                </div>
                {c.listed ? (
                  <Facts
                    rows={[
                      {
                        label: t("workbench.packages.cert.names"),
                        value: c.names.join(", ") || "–",
                      },
                      { label: t("workbench.packages.cert.issuer"), value: c.issuer },
                      {
                        label: t("workbench.packages.cert.valid"),
                        value: t("workbench.packages.cert.valid-range", {
                          from: date(c.validFrom, texts.language),
                          to: date(c.validTo, texts.language),
                        }),
                      },
                      {
                        label: t("workbench.packages.cert.fingerprint"),
                        value: <code className="ba-pk-cert__fp">{c.fingerprint}</code>,
                      },
                      {
                        label: t("workbench.packages.certs.since"),
                        value: t("workbench.packages.certs.since-by", {
                          time: dateTime(c.at, texts.language),
                          by: c.by,
                        }),
                      },
                    ]}
                  />
                ) : (
                  <>
                    <code className="ba-pk-cert__fp">{c.fingerprint}</code>
                    <p className="ba-pk__quiet">{t("workbench.packages.certs.unlisted")}</p>
                  </>
                )}
                {soon && <Notice tone="warn">{t("workbench.packages.certs.soon-lead")}</Notice>}
                <SectionTitle>{t("workbench.packages.certs.used")}</SectionTitle>
                {c.usedBy.length ? (
                  <ul className="ba-pk-history">
                    {c.usedBy.map((u) => (
                      <li key={`${u.package}/${u.instance}/${u.setting}`}>
                        {nameOf(u)} · {u.instanceName} – <code>{u.address}</code>
                        {u.pinned && (
                          <span className="ba-pk__quiet">
                            {" "}
                            ({t("workbench.packages.certs.pinned-here")})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ba-pk__quiet">{t("workbench.packages.certs.unused")}</p>
                )}
                {asking === c.fingerprint ? (
                  <Notice tone="warn">
                    {t("workbench.packages.certs.ask", { count: c.usedBy.length })}
                    <ButtonRow>
                      <Button
                        small
                        kind="danger"
                        busy={busy}
                        onClick={() => void untrust(c.fingerprint)}
                      >
                        {t("workbench.packages.certs.untrust")}
                      </Button>
                      <Button small onClick={() => setAsking(null)}>
                        {t("workbench.packages.certs.keep")}
                      </Button>
                    </ButtonRow>
                  </Notice>
                ) : (
                  <ButtonRow>
                    <Button small kind="danger" onClick={() => setAsking(c.fingerprint)}>
                      {t("workbench.packages.certs.untrust")}
                    </Button>
                  </ButtonRow>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function HistoryList({ texts, entries }: { texts: Texts; entries: readonly HistoryEntry[] }) {
  const t = texts.t;
  return (
    <ol className="ba-pk-history">
      {entries.map((h, i) => (
        <li key={`${h.at}-${h.id}-${i}`}>
          <time dateTime={h.at}>{dateTime(h.at, texts.language)}</time> ·{" "}
          {t(historyKey(h), {
            name: h.name,
            from: h.from ?? "",
            to: h.to ?? "",
          })}{" "}
          · <span className="ba-pk__quiet">{h.by}</span>
        </li>
      ))}
    </ol>
  );
}

function HistoryPage({
  view,
  texts,
  head,
}: {
  view: PackagesView;
  texts: Texts;
  head: Head;
  hrefOf: (id: string) => string;
}) {
  const t = texts.t;
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [failed, setFailed] = useState<LoadFailure | null>(null);
  const { call } = view;
  useEffect(() => {
    call<HistoryEntry[]>("/history").then(
      (e) => {
        setEntries(e);
        setFailed(null);
      },
      (e: unknown) => {
        setFailed(loadFailure(e));
      },
    );
  }, [call, view.answer]);
  const shownFailure = view.failed ?? failed;
  return (
    <>
      {head(t("workbench.packages.page.history"), <p>{t("workbench.packages.history-lead")}</p>)}
      {shownFailure && (
        <LoadFailed
          texts={texts}
          failure={shownFailure}
          retry={() => {
            void view.reload();
          }}
        />
      )}
      {entries && entries.length === 0 && (
        <p className="ba-pk__quiet">{t("workbench.packages.history-none")}</p>
      )}
      {entries && entries.length > 0 && <HistoryList texts={texts} entries={entries} />}
    </>
  );
}

function UploadPage({ view, texts, head }: { view: PackagesView; texts: Texts; head: Head }) {
  const t = texts.t;
  const ids = useId();
  const [file, setFile] = useState<File | null>(null);
  return (
    <>
      {head(t("workbench.packages.page.upload"), <p>{t("workbench.packages.upload-lead")}</p>)}
      <form
        className="ba-pk-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (file) void view.planUpload(file);
        }}
      >
        <label htmlFor={`${ids}-file`}>{t("workbench.packages.upload-file")}</label>
        <input
          id={`${ids}-file`}
          type="file"
          accept=".zip,application/zip"
          onChange={(e) => {
            setFile(e.currentTarget.files?.[0] ?? null);
          }}
        />
        <p className="ba-pk__quiet">{t("workbench.packages.upload-hint")}</p>
        <div>
          <Button
            type="submit"
            kind="primary"
            disabled={!file}
            busy={view.busy === "upload"}
            busyText={t("workbench.packages.checking")}
          >
            {t("workbench.packages.upload-check")}
          </Button>
        </div>
      </form>
    </>
  );
}
