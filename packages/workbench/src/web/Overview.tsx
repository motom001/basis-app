import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Button,
  Disclosure,
  InfoTile,
  ReloadButton,
  Tag,
  isOutage,
  type Reachability,
} from "@basis-app/ui";
import {
  REASON_MAX,
  arrange,
  acceptable,
  noticesPerArea,
  type Acceptance,
  type Accepted,
  type LiftCause,
  type Level,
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
export interface OverviewApi<Answer extends OverviewAnswer = OverviewAnswer> {
  load(): Promise<Answer>;
  accept(key: string, level: string, reason?: string): Promise<Accepted>;
  lift(keys: readonly string[], cause: LiftCause): Promise<Accepted>;
  done(key: string): Promise<void>;
  /** Fetches one card again and answers with the whole overview; without it no card has a button. */
  reloadCard?(area: string, id: string): Promise<Answer>;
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
    reloadCard: (area, id) => call<OverviewAnswer>("/reload", { area, id }),
  };
}

export function useOverview<Answer extends OverviewAnswer = OverviewAnswer>(
  api: OverviewApi<Answer>,
  open = true,
  options: {
    /** The page's reachability: no reload while the server is away, one as soon as it is back. */
    readonly reachability?: Reachability;
  } = {},
) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [accepted, setAccepted] = useState<Accepted>({});
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<OverviewProblem | null>(null);
  const [error, setError] = useState<unknown>(null);
  const failed = problem !== null;
  const reachability = options.reachability;
  const [recent, setRecent] = useState<string | null>(null);
  const [recentLevel, setRecentLevel] = useState<Level | null>(null);
  const latest = useRef(api);
  latest.current = api;
  const take = useCallback((next: Answer) => {
    setAnswer(next);
    setAccepted(next.accepted);
    setProblem(null);
    setError(null);
  }, []);
  const reload = useCallback(async () => {
    setChecking(true);
    try {
      take(await latest.current.load());
    } catch (cause) {
      setProblem(problemOf(cause));
      setError(cause);
    } finally {
      setChecking(false);
    }
  }, [take]);
  const canReloadCard = api.reloadCard !== undefined;
  const reloadCard = useMemo(
    () =>
      canReloadCard
        ? async (area: string, id: string) => {
            const next = await latest.current.reloadCard?.(area, id);
            if (next) take(next);
          }
        : undefined,
    [canReloadCard, take],
  );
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
  const told = useRef<Answer | null>(null);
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
  const accept = useCallback(
    async (notice: Pick<OverviewNotice, "key" | "level">, reason: string) => {
      setAccepted(
        await latest.current.accept(notice.key, notice.level, reason.trim() || undefined),
      );
      setRecent(notice.key);
      setRecentLevel(notice.level);
    },
    [],
  );
  const showAgain = useCallback(async (key: string) => {
    setAccepted(await latest.current.lift([key], "shown"));
    setRecent(null);
  }, []);
  /** Takes "Acknowledged … Undo" away. */
  const forget = useCallback(() => {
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
    /** What the API threw last, e.g. to show the app's own message. */
    error,
    recent,
    recentLevel,
    forget,
    reload,
    /** One card alone; missing when the API cannot. */
    reloadCard,
    accept,
    showAgain,
    done,
    notices,
  };
}
export type OverviewState = ReturnType<typeof useOverview>;

/** How an app shows a notice in its own way (#505). */
export interface NoticeView {
  /** In place of the text of the notice, e.g. with a word in bold. */
  readonly text?: ReactNode;
  /** The main button acts right here instead of leading somewhere; the overview reloads afterwards. */
  readonly act?: { readonly label: string; readonly run: () => Promise<unknown> };
}

export interface NoticeOptions {
  readonly show?: (notice: OverviewNotice) => NoticeView;
  /**
   * `"reason"` (default): "Acknowledge" asks for a reason first. `"direct"`: it works at once; for a
   * few seconds one can undo it or add a reason, and a reason can follow later too.
   */
  readonly acknowledge?: "reason" | "direct";
  /** What a failed click says; default a general sentence. */
  readonly errorText?: (error: unknown) => string;
}

interface PartProps extends NoticeOptions {
  readonly state: OverviewState;
  readonly texts: Texts;
}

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
  ...notices
}: {
  readonly state: OverviewState;
  readonly texts: Texts;
  readonly narrow?: boolean;
  readonly help?: string;
} & NoticeOptions) {
  const { answer, arranged, checking, failed } = state;
  const reloadTexts = {
    reload: texts.t("workbench.overview.reload"),
    busy: texts.t("workbench.overview.checking"),
    error: texts.t("workbench.overview.action-failed"),
  };
  /** The person reads the cause in their language, as above the cards. */
  const reloadTile = (work: Promise<void>) =>
    work.catch((error: unknown) => {
      const problem = problemOf(error);
      throw new Error(
        problem === "server" ? reloadTexts.error : texts.t(`workbench.overview.problem.${problem}`),
        { cause: error },
      );
    });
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
        <ReloadButton
          short={false}
          busy={checking}
          hint={texts.t("workbench.overview.reload-hint")}
          onReload={state.reload}
          texts={reloadTexts}
        />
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
                const again = card.reload && state.reloadCard;
                return (
                  <li key={`${card.area}:${card.id}`} className="ba-wb-card">
                    <InfoTile
                      title={say(texts, card.title)}
                      value={card.valueText ? say(texts, card.valueText) : card.value}
                      tone={card.tone}
                      sub={card.sub && say(texts, card.sub)}
                      asOf={card.asOf}
                      locale={texts.language}
                      href={card.href}
                      onReload={again && (() => reloadTile(again(card.area, card.id)))}
                      texts={{
                        ...reloadTexts,
                        reloadTile: texts.t("workbench.overview.reload-card"),
                        asOf: texts.t("workbench.overview.as-of"),
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <OverviewNotices state={state} texts={texts} {...notices} />
          {answer.suggestions && answer.suggestions.length > 0 && (
            <Suggestions list={answer.suggestions} state={state} texts={texts} />
          )}
          <AcceptedNotices state={state} texts={texts} {...notices} />
        </>
      )}
    </div>
  );
}

/** Runs something at a click: busy meanwhile, and what went wrong afterwards. */
function useRun(texts: Texts, errorText: NoticeOptions["errorText"]) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure("");
    return work()
      .catch((error: unknown) => {
        setFailure(errorText?.(error) ?? texts.t("workbench.overview.action-failed"));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return {
    busy,
    run,
    failure: failure && (
      <p className="ba-wb-notice__failure" role="alert">
        {failure}
      </p>
    ),
  };
}

/** How long "Undo" stands after "Acknowledge" at once. */
const UNDO_MS = 8000;

/** The open notices by level, each once, with "Acknowledged … Undo" above them. */
export function OverviewNotices(props: PartProps) {
  const { state, texts, acknowledge } = props;
  const open = state.arranged?.open ?? [];
  return (
    <section className="ba-wb-notices" aria-labelledby="ba-wb-notices-title">
      <h2 id="ba-wb-notices-title" className="ba-wb-notices__title">
        {texts.t("workbench.overview.notices")}
      </h2>
      {state.recent && acknowledge === "direct" ? (
        <JustAcknowledged key={state.recent} {...props} />
      ) : (
        state.recent && (
          <p className="ba-notice ba-notice--good" role="status">
            {texts.t("workbench.overview.acknowledged")}{" "}
            <Button kind="link" small onClick={() => void state.showAgain(state.recent as string)}>
              {texts.t("workbench.overview.undo")}
            </Button>
          </p>
        )
      )}
      {open.length > 0 ? (
        <ul className="ba-wb-notices__list">
          {open.map((notice) => (
            <NoticeRow key={notice.key} notice={notice} {...props} />
          ))}
        </ul>
      ) : (
        <p className="ba-notice ba-notice--good">{texts.t("workbench.overview.all-done")}</p>
      )}
    </section>
  );
}

function JustAcknowledged({ state, texts, errorText }: PartProps) {
  const [asking, setAsking] = useState(false);
  const { busy, run, failure } = useRun(texts, errorText);
  const { forget, recent, recentLevel } = state;
  useEffect(() => {
    if (asking || busy) return;
    const timer = setTimeout(forget, UNDO_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [asking, busy, forget]);
  if (!recent || !recentLevel) return null;
  return (
    <div className="ba-wb-notice ba-wb-notice--recent" role="status">
      <p className="ba-wb-notice__text">
        {texts.t(
          recentLevel === "info" ? "workbench.overview.hidden" : "workbench.overview.acknowledged",
        )}
      </p>
      {asking ? (
        <ReasonForm
          notice={{ key: recent, level: recentLevel }}
          state={state}
          texts={texts}
          errorText={errorText}
          save={texts.t("workbench.overview.save-reason")}
          close={forget}
        />
      ) : (
        <span className="ba-button-row">
          <Button small busy={busy} onClick={() => void run(() => state.showAgain(recent))}>
            {texts.t("workbench.overview.undo")}
          </Button>
          <Button
            small
            onClick={() => {
              setAsking(true);
            }}
          >
            {texts.t("workbench.overview.add-reason")}
          </Button>
        </span>
      )}
      {failure}
    </div>
  );
}

function ReasonForm({
  notice,
  state,
  texts,
  errorText,
  save,
  close,
}: {
  readonly notice: Pick<OverviewNotice, "key" | "level">;
  readonly state: OverviewState;
  readonly texts: Texts;
  readonly errorText: NoticeOptions["errorText"];
  readonly save: string;
  /** After saving and on "Cancel". */
  readonly close: () => void;
}) {
  const [reason, setReason] = useState("");
  const { busy, run, failure } = useRun(texts, errorText);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await state.accept(notice, reason);
      close();
    });
  };
  return (
    <form className="ba-wb-notice__ask" onSubmit={submit}>
      <label htmlFor={id}>{texts.t("workbench.overview.reason")}</label>
      <input
        ref={input}
        id={id}
        value={reason}
        maxLength={REASON_MAX}
        placeholder={texts.t("workbench.overview.reason-placeholder")}
        onChange={(event) => {
          setReason(event.currentTarget.value);
        }}
      />
      {failure}
      <span className="ba-button-row">
        <Button type="submit" kind="primary" small busy={busy}>
          {save}
        </Button>
        <Button small onClick={close}>
          {texts.t("workbench.overview.cancel")}
        </Button>
      </span>
    </form>
  );
}

function NoticeRow({
  notice,
  state,
  texts,
  show,
  acknowledge = "reason",
  errorText,
}: PartProps & { readonly notice: OverviewNotice }) {
  const [asking, setAsking] = useState(false);
  const main = useRun(texts, errorText);
  const side = useRun(texts, errorText);
  const direct = acknowledge === "direct";
  const view = show?.(notice) ?? {};
  const { act } = view;
  return (
    <li className={`ba-wb-notice ba-wb-notice--${notice.level}`} data-level={notice.level}>
      <p className="ba-wb-notice__text">
        <Tag tone={TONE[notice.level]} small>
          {texts.t(`workbench.overview.level.${notice.level}`)}
        </Tag>{" "}
        {view.text ?? say(texts, notice.text)}
      </p>
      {asking ? (
        <ReasonForm
          notice={notice}
          state={state}
          texts={texts}
          errorText={errorText}
          save={texts.t("workbench.overview.acknowledge")}
          close={() => {
            setAsking(false);
          }}
        />
      ) : (
        <span className="ba-button-row">
          {act ? (
            <Button
              kind="primary"
              small
              busy={main.busy}
              onClick={() =>
                void main.run(async () => {
                  await act.run();
                  await state.reload();
                })
              }
            >
              {act.label}
            </Button>
          ) : (
            notice.action && (
              <a
                className="ba-button ba-button--primary ba-button--small"
                href={notice.action.href}
              >
                <span className="ba-button__label">{say(texts, notice.action.label)}</span>
              </a>
            )
          )}
          {notice.done ? (
            <Button
              small
              busy={side.busy}
              onClick={() => void side.run(() => state.done(notice.key))}
            >
              {say(texts, notice.done)}
            </Button>
          ) : (
            acceptable(notice.level) && (
              <Button
                small
                busy={side.busy}
                onClick={() => {
                  if (direct) void side.run(() => state.accept(notice, ""));
                  else setAsking(true);
                }}
              >
                {texts.t(
                  direct && notice.level === "info"
                    ? "workbench.overview.hide"
                    : "workbench.overview.acknowledge",
                )}
              </Button>
            )
          )}
        </span>
      )}
      {main.failure}
      {side.failure}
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

/** Folded away at the bottom: what was knowingly accepted, by whom and why; nothing when there is none. */
export function AcceptedNotices(props: PartProps) {
  const { state, texts } = props;
  const [open, setOpen] = useState(false);
  const list = state.arranged?.accepted ?? [];
  const id = useId();
  if (list.length === 0) return null;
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
        {open && list.map((notice) => <AcceptedRow key={notice.key} notice={notice} {...props} />)}
      </ul>
    </section>
  );
}

function AcceptedRow({
  notice,
  state,
  texts,
  show,
  acknowledge,
  errorText,
}: PartProps & { readonly notice: OverviewNotice & { readonly acceptance: Acceptance } }) {
  const [asking, setAsking] = useState(false);
  const { busy, run, failure } = useRun(texts, errorText);
  const { by, at, reason } = notice.acceptance;
  const direct = acknowledge === "direct";
  return (
    <li className="ba-wb-notice ba-wb-notice--accepted" data-level={notice.level}>
      <p className="ba-wb-notice__text">{show?.(notice).text ?? say(texts, notice.text)}</p>
      <p className="ba-wb-quiet">
        {texts.t("workbench.overview.accepted-by", {
          by,
          at: new Date(at).toLocaleString(texts.language, {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        })}
        {reason ? ` · ${texts.t("workbench.overview.accepted-reason", { reason })}` : ""}
      </p>
      {asking ? (
        <ReasonForm
          notice={notice}
          state={state}
          texts={texts}
          errorText={errorText}
          save={texts.t("workbench.overview.save-reason")}
          close={() => {
            setAsking(false);
            state.forget();
          }}
        />
      ) : (
        <span className="ba-button-row">
          <Button small busy={busy} onClick={() => void run(() => state.showAgain(notice.key))}>
            {texts.t("workbench.overview.show-again")}
          </Button>
          {direct && notice.action && (
            <a className="ba-button ba-button--small" href={notice.action.href}>
              <span className="ba-button__label">{say(texts, notice.action.label)}</span>
            </a>
          )}
          {direct && !reason && (
            <Button
              small
              onClick={() => {
                setAsking(true);
              }}
            >
              {texts.t("workbench.overview.add-reason")}
            </Button>
          )}
        </span>
      )}
      {failure}
    </li>
  );
}
