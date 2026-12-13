import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button, Notice, Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { TipOfTheDay } from "../discover/TipOfTheDay.js";
import { onAnchorWanted, type Discover } from "../discover/state.js";
import { manualFromMkdocs, searchManual, type ManualSection, type TextPart } from "./manual.js";
import { browserFetch } from "../web/fetch.js";

/**
 * The assistant at the bottom right (#180), on every page of an app: a round button that opens a
 * small panel with the tabs **Ask · Tips · Manual**. From Ablago (motom001/dms), path
 * web/src/begleiter/.
 *
 * - It **never opens by itself**, does not jump and does not wave. A dot on the button only says
 *   that a new tip of the day is there; it goes once the tip was shown.
 * - The app decides which tabs appear (`tabs`), in which order; a tab without content is left out:
 *   **Tips** needs `discover`, **Manual** needs `manual`, **Ask** needs `ask`. basis-app brings no
 *   AI service: `ask` is the hook where an app or package plugs in its own (an AI connector, a
 *   search for values …). Without any tab the assistant is not shown.
 * - It never covers content and never takes a row of its own: it floats; scrollable columns get
 *   room to scroll past it and the save bar leaves room for it (assistant.css).
 * - Keyboard: the button is reachable; opening moves the focus into the panel, Esc or × back to the
 *   button. The conversation stays while the person moves between pages, until a reload.
 * - Tours and tips may point into the panel: the anchors `assistant.ask`, `assistant.tips` and
 *   `assistant.manual` open it on that tab, `assistant` is the button.
 */
export type AssistantTab = "ask" | "tips" | "manual";

/** The app's manual, searchable in the panel. */
export interface AssistantManual {
  /** The sections to search (e.g. `manualFromMkdocs`), or `null` when there is no index here. */
  load(): Promise<readonly ManualSection[] | null>;
  /** Link to a place in the manual (`path` of a section), or to its start without `path`. */
  href(path?: string): string;
  /** Name in the line above the hits, e.g. "admin manual"; default "manual". */
  readonly name?: string;
}

export interface AssistantSource {
  readonly title: string;
  readonly href?: string;
}

export interface AssistantAnswer {
  readonly text: string;
  /** Where the answer comes from; shown under it so the person can check. */
  readonly sources?: readonly AssistantSource[];
  /** A made-up answer (a demo): marked as "Example". */
  readonly example?: boolean;
}

export interface AssistantExchange {
  readonly question: string;
  readonly answer: AssistantAnswer;
}

/** The hook for the tab "Ask": an app or package answers the person's questions. */
export interface AssistantAsk {
  /** `before`: the conversation so far, oldest first. Stop when `signal` aborts. */
  ask(
    question: string,
    before: readonly AssistantExchange[],
    signal: AbortSignal,
  ): Promise<AssistantAnswer>;
  /** Line above the conversation (already in the person's language). */
  readonly lead?: string;
  readonly placeholder?: string;
  /** Small print under the field: who answers and from what. */
  readonly note?: string;
}

export interface AssistantProps {
  readonly texts: Texts;
  /** Tours and tips: the tab "Tips" with the tip of the day. */
  readonly discover?: Discover;
  /** The page with all tours and tips. */
  readonly allTipsHref?: string;
  readonly manual?: AssistantManual;
  readonly ask?: AssistantAsk;
  /** Which tabs, in which order; default all three. */
  readonly tabs?: readonly AssistantTab[];
  /** The figure on the button (an app's own drawing); default a speech bubble with a face. */
  readonly figure?: ReactNode;
}

const ALL: readonly AssistantTab[] = ["ask", "tips", "manual"];
const WANTED: Readonly<Record<string, AssistantTab>> = {
  "assistant.ask": "ask",
  "assistant.tips": "tips",
  "assistant.manual": "manual",
};

const noSubscribe = () => () => undefined;
const nothing = () => null;

/** Tours and tips, if the app has them: state and the running tour, loaded once. */
function useOptionalDiscover(discover: Discover | undefined) {
  const state = useSyncExternalStore(
    discover?.subscribe ?? noSubscribe,
    discover?.state ?? nothing,
    discover?.state ?? nothing,
  );
  const running = useSyncExternalStore(
    discover?.subscribe ?? noSubscribe,
    discover?.running ?? nothing,
    discover?.running ?? nothing,
  );
  useEffect(() => {
    if (discover && !discover.state()) void discover.load();
  }, [discover]);
  return { state, running };
}

export function Assistant({
  texts,
  discover,
  allTipsHref,
  manual,
  ask,
  tabs = ALL,
  figure,
}: AssistantProps) {
  const t = texts.t;
  const { state, running } = useOptionalDiscover(discover);
  const shown = tabs.filter(
    (x, i) =>
      tabs.indexOf(x) === i &&
      (x === "ask" ? !!ask : x === "tips" ? !!discover : x === "manual" ? !!manual : false),
  );
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<AssistantTab | null>(null);
  const tab = chosen && shown.includes(chosen) ? chosen : shown[0];
  const [talk, setTalk] = useState<readonly AssistantExchange[]>([]);
  const [question, setQuestion] = useState("");
  const [query, setQuery] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const id = useId();

  const newTip =
    !!discover &&
    shown.includes("tips") &&
    !!state?.tip &&
    !state.tip.seen &&
    state.tipsOn &&
    !running;

  const close = () => {
    back.current = true;
    setOpen(false);
  };
  // Focus back to the button once the panel is gone (on a phone the button is hidden until then).
  useEffect(() => {
    if (open || !back.current) return;
    back.current = false;
    button.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);
  useEffect(
    () =>
      onAnchorWanted((anchors) => {
        const wanted = anchors.map((a) => WANTED[a]).find((x) => x !== undefined);
        if (!wanted) return;
        setChosen(wanted);
        setOpen(true);
      }),
    [],
  );

  if (!tab) return null;

  const label = (x: AssistantTab) => t(`workbench.assistant.tab.${x}`);
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const at = shown.indexOf(tab);
    const to =
      e.key === "ArrowRight"
        ? shown[(at + 1) % shown.length]
        : e.key === "ArrowLeft"
          ? shown[(at - 1 + shown.length) % shown.length]
          : e.key === "Home"
            ? shown[0]
            : e.key === "End"
              ? shown[shown.length - 1]
              : undefined;
    if (!to) return;
    e.preventDefault();
    setChosen(to);
    document.getElementById(`${id}-tab-${to}`)?.focus();
  };

  return (
    <div className={open ? "ba-assistant ba-assistant--open" : "ba-assistant"}>
      {open && (
        <div
          ref={panel}
          className="ba-assistant__panel"
          role="dialog"
          aria-labelledby={`${id}-title`}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.defaultPrevented) {
              e.preventDefault();
              close();
            }
          }}
        >
          <h2 id={`${id}-title`} className="ba-sr">
            {t("workbench.assistant.title")}
          </h2>
          <div className="ba-assistant__head">
            {shown.length > 1 ? (
              <div
                className="ba-assistant__tabs"
                role="tablist"
                aria-label={t("workbench.assistant.title")}
              >
                {shown.map((x) => (
                  <button
                    key={x}
                    id={`${id}-tab-${x}`}
                    type="button"
                    role="tab"
                    className="ba-assistant__tab"
                    aria-selected={x === tab}
                    aria-controls={`${id}-panel`}
                    tabIndex={x === tab ? 0 : -1}
                    onClick={() => {
                      setChosen(x);
                    }}
                    onKeyDown={onTabKey}
                  >
                    {label(x)}
                    {x === "tips" && newTip && (
                      <>
                        <span className="ba-assistant__dot-small" aria-hidden="true" />
                        <span className="ba-sr"> ({t("workbench.assistant.new")})</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <p className="ba-assistant__one">{label(tab)}</p>
            )}
            <button
              type="button"
              className="ba-assistant__close"
              aria-label={t("workbench.assistant.close")}
              title={t("workbench.assistant.close")}
              onClick={close}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path
                  d="M3.5 3.5l9 9m0-9l-9 9"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
          <div
            id={`${id}-panel`}
            className="ba-assistant__body"
            {...(shown.length > 1
              ? { role: "tabpanel", "aria-labelledby": `${id}-tab-${tab}` }
              : {})}
            data-anchor={`assistant.${tab}`}
          >
            {tab === "ask" && ask && (
              <AskTab
                ask={ask}
                texts={texts}
                talk={talk}
                setTalk={setTalk}
                question={question}
                setQuestion={setQuestion}
              />
            )}
            {tab === "tips" && discover && (
              <TipsTab
                discover={discover}
                texts={texts}
                allTipsHref={allTipsHref}
                close={() => {
                  setOpen(false);
                }}
              />
            )}
            {tab === "manual" && manual && (
              <ManualTab manual={manual} texts={texts} query={query} setQuery={setQuery} />
            )}
          </div>
        </div>
      )}
      <div className="ba-assistant__place" data-anchor="assistant">
        <button
          ref={button}
          type="button"
          className="ba-assistant__button"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={
            open
              ? t("workbench.assistant.close")
              : newTip
                ? t("workbench.assistant.open-new")
                : t("workbench.assistant.open")
          }
          title={open ? t("workbench.assistant.close") : t("workbench.assistant.open")}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
        >
          {figure ?? <Figure />}
        </button>
        {newTip && <span className="ba-assistant__dot" aria-hidden="true" />}
      </div>
    </div>
  );
}

/**
 * The default figure: a speech bubble with a face, drawn for basis-app. It moves only under the
 * mouse or with keyboard focus (the right eye winks), never by itself; not at all with "reduce
 * motion". Colours from the tokens.
 */
export function Figure() {
  return (
    <svg
      className="ba-assistant__figure"
      width="32"
      height="32"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ba-assistant__bubble"
        d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7.2L7.4 20.4c-.5.4-1.2 0-1.2-.6V17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
      />
      <circle className="ba-assistant__eye" cx="9.4" cy="9.8" r="1.2" />
      <circle className="ba-assistant__eye ba-assistant__wink" cx="14.6" cy="9.8" r="1.2" />
      <path className="ba-assistant__mouth" d="M9.6 12.8q2.4 1.8 4.8 0" />
    </svg>
  );
}

/* ---------- Tips ---------- */

function TipsTab({
  discover,
  texts,
  allTipsHref,
  close,
}: {
  discover: Discover;
  texts: Texts;
  allTipsHref: string | undefined;
  close: () => void;
}) {
  const t = texts.t;
  const { state } = useOptionalDiscover(discover);
  if (!state) return <p className="ba-assistant__quiet">{t("workbench.assistant.tips.loading")}</p>;
  const any = state.tipsOn && state.tips.some((x) => !x.hidden);
  const all = allTipsHref && (
    <p onClickCapture={close}>
      <a href={allTipsHref}>{t("workbench.assistant.tips.all")}</a>
    </p>
  );
  return (
    <div className="ba-assistant__tips">
      {any ? (
        <TipOfTheDay discover={discover} texts={texts} onShow={close} />
      ) : (
        <p className="ba-assistant__quiet">
          {state.tipsOn ? t("workbench.assistant.tips.none") : t("workbench.assistant.tips.off")}
        </p>
      )}
      {all}
    </div>
  );
}

/* ---------- Manual ---------- */

/** The sections of a manual, once per manual and page load; `null`: none here. */
const loaded = new WeakMap<AssistantManual, Promise<readonly ManualSection[] | null>>();
function loadOnce(manual: AssistantManual) {
  let p = loaded.get(manual);
  if (!p) {
    p = manual.load().catch(() => null);
    loaded.set(manual, p);
  }
  return p;
}

function useSections(manual: AssistantManual) {
  const [got, setGot] = useState<{
    manual: AssistantManual;
    sections: readonly ManualSection[] | null;
  } | null>(null);
  useEffect(() => {
    let current = true;
    void loadOnce(manual).then((sections) => {
      if (current) setGot({ manual, sections });
    });
    return () => {
      current = false;
    };
  }, [manual]);
  return got?.manual === manual ? got : null;
}

function Marked({ parts, text }: { parts: readonly TextPart[] | undefined; text: string }) {
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  );
}

function ManualTab({
  manual,
  texts,
  query,
  setQuery,
}: {
  manual: AssistantManual;
  texts: Texts;
  query: string;
  setQuery: (q: string) => void;
}) {
  const t = texts.t;
  const got = useSections(manual);
  const hits = useMemo(
    () => (got?.sections ? searchManual(got.sections, query) : []),
    [got, query],
  );
  const name = manual.name ?? t("workbench.assistant.manual.name");
  const newTab = <span className="ba-sr"> ({t("workbench.assistant.manual.new-tab")})</span>;
  return (
    <div className="ba-assistant__manual">
      <input
        type="search"
        className="ba-assistant__search"
        value={query}
        placeholder={t("workbench.assistant.manual.search")}
        aria-label={t("workbench.assistant.manual.search")}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
        }}
      />
      <p className="ba-assistant__quiet">{t("workbench.assistant.manual.in", { name })}</p>
      {!got ? (
        <p className="ba-assistant__quiet">{t("workbench.assistant.manual.loading")}</p>
      ) : !got.sections ? (
        <p className="ba-assistant__quiet">{t("workbench.assistant.manual.missing")}</p>
      ) : query.trim() && !hits.length ? (
        <p className="ba-assistant__quiet" role="status">
          {t("workbench.assistant.manual.none", { query: query.trim() })}
        </p>
      ) : (
        <ul className="ba-assistant__hits" aria-live="polite">
          {hits.map((x) => (
            <li key={x.section.path}>
              <a
                className="ba-assistant__hit"
                href={manual.href(x.section.path)}
                target="_blank"
                rel="noreferrer"
              >
                <Marked parts={x.title} text={x.section.title} />
                {newTab}
              </a>
              <span className="ba-assistant__where">
                {x.section.isPage || !x.section.page ? name : `${name} › ${x.section.page}`}
              </span>
              <span className="ba-assistant__excerpt">
                <Marked parts={x.excerpt} text="" />
              </span>
            </li>
          ))}
        </ul>
      )}
      <a className="ba-assistant__whole" href={manual.href()} target="_blank" rel="noreferrer">
        {t("workbench.assistant.manual.whole")} ↗{newTab}
      </a>
    </div>
  );
}

/**
 * A manual built with mkdocs and served by the app (`<base>search/search_index.json`). The index is
 * fetched from the app itself, never through a redirect to the web.
 */
export function mkdocsManual(options: {
  readonly base: string;
  readonly name?: string;
  readonly fetcher?: typeof fetch;
}): AssistantManual {
  const base = options.base.endsWith("/") ? options.base : `${options.base}/`;
  const fetcher = options.fetcher ?? browserFetch;
  return {
    ...(options.name ? { name: options.name } : {}),
    href: (path = "") => `${base}${path.replace(/^\/+/u, "")}`,
    async load() {
      const response = await fetcher(`${base}search/search_index.json`, {
        redirect: "error",
        credentials: "same-origin",
      });
      return response.ok ? manualFromMkdocs(await response.json()) : null;
    },
  };
}

/* ---------- Ask ---------- */

function AskTab({
  ask,
  texts,
  talk,
  setTalk,
  question,
  setQuestion,
}: {
  ask: AssistantAsk;
  texts: Texts;
  talk: readonly AssistantExchange[];
  setTalk: (talk: readonly AssistantExchange[]) => void;
  question: string;
  setQuestion: (q: string) => void;
}) {
  const t = texts.t;
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [talk.length, busy]);

  const send = () => {
    const q = question.trim();
    if (!q || busy) return;
    const controller = new AbortController();
    stop.current = controller;
    setBusy(q);
    setFailed(false);
    setQuestion("");
    ask
      .ask(q, talk, controller.signal)
      .then((answer) => {
        if (controller.signal.aborted) setQuestion(q);
        else setTalk([...talk, { question: q, answer }]);
      })
      .catch(() => {
        // Closed while asking: the question stays in the field for the next time.
        setQuestion(q);
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(null);
      });
  };

  return (
    <div className="ba-assistant__ask">
      <div className="ba-assistant__talk" aria-live="polite">
        {talk.length === 0 && !busy && (
          <p className="ba-assistant__quiet">{ask.lead ?? t("workbench.assistant.ask.lead")}</p>
        )}
        {talk.map((x, i) => (
          <div key={i} className="ba-assistant__exchange">
            <p className="ba-assistant__question">
              <span className="ba-sr">{t("workbench.assistant.ask.you")}: </span>
              {x.question}
            </p>
            <div className="ba-assistant__answer">
              <span className="ba-sr">{t("workbench.assistant.ask.answer")}: </span>
              {x.answer.example && <Tag tone="warn">{t("workbench.assistant.ask.example")}</Tag>}
              <p>{x.answer.text}</p>
              {!!x.answer.sources?.length && (
                <div className="ba-assistant__sources">
                  <span className="ba-assistant__quiet">
                    {t("workbench.assistant.ask.sources")}
                  </span>
                  <ul>
                    {x.answer.sources.map((s, k) => (
                      <li key={k}>
                        {s.href ? (
                          <a href={s.href} target="_blank" rel="noreferrer">
                            {s.title}
                          </a>
                        ) : (
                          s.title
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="ba-assistant__exchange">
            <p className="ba-assistant__question">{busy}</p>
            <p className="ba-assistant__quiet" role="status">
              {t("workbench.assistant.ask.busy")}
            </p>
          </div>
        )}
        {failed && <Notice tone="bad">{t("workbench.assistant.ask.failed")}</Notice>}
        <div ref={end} />
      </div>
      <form
        className="ba-assistant__form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          className="ba-assistant__field"
          rows={2}
          value={question}
          placeholder={ask.placeholder ?? t("workbench.assistant.ask.placeholder")}
          aria-label={ask.placeholder ?? t("workbench.assistant.ask.placeholder")}
          onChange={(e) => {
            setQuestion(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="ba-assistant__send">
          <Button
            type="submit"
            kind="primary"
            small
            busy={!!busy}
            busyText={t("workbench.assistant.ask.busy")}
            disabled={!question.trim()}
          >
            {t("workbench.assistant.ask.send")}
          </Button>
          {talk.length > 0 && !busy && (
            <Button
              small
              kind="link"
              onClick={() => {
                setTalk([]);
                setFailed(false);
              }}
            >
              {t("workbench.assistant.ask.clear")}
            </Button>
          )}
        </div>
      </form>
      <p className="ba-assistant__note">
        {ask.note ? `${ask.note} ` : ""}
        {t("workbench.assistant.ask.kept")}
      </p>
    </div>
  );
}
