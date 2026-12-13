import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Notice,
  SaveBar,
  Tag,
  useDraft,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
} from "@basis-app/ui";
import { CUSTOMISE, OVERVIEW, type AreaList } from "../areas.js";
import type { Shown } from "./Navigation.js";
import {
  forEveryone,
  viewFrom,
  visibleFor,
  type InstallationView,
  type OwnView,
  type ViewAnswer,
} from "../customise.js";
import type { Texts } from "../texts/texts.js";
import { PageHead } from "./PageHead.js";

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
    const response = await fetch(`${api}/view`, {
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

export function useView(api: ViewApi, areas: AreaList) {
  const [answer, setAnswer] = useState<ViewAnswer | null>(null);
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
  const save = useCallback(async (change: Parameters<ViewApi["save"]>[0]) => {
    const next = await latest.current.save(change);
    setAnswer(next);
    return next;
  }, []);
  /** Still loading: the navigation shows only the overview, so it does not jump. */
  const loading = !answer && !failed;
  return { answer, failed, loading, shown, save, reload, showHidden, setShowHidden };
}
export type ViewState = ReturnType<typeof useView>;

/**
 * At the foot of the navigation: "27 areas hidden, 3 of them set up · Customise Workbench". The
 * first part shows the hidden areas (and hides them again).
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
    <p className="ba-wb-hidden">
      {hidden.length > 0 && (
        <>
          <Button
            kind="link"
            small
            aria-expanded={view.showHidden}
            onClick={() => {
              view.setShowHidden(!view.showHidden);
            }}
          >
            {view.showHidden
              ? texts.t("workbench.customise.hide-hidden")
              : texts.t("workbench.customise.hidden", {
                  count: hidden.length,
                  setUp: setUp
                    ? texts.t("workbench.customise.hidden-set-up", { count: setUp })
                    : "",
                })}
          </Button>
          {" · "}
        </>
      )}
      <a href={areas.href(CUSTOMISE)}>{texts.t("workbench.area.customise.name")}</a>
    </p>
  );
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** The page "Customise Workbench". */
export function CustomisePage({
  view,
  areas,
  texts,
  managed,
  notices = {},
  narrow = false,
  help,
}: {
  readonly view: ViewState;
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly managed: readonly string[] | null;
  /** Areas with a notice, to say "with a notice, but hidden". */
  readonly notices?: Readonly<Record<string, { readonly count: number }>>;
  readonly narrow?: boolean;
  readonly help?: string;
}) {
  const answer = view.answer;
  const list = areas.all().filter((a) => !a.searchOnly && areas.mayOpen(managed, a.path));
  const last = areas.levels[areas.levels.length - 1] as string;
  const [level, setLevel] = useState(last);
  const [all, setAll] = useState<ReadonlySet<string>>(new Set());
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const [myLevel, setMyLevel] = useState("");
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

  const draftInstallation = viewFrom(areas, level, all);
  const forMe = (path: string) =>
    forEveryone(
      areas,
      myLevel ? { ...draftInstallation, level: myLevel } : draftInstallation,
      path,
    );
  const ownOn = [...mine].filter((p) => !forMe(p));
  const changed = useMemo(() => {
    if (!answer) return false;
    const a = answer.installation;
    return (
      (answer.mayChangeAll &&
        (draftInstallation.level !== a.level ||
          !sameList(draftInstallation.on, a.on) ||
          !sameList(draftInstallation.off, a.off))) ||
      !sameList(ownOn, answer.own.on) ||
      myLevel !== (answer.own.level ?? "")
    );
  }, [answer, draftInstallation, ownOn, myLevel]);
  const draft = useDraft(false, changed, {
    reset: () => {
      reset();
      setMessage(undefined);
    },
    texts: texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN,
  });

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
  const levelText = (l: string) =>
    texts.has(`workbench.level.${l}.text`) ? texts.t(`workbench.level.${l}.text`) : "";
  async function save() {
    setBusy(true);
    setMessage(undefined);
    try {
      await view.save({
        ...(answer?.mayChangeAll ? { installation: draftInstallation } : {}),
        own: { on: ownOn, ...(myLevel ? { level: myLevel } : {}) },
      });
      setMessage({ tone: "good", text: texts.t("workbench.customise.saved") });
    } catch {
      setMessage({ tone: "bad", text: texts.t("workbench.customise.save-failed") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="ba-wb-customise"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={draft.onKeyDown}
    >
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
      {!answer.configured && answer.mayChangeAll && (
        <Notice tone="info">{texts.t("workbench.customise.not-set")}</Notice>
      )}
      <fieldset className="ba-wb-fieldset" disabled={!answer.mayChangeAll}>
        <legend>{texts.t("workbench.customise.for-everyone")}</legend>
        {!answer.mayChangeAll && (
          <p className="ba-wb-quiet">{texts.t("workbench.customise.full-admin-only")}</p>
        )}
        {areas.levels.map((l) => (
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
              <strong>{levelName(l)}</strong>
              {levelText(l) && <span className="ba-wb-quiet"> – {levelText(l)}</span>}
            </span>
          </label>
        ))}
      </fieldset>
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
      <h2 className="ba-wb-notices__title">{texts.t("workbench.customise.areas")}</h2>
      {areas.groups.map((group) => {
        const inGroup = list.filter((a) => a.group === group);
        if (inGroup.length === 0) return null;
        return (
          <div key={group} className="ba-wb-customise__group">
            <h3 className="ba-sidenav__title">{areas.groupName(group, texts)}</h3>
            <ul className="ba-wb-customise__list">
              {inGroup.map((a) => {
                const name = areas.name(a.path, texts);
                const visibleToMe = forMe(a.path);
                const used =
                  !visibleToMe &&
                  !mine.has(a.path) &&
                  ((notices[a.path]?.count ?? 0) > 0 || answer.setUp.includes(a.path));
                return (
                  <li key={a.path} className="ba-wb-customise__row">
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
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <SaveBar
        draft={draft}
        item={texts.t("workbench.customise.item")}
        texts={texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
        busy={busy}
        savable={!answer.configured && answer.mayChangeAll}
        {...(message ? { message } : {})}
      />
    </form>
  );
}
