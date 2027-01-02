import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Button,
  DragHandle,
  Icon,
  movedBeside,
  Notice,
  SaveBar,
  Tag,
  useDraft,
  useSort,
  type Ask,
  type Draft,
  type SortSide,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  Switch,
} from "@basis-app/ui";
import { CUSTOMISE, OVERVIEW, type AreaList } from "../areas.js";
import type { Shown } from "./Navigation.js";
import {
  forEveryone,
  navigationOrder,
  storedOrder,
  viewFrom,
  visibleFor,
  type InstallationView,
  type NavigationOrder,
  type OwnView,
  type ViewAnswer,
} from "../customise.js";
import type { Texts } from "../texts/texts.js";
import { PageHead } from "./PageHead.js";
import { switchTexts } from "./switch-texts.js";
import { browserFetch } from "./fetch.js";

/**
 * "Customise Workbench" and the note at the foot of the navigation. From Ablago (motom001/dms),
 * paths web/src/werkbank/Ansicht.tsx and the foot of uebersicht/WerkbankNavigation.tsx.
 */
export interface ViewApi {
  load(): Promise<ViewAnswer>;
  save(change: {
    readonly installation?: InstallationView;
    readonly own?: OwnView;
  }): Promise<ViewAnswer>;
}

export function viewApi(api = "/api/workbench"): ViewApi {
  const call = async (body?: unknown): Promise<ViewAnswer> => {
    const response = await browserFetch(`${api}/view`, {
      method: body === undefined ? "GET" : "PUT",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Workbench view: ${String(response.status)}`);
    return (await response.json()) as ViewAnswer;
  };
  return { load: () => call(), save: (change) => call(change) };
}

export function useView(
  api: ViewApi,
  areas: AreaList,
  {
    ownView = true,
  }: {
    /** `false`: one navigation for everyone; nobody has an own level or areas only for them (#495). */
    readonly ownView?: boolean;
  } = {},
) {
  const [loaded, setAnswer] = useState<ViewAnswer | null>(null);
  const answer = useMemo(
    () => (loaded && !ownView ? { ...loaded, own: { on: [] } } : loaded),
    [loaded, ownView],
  );
  const [failed, setFailed] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const latest = useRef(api);
  latest.current = api;
  const reload = useCallback(async () => {
    try {
      setAnswer(await latest.current.load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  /** Does an area show in the navigation? Without an answer (yet, or failed) everything shows. */
  const shown = useCallback(
    (path: string): Shown => {
      if (!answer || visibleFor(areas, answer.installation, answer.own, path)) return true;
      // "Show hidden" brings them back for a while, muted and italic as in Ablago.
      return showHidden ? "muted" : false;
    },
    [answer, areas, showHidden],
  );
  // Packages add and remove areas at run time: the order follows.
  const version = useSyncExternalStore(areas.subscribe, areas.version, areas.version);
  const installation = answer?.installation;
  /** The order for everyone, for `<Workbench order>`; without an answer the app's own. */
  const order = useMemo(
    () => navigationOrder(areas, installation),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the version stands for the list's content
    [areas, installation, version],
  );
  const save = useCallback(async (change: Parameters<ViewApi["save"]>[0]) => {
    const next = await latest.current.save(change);
    setAnswer(next);
    return next;
  }, []);
  /** Still loading: the navigation shows only the overview, so it does not jump. */
  const loading = !answer && !failed;
  return {
    answer,
    failed,
    loading,
    ownView,
    shown,
    order,
    save,
    reload,
    showHidden,
    setShowHidden,
  };
}
export type ViewState = ReturnType<typeof useView>;

/**
 * At the foot of the navigation: a button "Show 27 hidden areas" (3 of them set up) that shows them
 * for the moment and hides them again, and the link to "Customise Workbench".
 */
export function HiddenNote({
  view,
  areas,
  texts,
  managed,
}: {
  readonly view: ViewState;
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly managed: readonly string[] | null | undefined;
}) {
  const answer = view.answer;
  const hidden = answer
    ? areas
        .all()
        .filter(
          (a) =>
            !a.searchOnly &&
            managed !== undefined &&
            areas.mayOpen(managed, a.path) &&
            !visibleFor(areas, answer.installation, answer.own, a.path),
        )
    : [];
  const setUp = hidden.filter((a) => answer?.setUp.includes(a.path)).length;
  return (
    <HiddenAreas
      count={hidden.length}
      setUp={setUp}
      open={view.showHidden}
      onToggle={() => {
        view.setShowHidden(!view.showHidden);
      }}
      texts={texts}
    >
      <a href={areas.href(CUSTOMISE)} data-anchor="workbench.customise">
        {texts.t("workbench.area.customise.name")}
      </a>
    </HiddenAreas>
  );
}

/**
 * The look of `HiddenNote` for an app that keeps its own view state (#538): a button that says what
 * it does ("Show 27 hidden areas", below it "3 of them set up"), and as `children` the app's link to
 * "Customise Workbench". Without hidden areas only the link stands there.
 */
export function HiddenAreas({
  count,
  setUp = 0,
  open,
  onToggle,
  texts,
  children,
}: {
  /** How many areas are hidden. */
  readonly count: number;
  /** How many of them are set up. */
  readonly setUp?: number;
  /** The hidden areas show at the moment. */
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly texts: Texts;
  readonly children?: ReactNode;
}) {
  return (
    <div className="ba-wb-hidden">
      {count > 0 && (
        <Button
          small
          icon={<Icon name={open ? "eye-off" : "eye"} />}
          aria-expanded={open}
          onClick={onToggle}
        >
          <span>
            {texts.t(open ? "workbench.customise.hide-hidden" : "workbench.customise.show-hidden", {
              count,
            })}
            {!open && setUp > 0 && (
              <>
                {" "}
                <span className="ba-wb-hidden__set-up">
                  {texts.t("workbench.customise.hidden-set-up", { count: setUp })}
                </span>
              </>
            )}
          </span>
        </Button>
      )}
      {children}
    </div>
  );
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

export interface CustomiseFormProps {
  readonly view: ViewState;
  readonly areas: AreaList;
  readonly texts: Texts;
  /** Rights of the person, `frame.managed`: `null` = full admin rights, `undefined` while loading. */
  readonly managed: readonly string[] | null | undefined;
  /** Areas with a notice, to say "with a notice, but hidden". */
  readonly notices?: Readonly<Record<string, { readonly count: number }>>;
  /** Full admins put groups and areas in order (#495). Pass `view.order` to `<Workbench>` too. */
  readonly sortable?: boolean;
  /** The level as one choice list instead of a line with a text for each. */
  readonly levelAs?: "cards" | "select";
  /** The level that fits this installation best; the choice says so. */
  readonly recommended?: string;
  /** Beside the title of the level, e.g. the app's own "?" with help. */
  readonly levelHelp?: ReactNode;
  /** The app's own save bar in place of the shared one; it also guards unsaved changes itself. */
  readonly saveBar?: (bar: CustomiseSaveBar) => ReactNode;
  /** The app's own question when Esc would discard changes; default the browser's. */
  readonly ask?: Ask;
  /** What failed saving says; default a general sentence. */
  readonly errorText?: (error: unknown) => string;
}

/** What an own save bar of "Customise Workbench" gets. */
export interface CustomiseSaveBar {
  readonly draft: Draft;
  readonly busy: boolean;
  /** Nobody has chosen a view yet: saving works without a change too. */
  readonly savable: boolean;
  readonly message?: { readonly tone: "good" | "bad"; readonly text: string };
}

/** The page "Customise Workbench". */
export function CustomisePage({
  narrow = false,
  help,
  ...form
}: Omit<CustomiseFormProps, "children"> & { readonly narrow?: boolean; readonly help?: string }) {
  const { areas, texts } = form;
  const { answer } = form.view;
  return (
    <CustomiseForm {...form}>
      <PageHead
        title={texts.t("workbench.area.customise.name")}
        texts={texts}
        narrow={narrow}
        {...(help ? { help } : {})}
      >
        <p>
          <strong>{texts.t("workbench.customise.nothing-off")}</strong>{" "}
          {texts.t("workbench.customise.lead")}{" "}
          <a href={areas.href(OVERVIEW)}>{texts.t("workbench.area.overview.name")}</a>.
        </p>
      </PageHead>
      {answer && !answer.configured && answer.mayChangeAll && (
        <Notice tone="info">{texts.t("workbench.customise.not-set")}</Notice>
      )}
    </CustomiseForm>
  );
}

/** Only the form of "Customise Workbench", for an app with a page head of its own; `children` stand on top. */
export function CustomiseForm({
  view,
  areas,
  texts,
  managed,
  notices = {},
  sortable = false,
  levelAs = "cards",
  recommended,
  levelHelp,
  saveBar,
  ask,
  errorText,
  children,
}: CustomiseFormProps & { readonly children?: ReactNode }) {
  const { answer, ownView } = view;
  const list = areas
    .all()
    .filter((a) => !a.searchOnly && managed !== undefined && areas.mayOpen(managed, a.path));
  const last = areas.levels[areas.levels.length - 1] as string;
  const [level, setLevel] = useState(last);
  const [all, setAll] = useState<ReadonlySet<string>>(new Set());
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const [myLevel, setMyLevel] = useState("");
  const [order, setOrder] = useState<NavigationOrder>(() => navigationOrder(areas));
  const [announced, setAnnounced] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();

  const reset = useCallback(() => {
    if (!answer) return;
    const inst = answer.installation;
    setLevel(inst.level);
    setAll(
      new Set(
        areas
          .all()
          .filter((a) => forEveryone(areas, inst, a.path))
          .map((a) => a.path),
      ),
    );
    setOrder(navigationOrder(areas, inst));
    setMine(new Set(answer.own.on));
    setMyLevel(answer.own.level ?? "");
  }, [answer, areas]);
  // A new answer (loaded or saved) resets the form while rendering, not in an effect afterwards:
  // otherwise a quick click between the two would be overwritten.
  const [formOf, setFormOf] = useState<ViewAnswer | null>(null);
  if (answer && answer !== formOf) {
    setFormOf(answer);
    reset();
  }

  const draftInstallation: InstallationView = {
    ...viewFrom(areas, level, all),
    ...storedOrder(areas, order),
  };
  const forMe = (path: string) =>
    forEveryone(
      areas,
      myLevel ? { ...draftInstallation, level: myLevel } : draftInstallation,
      path,
    );
  const ownOn = [...mine].filter((p) => !forMe(p));
  const isChanged = () => {
    if (!answer) return false;
    const a = answer.installation;
    return (
      (answer.mayChangeAll &&
        (draftInstallation.level !== a.level ||
          !sameList(draftInstallation.on, a.on) ||
          !sameList(draftInstallation.off, a.off) ||
          JSON.stringify(storedOrder(areas, order)) !==
            JSON.stringify(storedOrder(areas, navigationOrder(areas, a))))) ||
      (ownView && (!sameList(ownOn, answer.own.on) || myLevel !== (answer.own.level ?? "")))
    );
  };
  const changed = isChanged();
  const draft = useDraft(false, changed, {
    reset: () => {
      reset();
      setMessage(undefined);
    },
    leaveGuard: !saveBar,
    ...(ask ? { ask } : {}),
    texts: texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN,
  });

  const mayOrder = sortable && answer?.mayChangeAll === true;
  const say = (name: string, sorted: readonly string[], id: string) => {
    setAnnounced(texts.t("workbench.customise.now-at", { name, place: sorted.indexOf(id) + 1 }));
  };
  // Only what is on the page counts as a neighbour: a limited admin or a group without areas.
  const shownIn = (group: string) =>
    (order.areas[group] ?? []).filter((path) => list.some((a) => a.path === path));
  const shownGroups = order.groups.filter((group) => shownIn(group).length > 0);
  const putGroup = (group: string, beside: string | undefined, side: SortSide) => {
    if (beside === undefined) return;
    const groups = movedBeside(order.groups, group, beside, side);
    setOrder({ ...order, groups });
    say(
      areas.groupName(group, texts),
      groups.filter((g) => shownGroups.includes(g)),
      group,
    );
  };
  const putArea = (path: string, beside: string | undefined, side: SortSide) => {
    const group = areas.get(path)?.group;
    if (group === undefined || beside === undefined) return;
    const sorted = movedBeside(order.areas[group] ?? [], path, beside, side);
    setOrder({ ...order, areas: { ...order.areas, [group]: sorted } });
    say(
      areas.name(path, texts),
      sorted.filter((p) => shownIn(group).includes(p)),
      path,
    );
  };
  const sortGroups = useSort({ onDrop: putGroup });
  // An area stays in its group: it lands only beside areas of the same one.
  const sortAreas = useSort({
    may: (path, beside) => areas.get(path)?.group === areas.get(beside)?.group,
    onDrop: putArea,
  });
  const asDelivered = Object.keys(storedOrder(areas, order)).length === 0;

  if (view.failed) return <Notice tone="bad">{texts.t("workbench.customise.failed")}</Notice>;
  if (!answer) return <p className="ba-wb-quiet">{texts.t("workbench.overview.loading")}</p>;

  const chooseLevel = (next: string) => {
    setLevel(next);
    setAll(
      new Set(
        areas
          .all()
          .filter((a) => areas.inLevel(next, a.path))
          .map((a) => a.path),
      ),
    );
  };
  const toggle = (
    set: ReadonlySet<string>,
    put: (s: ReadonlySet<string>) => void,
    path: string,
    on: boolean,
  ) => {
    const next = new Set(set);
    if (on) next.add(path);
    else next.delete(path);
    put(next);
  };
  const levelName = (l: string) => texts.t(`workbench.level.${l}.name`);
  /** In the choice for everyone: the level that fits here says so. */
  const levelChoice = (l: string) =>
    l === recommended
      ? texts.t("workbench.customise.recommended", { level: levelName(l) })
      : levelName(l);
  const levelText = (l: string) =>
    texts.has(`workbench.level.${l}.text`) ? texts.t(`workbench.level.${l}.text`) : "";
  async function save() {
    setBusy(true);
    setMessage(undefined);
    try {
      await view.save({
        ...(answer?.mayChangeAll ? { installation: draftInstallation } : {}),
        ...(ownView ? { own: { on: ownOn, ...(myLevel ? { level: myLevel } : {}) } } : {}),
      });
      setMessage({ tone: "good", text: texts.t("workbench.customise.saved") });
    } catch (error) {
      setMessage({
        tone: "bad",
        text: errorText?.(error) ?? texts.t("workbench.customise.save-failed"),
      });
    } finally {
      setBusy(false);
    }
  }

  const bar: CustomiseSaveBar = {
    draft,
    busy,
    savable: !answer.configured && answer.mayChangeAll,
    ...(message ? { message } : {}),
  };
  return (
    <form
      className="ba-wb-customise"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={draft.onKeyDown}
    >
      {children}
      <fieldset className="ba-wb-fieldset" disabled={!answer.mayChangeAll}>
        <legend>
          {texts.t("workbench.customise.for-everyone")}
          {levelHelp && <> {levelHelp}</>}
        </legend>
        {!answer.mayChangeAll && (
          <p className="ba-wb-quiet">{texts.t("workbench.customise.full-admin-only")}</p>
        )}
        {levelAs === "select" && (
          <select
            className="ba-wb-customise__level"
            aria-label={texts.t("workbench.customise.for-everyone")}
            value={level}
            onChange={(event) => {
              chooseLevel(event.currentTarget.value);
            }}
          >
            {areas.levels.map((l) => (
              <option key={l} value={l}>
                {levelChoice(l)}
              </option>
            ))}
          </select>
        )}
        {(levelAs === "select" ? [] : areas.levels).map((l) => (
          <label key={l} className="ba-wb-choice">
            <input
              type="radio"
              name="level"
              value={l}
              checked={level === l}
              onChange={() => {
                chooseLevel(l);
              }}
            />
            <span>
              <strong>{levelChoice(l)}</strong>
              {levelText(l) && <span className="ba-wb-quiet"> – {levelText(l)}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {ownView && (
        <fieldset className="ba-wb-fieldset">
          <legend>{texts.t("workbench.customise.mine")}</legend>
          <p className="ba-wb-quiet">{texts.t("workbench.customise.mine-text")}</p>
          <label className="ba-wb-choice">
            <input
              type="radio"
              name="my-level"
              value=""
              checked={!myLevel}
              onChange={() => {
                setMyLevel("");
              }}
            />
            <span>{texts.t("workbench.customise.like-everyone", { level: levelName(level) })}</span>
          </label>
          {areas.levels.map((l) => (
            <label key={l} className="ba-wb-choice">
              <input
                type="radio"
                name="my-level"
                value={l}
                checked={myLevel === l}
                onChange={() => {
                  setMyLevel(l);
                }}
              />
              <span>{levelName(l)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <h2 className="ba-wb-notices__title">{texts.t("workbench.customise.areas")}</h2>
      {mayOrder && (
        <div className="ba-wb-customise__order">
          <p className="ba-wb-quiet">{texts.t("workbench.customise.order-text")}</p>
          <Button
            small
            disabled={asDelivered}
            onClick={() => {
              setOrder(navigationOrder(areas));
              setAnnounced(texts.t("workbench.customise.order-reset-done"));
            }}
          >
            {texts.t("workbench.customise.order-reset")}
          </Button>
          <p className="ba-sr" role="status">
            {announced}
          </p>
        </div>
      )}
      {shownGroups.map((group, groupAt) => {
        const paths = shownIn(group);
        const inGroup = paths.flatMap((path) => list.find((a) => a.path === path) ?? []);
        const groupName = areas.groupName(group, texts);
        return (
          <div
            key={group}
            className="ba-wb-customise__group"
            {...(mayOrder ? sortGroups.item(group) : {})}
          >
            <h3 className="ba-sidenav__title">
              {mayOrder && (
                <DragHandle
                  label={texts.t("workbench.customise.move", { name: groupName })}
                  title={texts.t("workbench.customise.move-how")}
                  start={(event) => {
                    sortGroups.start(event, group);
                  }}
                  onUp={() => {
                    putGroup(group, shownGroups[groupAt - 1], "before");
                  }}
                  onDown={() => {
                    putGroup(group, shownGroups[groupAt + 1], "after");
                  }}
                />
              )}
              {groupName}
            </h3>
            <ul className="ba-wb-customise__list">
              {inGroup.map((a, at) => {
                const name = areas.name(a.path, texts);
                const visibleToMe = forMe(a.path);
                const used =
                  !visibleToMe &&
                  !mine.has(a.path) &&
                  ((notices[a.path]?.count ?? 0) > 0 || answer.setUp.includes(a.path));
                return (
                  <li
                    key={a.path}
                    className="ba-wb-customise__row"
                    {...(mayOrder ? sortAreas.item(a.path) : {})}
                  >
                    {mayOrder && (
                      <DragHandle
                        label={texts.t("workbench.customise.move", { name })}
                        title={texts.t("workbench.customise.move-how")}
                        start={(event) => {
                          sortAreas.start(event, a.path);
                        }}
                        onUp={() => {
                          putArea(a.path, paths[at - 1], "before");
                        }}
                        onDown={() => {
                          putArea(a.path, paths[at + 1], "after");
                        }}
                      />
                    )}
                    <span className="ba-wb-customise__name">
                      <strong>{name}</strong>{" "}
                      <span className="ba-wb-quiet">{areas.when(a.path, texts)}</span>{" "}
                      {used && (
                        <Tag tone="warn" small>
                          {texts.t("workbench.customise.but-hidden", {
                            what:
                              (notices[a.path]?.count ?? 0) > 0
                                ? texts.t("workbench.customise.with-notice")
                                : texts.t("workbench.customise.set-up"),
                          })}
                        </Tag>
                      )}
                    </span>
                    <span className="ba-wb-customise__switches">
                      {ownView ? (
                        <label>
                          <input
                            type="checkbox"
                            checked={all.has(a.path)}
                            disabled={!answer.mayChangeAll}
                            aria-label={texts.t("workbench.customise.show-for-everyone", { name })}
                            onChange={(event) => {
                              toggle(all, setAll, a.path, event.currentTarget.checked);
                            }}
                          />{" "}
                          {texts.t("workbench.customise.everyone")}
                        </label>
                      ) : (
                        // One navigation for everyone: a switch per area instead of a box to tick.
                        <Switch
                          label={texts.t("workbench.customise.show-for-everyone", { name })}
                          hideLabel
                          checked={all.has(a.path)}
                          disabled={!answer.mayChangeAll}
                          onChange={(on) => toggle(all, setAll, a.path, on)}
                          texts={switchTexts(texts.language)}
                        />
                      )}
                      {ownView && (
                        <label>
                          <input
                            type="checkbox"
                            checked={visibleToMe || mine.has(a.path)}
                            disabled={visibleToMe}
                            aria-label={texts.t("workbench.customise.show-for-me", { name })}
                            onChange={(event) => {
                              toggle(mine, setMine, a.path, event.currentTarget.checked);
                            }}
                          />{" "}
                          {texts.t("workbench.customise.me")}
                        </label>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {saveBar ? (
        saveBar(bar)
      ) : (
        <SaveBar
          {...bar}
          item={texts.t("workbench.customise.item")}
          texts={texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
        />
      )}
    </form>
  );
}
