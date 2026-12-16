import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Button, Disclosure, Tag, isOutage, type Reachability } from "@basis-app/ui";
import {
  arrange,
  acceptable,
  noticesPerArea,
  type Accepted,
  type LiftCause,
  type OverviewNotice,
  type ShownSuggestion,
  type Text,
} from "../overview.js";
import type { OverviewAnswer } from "../server/overview.js";
import type { Texts } from "../texts/texts.js";
import { PageHead } from "./PageHead.js";
import { COUNTS_CHANGED } from "./changed.js";
import { browserFetch } from "./fetch.js";

/**
 * The Workbench overview. From Ablago (motom001/dms), paths web/src/werkbank/uebersicht/
 * (`Uebersicht.tsx`, `zustand.ts`, `Akzeptieren.tsx`): on top the cards, below the notices by level
 * (red → yellow → note), each with the way there and "Acknowledge", at the very bottom "Knowingly
 * accepted". "Reload" checks every card again and says when it last did. The overview also reloads
 * itself when the person comes back to the tab.
 */
export interface OverviewApi {
  load(): Promise<OverviewAnswer>;
  accept(key: string, level: string, reason?: string): Promise<Accepted>;
  lift(keys: readonly string[], cause: LiftCause): Promise<Accepted>;
  done(key: string): Promise<void>;
}

/** Why the overview could not be loaded (#153): the person reads the cause, not "it failed". */
export type OverviewProblem = "unreachable" | "maintenance" | "signed-out" | "forbidden" | "server";

export class OverviewLoadError extends Error {
  constructor(readonly problem: OverviewProblem) {
    super(`Workbench overview: ${problem}`);
    this.name = "OverviewLoadError";
  }
}

const problemOf = (error: unknown): OverviewProblem =>
  error instanceof OverviewLoadError ? error.problem : "unreachable";

/**
 * The overview's routes on the server (`@basis-app/workbench/server`). Pass the page's
 * `watchedFetch` so that an outage shows the connection bar of `@basis-app/ui`.
 */
export function overviewApi(
  api = "/api/workbench",
  fetcher: typeof fetch = browserFetch,
): OverviewApi {
  const call = async <T,>(path: string, body?: unknown): Promise<T> => {
    let response: Response;
    try {
      response = await fetcher(`${api}/overview${path}`, {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new OverviewLoadError("unreachable");
    }
    if (!response.ok) {
      const data: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      if (isOutage(response.status, data)) throw new OverviewLoadError("unreachable");
      if (response.status === 503 && data && typeof data === "object" && "maintenance" in data)
        throw new OverviewLoadError("maintenance");
      if (response.status === 401) throw new OverviewLoadError("signed-out");
      if (response.status === 403) throw new OverviewLoadError("forbidden");
      throw new OverviewLoadError("server");
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  };
  return {
    load: () => call<OverviewAnswer>(""),
    accept: (key, level, reason) =>
      call<Accepted>("/accept", { key, level, ...(reason ? { reason } : {}) }),
    lift: (keys, cause) => call<Accepted>("/lift", { keys, cause }),
    done: (key) => call<undefined>("/done", { key }),
  };
}

export function useOverview(
  api: OverviewApi,
  open = true,
  options: {
    /** The page's reachability: no reload while the server is away, one as soon as it is back. */
    readonly reachability?: Reachability;
  } = {},
) {
  const [answer, setAnswer] = useState<OverviewAnswer | null>(null);
  const [accepted, setAccepted] = useState<Accepted>({});
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<OverviewProblem | null>(null);
  const failed = problem !== null;
  const reachability = options.reachability;
  const [recent, setRecent] = useState<string | null>(null);
  const latest = useRef(api);
  latest.current = api;
  const reload = useCallback(async () => {
    setChecking(true);
    try {
      const next = await latest.current.load();
      setAnswer(next);
      setAccepted(next.accepted);
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  // Back after an outage: check again by itself.
  useEffect(() => reachability?.whenBack(() => void reload()), [reachability, reload]);
  // A new error or another change the counts know of (#172).
  useEffect(() => {
    if (!open || typeof addEventListener !== "function") return;
    const changed = () => void reload();
    addEventListener(COUNTS_CHANGED, changed);
    return () => {
      removeEventListener(COUNTS_CHANGED, changed);
    };
  }, [open, reload]);
  useReloadOnReturn(open, reload, reachability);
  const arranged = useMemo(
    () => (answer ? arrange(answer.notices, accepted) : null),
    [answer, accepted],
  );
  // Fixed or worse: the acceptance no longer holds; tell the server once per answer.
  const told = useRef<OverviewAnswer | null>(null);
  useEffect(() => {
    if (!answer || !arranged?.lift.length || told.current === answer) return;
    told.current = answer;
    for (const cause of ["fixed", "worse"] as const) {
      const keys = arranged.lift.filter((x) => x.cause === cause).map((x) => x.key);
      if (keys.length)
        latest.current
          .lift(keys, cause)
          .then(setAccepted)
          .catch(() => {});
    }
  }, [answer, arranged]);
  const accept = useCallback(async (notice: OverviewNotice, reason: string) => {
    setAccepted(await latest.current.accept(notice.key, notice.level, reason.trim() || undefined));
    setRecent(notice.key);
  }, []);
  const showAgain = useCallback(async (key: string) => {
    setAccepted(await latest.current.lift([key], "shown"));
    setRecent(null);
  }, []);
  const done = useCallback(
    async (key: string) => {
      await latest.current.done(key);
      await reload();
    },
    [reload],
  );
  /** Yellow and red open notices per area, for the navigation; the overview carries the sum. */
  const notices = useMemo(() => {
    const per = noticesPerArea(arranged?.open ?? []);
    const total = Object.values(per).reduce((sum, x) => sum + x.count, 0);
    return total ? { ...per, overview: { count: total } } : per;
  }, [arranged]);
  return {
    answer,
    arranged,
    checking,
    failed,
    problem,
    recent,
    reload,
    accept,
    showAgain,
    done,
    notices,
  };
}
export type OverviewState = ReturnType<typeof useOverview>;

/** Reload when the overview opens again, or the tab or window comes back to the front (at most once a second). */
function useReloadOnReturn(
  open: boolean,
  reload: () => Promise<void>,
  reachability: Reachability | undefined,
) {
  const before = useRef(open);
  const last = useRef(0);
  useEffect(() => {
    if (open && !before.current) void reload();
    before.current = open;
    if (!open || typeof document === "undefined") return;
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < 1000) return;
      // The server is away: the connection bar says so, and the overview reloads once it is back.
      if (reachability?.state.stage === "down") return;
      last.current = Date.now();
      void reload();
    };
    addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [open, reload, reachability]);
}

const say = (texts: Texts, text: Text) => texts.t(text.key, text.values);

const TONE = { bad: "bad", warn: "warn", info: "info" } as const;

export function Overview({
  state,
  texts,
  narrow = false,
  help,
}: {
  readonly state: OverviewState;
  readonly texts: Texts;
  readonly narrow?: boolean;
  readonly help?: string;
}) {
  const { answer, arranged, checking, failed } = state;
  const time = answer
    ? new Date(answer.checkedAt).toLocaleTimeString(texts.language, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  return (
    <div className="ba-wb-overview">
      <PageHead
        title={texts.t("workbench.area.overview.name")}
        texts={texts}
        narrow={narrow}
        {...(help ? { help } : {})}
      >
        <p>{texts.t("workbench.overview.lead")}</p>
      </PageHead>
      <p className="ba-wb-overview__reload">
        <Button
          small
          busy={checking}
          busyText={texts.t("workbench.overview.checking")}
          title={texts.t("workbench.overview.reload-hint")}
          onClick={() => void state.reload()}
        >
          {texts.t("workbench.overview.reload")}
        </Button>
        <span className="ba-wb-overview__checked" role="status">
          {checking
            ? texts.t("workbench.overview.checking")
            : time
              ? texts.t("workbench.overview.checked-at", { time })
              : ""}
        </span>
      </p>
      {state.problem &&
        (answer && time ? (
          // Shown before: keep it, and say calmly why it is not fresh (#153).
          <p className="ba-notice ba-notice--warn" role="status">
            {texts.t(`workbench.overview.problem.${state.problem}`)}{" "}
            {texts.t("workbench.overview.stale", { time })}
          </p>
        ) : (
          <p className="ba-notice ba-notice--bad" role="alert">
            {texts.t(`workbench.overview.problem.${state.problem}`)}
          </p>
        ))}
      {!answer || !arranged ? (
        !failed && <p className="ba-wb-quiet">{texts.t("workbench.overview.loading")}</p>
      ) : (
        <>
          {answer.cards.length > 0 && (
            <ul className="ba-wb-cards">
              {answer.cards.map((card) => {
                const inner = (
                  <>
                    <span className="ba-wb-card__title">{say(texts, card.title)}</span>
                    <span className="ba-wb-card__value" data-tone={card.tone}>
                      {card.valueText
                        ? say(texts, card.valueText)
                        : typeof card.value === "number"
                          ? card.value.toLocaleString(texts.language)
                          : card.value}
                    </span>
                    {card.sub && <span className="ba-wb-card__sub">{say(texts, card.sub)}</span>}
                  </>
                );
                return (
                  <li key={card.id} className="ba-wb-card">
                    {card.href ? <a href={card.href}>{inner}</a> : <div>{inner}</div>}
                  </li>
                );
              })}
            </ul>
          )}
          <section className="ba-wb-notices" aria-labelledby="ba-wb-notices-title">
            <h2 id="ba-wb-notices-title" className="ba-wb-notices__title">
              {texts.t("workbench.overview.notices")}
            </h2>
            {state.recent && (
              <p className="ba-notice ba-notice--good" role="status">
                {texts.t("workbench.overview.acknowledged")}{" "}
                <Button
                  kind="link"
                  small
                  onClick={() => void state.showAgain(state.recent as string)}
                >
                  {texts.t("workbench.overview.undo")}
                </Button>
              </p>
            )}
            {arranged.open.length > 0 ? (
              <ul className="ba-wb-notices__list">
                {arranged.open.map((notice) => (
                  <NoticeRow key={notice.key} notice={notice} state={state} texts={texts} />
                ))}
              </ul>
            ) : (
              <p className="ba-notice ba-notice--good">{texts.t("workbench.overview.all-done")}</p>
            )}
          </section>
          {answer.suggestions && answer.suggestions.length > 0 && (
            <Suggestions list={answer.suggestions} state={state} texts={texts} />
          )}
          {arranged.accepted.length > 0 && <AcceptedList state={state} texts={texts} />}
        </>
      )}
    </div>
  );
}

function NoticeRow({
  notice,
  state,
  texts,
}: {
  readonly notice: OverviewNotice;
  readonly state: OverviewState;
  readonly texts: Texts;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await state.accept(notice, reason);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={`ba-wb-notice ba-wb-notice--${notice.level}`} data-level={notice.level}>
      <p className="ba-wb-notice__text">
        <Tag tone={TONE[notice.level]} small>
          {texts.t(`workbench.overview.level.${notice.level}`)}
        </Tag>{" "}
        {say(texts, notice.text)}
      </p>
      {asking ? (
        <form className="ba-wb-notice__ask" onSubmit={(event) => void submit(event)}>
          <label htmlFor={id}>{texts.t("workbench.overview.reason")}</label>
          <input
            id={id}
            value={reason}
            maxLength={300}
            placeholder={texts.t("workbench.overview.reason-placeholder")}
            onChange={(event) => {
              setReason(event.currentTarget.value);
            }}
          />
          <span className="ba-button-row">
            <Button type="submit" kind="primary" small busy={busy}>
              {texts.t("workbench.overview.acknowledge")}
            </Button>
            <Button
              small
              onClick={() => {
                setAsking(false);
              }}
            >
              {texts.t("workbench.overview.cancel")}
            </Button>
          </span>
        </form>
      ) : (
        <span className="ba-button-row">
          {notice.action && (
            <a className="ba-button ba-button--primary ba-button--small" href={notice.action.href}>
              <span className="ba-button__label">{say(texts, notice.action.label)}</span>
            </a>
          )}
          {notice.done ? (
            <Button small onClick={() => void state.done(notice.key)}>
              {say(texts, notice.done)}
            </Button>
          ) : (
            acceptable(notice.level) && (
              <Button
                small
                onClick={() => {
                  setAsking(true);
                }}
              >
                {texts.t("workbench.overview.acknowledge")}
              </Button>
            )
          )}
        </span>
      )}
    </li>
  );
}

/** Packages that may fit (#311): a few, calm, below the notices; "Not now" puts one away for good. */
function Suggestions({
  list,
  state,
  texts,
}: {
  readonly list: readonly ShownSuggestion[];
  readonly state: OverviewState;
  readonly texts: Texts;
}) {
  const german = texts.language.startsWith("de");
  return (
    <section className="ba-wb-suggestions" aria-labelledby="ba-wb-suggestions-title">
      <h2 id="ba-wb-suggestions-title" className="ba-wb-notices__title">
        {texts.t("workbench.overview.suggestions")}
      </h2>
      <p className="ba-wb-quiet">{texts.t("workbench.overview.suggestions-lead")}</p>
      <ul className="ba-wb-notices__list">
        {list.map((x) => {
          const shown = german && x.de ? x.de : x;
          return (
            <li key={x.key} className="ba-wb-notice ba-wb-notice--suggestion">
              <p className="ba-wb-notice__text">
                <strong>{shown.name}</strong>
                {shown.description ? ` · ${shown.description}` : ""}
              </p>
              <p className="ba-wb-quiet">{say(texts, x.because)}</p>
              <span className="ba-button-row">
                <a className="ba-button ba-button--small" href={x.href}>
                  <span className="ba-button__label">
                    {texts.t("workbench.overview.suggestion.look")}
                  </span>
                </a>
                <Button kind="link" small onClick={() => void state.done(x.key)}>
                  {texts.t("workbench.overview.suggestion.not-now")}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AcceptedList({ state, texts }: { readonly state: OverviewState; readonly texts: Texts }) {
  const [open, setOpen] = useState(false);
  const list = state.arranged?.accepted ?? [];
  const id = useId();
  return (
    <section className="ba-wb-accepted">
      <Disclosure
        open={open}
        onToggle={() => {
          setOpen(!open);
        }}
        controls={id}
        hint={texts.t("workbench.overview.accepted-hint")}
      >
        {texts.t("workbench.overview.accepted", { count: list.length })}
      </Disclosure>
      <ul id={id} hidden={!open} className="ba-wb-notices__list">
        {list.map((notice) => (
          <li key={notice.key} className="ba-wb-notice ba-wb-notice--accepted">
            <p className="ba-wb-notice__text">{say(texts, notice.text)}</p>
            <p className="ba-wb-quiet">
              {texts.t("workbench.overview.accepted-by", {
                by: notice.acceptance.by,
                at: new Date(notice.acceptance.at).toLocaleString(texts.language, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })}
              {notice.acceptance.reason ? ` · ${notice.acceptance.reason}` : ""}
            </p>
            <Button small onClick={() => void state.showAgain(notice.key)}>
              {texts.t("workbench.overview.show-again")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
