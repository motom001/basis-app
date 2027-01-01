import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, Disclosure, Notice, SectionTitle, Tag } from "@basis-app/ui";
import { deviceName } from "../account/account.js";
import type { Texts } from "../texts/texts.js";
import { countsChangedOnChange } from "../web/changed.js";
import { browserFetch } from "../web/fetch.js";
import { PageHead } from "../web/PageHead.js";
import {
  minutesLeft,
  type ApprovalsAnswer,
  type PushDeviceView,
  type WaitingApproval,
} from "./approvals.js";
import {
  browserPush,
  type PushBrowser,
  type PushState,
  rememberPushDevice,
  renewPush,
  switchPushOn,
} from "./push.js";

export interface ApprovalsPageProps {
  readonly texts: Texts;
  readonly narrow?: boolean;
  /** Over the title; default the name of the Workbench. */
  readonly over?: string;
  /** Start of the routes (`approvalRoutes` of `@basis-app/server`); default "/api/approvals". */
  readonly api?: string;
  /** Default "/api/push". */
  readonly pushApi?: string;
  /** Tests and demos pass their own; default the browser. Keep it the same object between renders. */
  readonly push?: PushBrowser;
  readonly fetcher?: typeof fetch;
  /** What waits is read again every … ms while the page is visible; default 3 seconds, 0: only once. */
  readonly every?: number;
}

type Said = { readonly tone: "good" | "bad" | "info"; readonly text: string };

function useSend(fetcher: typeof fetch, language: string) {
  return useCallback(
    async (url: string, method = "GET", body?: unknown): Promise<Response> =>
      fetcher(url, {
        method,
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          "accept-language": language,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    [fetcher, language],
  );
}

/**
 * What waits for this person's yes (#561), what runs without asking for now, and the notifications of this device. For
 * a Workbench area and for a page of its own, which a notification opens (`#<id>` names the request).
 */
export function ApprovalsPage({
  texts,
  narrow = false,
  over,
  api = "/api/approvals",
  pushApi = "/api/push",
  push,
  fetcher = browserFetch,
  every = 3000,
}: ApprovalsPageProps) {
  const t = texts.t;
  const id = useId();
  const send = useSend(fetcher, texts.language);
  const [answer, setAnswer] = useState<ApprovalsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const counted = useMemo(() => countsChangedOnChange(), []);

  const load = useCallback(async () => {
    try {
      const response = await send(api);
      if (!response.ok) throw new Error(String(response.status));
      const next = (await response.json()) as ApprovalsAnswer;
      setAnswer(next);
      setNow(Date.now());
      setFailed(false);
      counted(next.waiting.length);
    } catch {
      setFailed(true);
    }
  }, [api, counted, send]);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== "hidden") void load();
    };
    look();
    document.addEventListener("visibilitychange", look);
    const timer = every ? setInterval(look, every) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", look);
      clearInterval(timer);
    };
  }, [every, load]);

  // The request a notification opened comes into view once.
  const wanted = typeof location === "undefined" ? "" : location.hash.slice(1);
  const shown = useRef("");
  useEffect(() => {
    if (!wanted || !answer || shown.current === wanted) return;
    shown.current = wanted;
    document.getElementById(wanted)?.scrollIntoView?.({ block: "nearest" });
  }, [answer, wanted]);

  const act = async (key: string, url: string, method: string, body: unknown, done: Said) => {
    setBusy(key);
    setSaid(null);
    try {
      const response = await send(url, method, body);
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as { error?: string } | null;
        setSaid({ tone: "bad", text: problem?.error ?? t("workbench.approvals.failed") });
      } else setSaid(done);
    } catch {
      setSaid({ tone: "bad", text: t("workbench.approvals.failed") });
    } finally {
      await load();
      setBusy(null);
    }
  };
  const nameOf = (app: string | null) => app ?? t("workbench.approvals.assistant");
  const lang = texts.language.startsWith("de") ? "de" : "en";
  const reply = (w: WaitingApproval, key: string, allow: boolean, releaseMinutes?: number) =>
    void act(
      key,
      `${api}/${encodeURIComponent(w.id)}`,
      "POST",
      { allow, ...(releaseMinutes === undefined ? {} : { releaseMinutes }) },
      allow
        ? { tone: "good", text: t("workbench.approvals.allowed", { app: nameOf(w.app) }) }
        : { tone: "info", text: t("workbench.approvals.denied") },
    );
  const time = (at: number) =>
    new Intl.DateTimeFormat(texts.language, { hour: "2-digit", minute: "2-digit" }).format(at);

  return (
    <div className="ba-approvals">
      <PageHead
        title={t("workbench.area.approvals.name")}
        texts={texts}
        narrow={narrow}
        {...(over === undefined ? {} : { over })}
      >
        <p>{t("workbench.approvals.lead")}</p>
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.approvals.load-failed")}</Notice>}
      {said && <Notice tone={said.tone}>{said.text}</Notice>}

      <section aria-labelledby={`${id}-waiting`}>
        <SectionTitle id={`${id}-waiting`}>{t("workbench.approvals.waiting")}</SectionTitle>
        {answer && answer.waiting.length === 0 && (
          <p className="ba-approvals__quiet">
            {t("workbench.approvals.none")}
            {wanted && !said && ` ${t("workbench.approvals.gone")}`}
          </p>
        )}
        {answer?.waiting.map((w) => (
          <Request
            key={w.id}
            request={w}
            texts={texts}
            app={nameOf(w.app)}
            lang={lang}
            now={now}
            busy={busy}
            minutes={w.deletes || w.reads ? [] : answer.releaseMinutes}
            onReply={(key, allow, minutes) => reply(w, key, allow, minutes)}
          />
        ))}
      </section>

      {answer && answer.releases.length > 0 && (
        <section aria-labelledby={`${id}-releases`}>
          <SectionTitle id={`${id}-releases`}>{t("workbench.approvals.releases")}</SectionTitle>
          <ul className="ba-approvals__list">
            {answer.releases.map((r) => (
              <li key={r.id}>
                <span>
                  {t("workbench.approvals.release.line", {
                    app: nameOf(r.app),
                    system: r.scopeTitle[lang],
                    time: time(r.until),
                  })}{" "}
                  {t("workbench.approvals.release.deletes")}
                </span>
                <Button
                  small
                  busy={busy === r.id}
                  disabled={busy !== null}
                  onClick={() =>
                    void act(
                      r.id,
                      `${api}/releases/${encodeURIComponent(r.id)}`,
                      "DELETE",
                      undefined,
                      {
                        tone: "good",
                        text: t("workbench.approvals.release.ended"),
                      },
                    )
                  }
                >
                  {t("workbench.approvals.release.end")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Notifications texts={texts} api={pushApi} send={send} {...(push ? { push } : {})} />
    </div>
  );
}

function Request({
  request,
  texts,
  app,
  lang,
  now,
  busy,
  minutes,
  onReply,
}: {
  readonly request: WaitingApproval;
  readonly texts: Texts;
  readonly app: string;
  readonly lang: "en" | "de";
  readonly now: number;
  readonly busy: string | null;
  readonly minutes: readonly number[];
  readonly onReply: (key: string, allow: boolean, releaseMinutes?: number) => void;
}) {
  const t = texts.t;
  const id = useId();
  const [open, setOpen] = useState(false);
  const system = request.scopeTitle[lang];
  const key = (what: string) => `${request.id}:${what}`;
  return (
    <article id={request.id} className="ba-approvals__request" aria-labelledby={`${id}-title`}>
      <p className="ba-approvals__quiet">
        {t(request.reads ? "workbench.approvals.wants-read" : "workbench.approvals.wants", {
          app,
          system,
        })}
      </p>
      <h3 id={`${id}-title`}>{request.title[lang]}</h3>
      <p className="ba-approvals__marks">
        {request.deletes && <Tag tone="warn">{t("workbench.approvals.deletes")}</Tag>}
        <Tag>{t("workbench.approvals.left", { minutes: minutesLeft(request.until, now) })}</Tag>
      </p>
      <p className="ba-approvals__preview">{request.preview}</p>
      <Disclosure shape="row" open={open} onToggle={() => setOpen(!open)} controls={`${id}-input`}>
        {t("workbench.approvals.input", { app })}
      </Disclosure>
      <div id={`${id}-input`} hidden={!open}>
        <code className="ba-approvals__tool">{request.tool}</code>
        <pre className="ba-approvals__input">{request.input}</pre>
      </div>
      <div className="ba-approvals__answers">
        <Button
          kind="primary"
          busy={busy === key("allow")}
          disabled={busy !== null}
          onClick={() => onReply(key("allow"), true)}
        >
          {t("workbench.approvals.allow")}
        </Button>
        <Button
          busy={busy === key("deny")}
          disabled={busy !== null}
          onClick={() => onReply(key("deny"), false)}
        >
          {t("workbench.approvals.deny")}
        </Button>
      </div>
      {minutes.length > 0 && (
        <div className="ba-approvals__release">
          {minutes.map((m) => (
            <Button
              key={m}
              small
              busy={busy === key(String(m))}
              disabled={busy !== null}
              onClick={() => onReply(key(String(m)), true, m)}
            >
              {t("workbench.approvals.release", { system, minutes: m })}
            </Button>
          ))}
          <span className="ba-approvals__quiet">{t("workbench.approvals.release.deletes")}</span>
        </div>
      )}
    </article>
  );
}

/** Notifications of this device, and the person's other devices. */
function Notifications({
  texts,
  api,
  send,
  push: given,
}: {
  readonly texts: Texts;
  readonly api: string;
  readonly send: (url: string, method?: string, body?: unknown) => Promise<Response>;
  readonly push?: PushBrowser;
}) {
  const t = texts.t;
  const id = useId();
  const push = useMemo(() => given ?? browserPush(), [given]);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const support = push.support();

  const load = useCallback(async () => {
    setState(await renewPush(push, send, api));
  }, [api, push, send]);
  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const act = async (key: string, work: () => Promise<Said | null>) => {
    setBusy(key);
    setSaid(null);
    try {
      setSaid(await work());
      await load();
    } catch {
      setSaid({ tone: "bad", text: t("workbench.approvals.failed") });
    } finally {
      setBusy(null);
    }
  };
  const ok = (response: Response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response;
  };
  if (!state) return null;
  const { answer, here } = state;
  const own = answer.devices.find((d) => d.id === here);
  const on = own !== undefined;
  const lost = answer.lost ?? [];
  const lostHere = lost.some((d) => d.id === here);
  const others = answer.devices.filter((d) => d.id !== here);
  const lostOthers = lost.filter((d) => d.id !== here);
  const remove = async (device: string) => {
    ok(await send(`${api}/${encodeURIComponent(device)}`, "DELETE"));
    return null;
  };
  const describe = (userAgent: string, at: number) => {
    const { browser, system } = deviceName(userAgent);
    return t("workbench.approvals.push.device", {
      browser: browser || t("workbench.approvals.push.unknown"),
      system: system || t("workbench.approvals.push.unknown"),
      date: new Intl.DateTimeFormat(texts.language, { dateStyle: "medium" }).format(at),
    });
  };

  const became = (device: PushDeviceView) => {
    const at = device.failedAt ?? device.sentAt;
    if (at === undefined) return null;
    const time = new Intl.DateTimeFormat(texts.language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(at);
    return (
      <span className="ba-approvals__quiet">
        {device.failedAt === undefined
          ? t("workbench.approvals.push.last-sent", { time })
          : t("workbench.approvals.push.last-failed", { time })}
      </span>
    );
  };
  const list = (devices: readonly PushDeviceView[]) => (
    <ul className="ba-approvals__list">
      {devices.map((d) => (
        <li key={d.id}>
          <span>
            {describe(d.userAgent, d.createdAt)} {became(d)}
          </span>
          <Button
            small
            busy={busy === d.id}
            disabled={busy !== null}
            onClick={() => void act(d.id, () => remove(d.id))}
          >
            {t("workbench.approvals.push.remove")}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby={`${id}-push`}>
      <SectionTitle id={`${id}-push`}>{t("workbench.approvals.push")}</SectionTitle>
      <p className="ba-approvals__quiet">{t("workbench.approvals.push.lead")}</p>
      {lostHere && <Notice tone="warn">{t("workbench.approvals.push.lost-here")}</Notice>}
      {support !== "yes" ? (
        <Notice tone="info">{t(`workbench.approvals.push.${support}`)}</Notice>
      ) : push.permission() === "denied" ? (
        <Notice tone="warn">{t("workbench.approvals.push.denied")}</Notice>
      ) : (
        <div className="ba-approvals__answers">
          {on ? (
            <>
              <Tag tone="good" dot>
                {t("workbench.approvals.push.is-on")}
              </Tag>
              {became(own)}
              <Button
                busy={busy === "off"}
                disabled={busy !== null}
                onClick={() =>
                  void act("off", async () => {
                    await push.unsubscribe();
                    rememberPushDevice(null);
                    return remove(own.id);
                  })
                }
              >
                {t("workbench.approvals.push.off")}
              </Button>
            </>
          ) : (
            <Button
              kind="primary"
              busy={busy === "on"}
              disabled={busy !== null}
              onClick={() =>
                void act("on", async () => {
                  return (await switchPushOn(push, send, api, state))
                    ? null
                    : { tone: "info", text: t("workbench.approvals.push.denied") };
                })
              }
            >
              {t("workbench.approvals.push.on")}
            </Button>
          )}
        </div>
      )}
      {answer.devices.length > 0 && (
        <p>
          <Button
            small
            busy={busy === "test"}
            disabled={busy !== null}
            onClick={() =>
              void act("test", async () => {
                const r = (await ok(await send(`${api}/test`, "POST", {})).json()) as {
                  failed: number;
                };
                return r.failed
                  ? {
                      tone: "bad",
                      text: t("workbench.approvals.push.test-failed"),
                    }
                  : { tone: "good", text: t("workbench.approvals.push.tested") };
              })
            }
          >
            {t("workbench.approvals.push.test")}
          </Button>
        </p>
      )}
      {said && <Notice tone={said.tone}>{said.text}</Notice>}
      {others.length > 0 && (
        <>
          <h3>{t("workbench.approvals.push.others")}</h3>
          {list(others)}
        </>
      )}
      {lostOthers.length > 0 && (
        <>
          <h3>{t("workbench.approvals.push.lost")}</h3>
          <Notice tone="warn">{t("workbench.approvals.push.lost-lead")}</Notice>
          {list(lostOthers)}
        </>
      )}
    </section>
  );
}
