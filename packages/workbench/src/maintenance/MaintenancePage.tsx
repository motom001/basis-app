// From Ablago (motom001/dms), web/src/werkbank/Wartungsmodus.tsx (#102, #402).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  ButtonRow,
  Facts,
  Icon,
  MAINTENANCE_CHANGED,
  Notice,
  SectionTitle,
  Tag,
  durationText,
  maintenanceChanged,
} from "@basis-app/ui";
import { deviceName } from "../account/account.js";
import type { Texts } from "../texts/texts.js";
import { askFirst, type AskFirst } from "../web/ask.js";
import { browserFetch } from "../web/fetch.js";
import { PageHead } from "../web/PageHead.js";
import {
  localInput,
  planProblem,
  type MaintenanceAnswer,
  type MaintenanceSession,
} from "./maintenance.js";

export interface MaintenancePageProps {
  readonly texts: Texts;
  /** Start of the routes (`maintenanceRoutes` of `@basis-app/server`); default "/api/maintenance". */
  readonly api?: string;
  /** Link to the page in the manual (#53). */
  readonly help?: string;
  readonly narrow?: boolean;
  /** Tests and demos pass their own; default `fetch`. Keep it the same function between renders. */
  readonly fetcher?: typeof fetch;
  /** Asks before everyone is signed out; default the app's own window. */
  readonly ask?: AskFirst;
  /** The state is read again every … ms; default 10 seconds, 0: only once. */
  readonly every?: number;
}

const QUICK = [15, 30, 60] as const;
const inMinutes = (minutes: number) => localInput(new Date(Date.now() + minutes * 60_000));
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

/** The state, read again regularly and after each switch. */
function useMaintenanceState(api: string, fetcher: typeof fetch, language: string, every: number) {
  const [state, setState] = useState<MaintenanceAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  // An answer that a later request overtook must not bring the old state back.
  const last = useRef(0);
  const call = useCallback(
    async (step?: "on" | "now" | "off", body?: unknown): Promise<void> => {
      const mine = ++last.current;
      const response = await fetcher(step ? `${api}/${step}` : api, {
        method: step ? "POST" : "GET",
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          "accept-language": language,
          ...(step ? { "content-type": "application/json" } : {}),
        },
        ...(step ? { body: JSON.stringify(body ?? {}) } : {}),
      });
      const answer = (await response.json().catch(() => null)) as
        (MaintenanceAnswer & { message?: string }) | null;
      if (!response.ok || !answer?.stage) throw new Error(answer?.message ?? "");
      if (mine !== last.current) return;
      setState(answer);
      setFailed(false);
    },
    [api, fetcher, language],
  );
  useEffect(() => {
    const load = () => {
      const before = last.current + 1;
      call().catch(() => {
        if (before === last.current) setFailed(true);
      });
    };
    load();
    addEventListener(MAINTENANCE_CHANGED, load);
    const timer = every ? setInterval(load, every) : undefined;
    return () => {
      removeEventListener(MAINTENANCE_CHANGED, load);
      clearInterval(timer);
    };
  }, [call, every]);
  return { state, failed, call };
}

/**
 * Workbench → Maintenance mode (#557), as in Ablago: announce it with a start and an expected end, lock right now,
 * sign everyone out, end it, and see who is signed in.
 */
export function MaintenancePage({
  texts,
  api = "/api/maintenance",
  help,
  narrow = false,
  fetcher = browserFetch,
  ask = askFirst,
  every = 10_000,
}: MaintenancePageProps) {
  const t = texts.t;
  const { state: s, failed, call } = useMaintenanceState(api, fetcher, texts.language, every);
  const [text, setText] = useState("");
  const [start, setStart] = useState(() => inMinutes(30));
  const [end, setEnd] = useState("");
  const [filled, setFilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [, tick] = useState(0);

  // While rendering, not in an effect: the form would show empty first, and what is typed then would be lost.
  if (s && !filled) {
    setText(s.text);
    setEnd(s.end ? localInput(new Date(s.end)) : "");
    setFilled(true);
  }
  // Whether the start still fits depends on the time of day.
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const head = (
    <PageHead
      title={t("workbench.area.maintenance-mode.name")}
      narrow={narrow}
      texts={texts}
      {...(help === undefined ? {} : { help })}
    >
      <p>{t("workbench.maintenance.lead")}</p>
    </PageHead>
  );
  if (!s)
    return (
      <div className="ba-maintenance">
        {head}
        {failed ? (
          <Notice tone="bad">{t("workbench.maintenance.load-failed")}</Notice>
        ) : (
          <p className="ba-maintenance__quiet">{t("workbench.maintenance.loading")}</p>
        )}
      </div>
    );

  const time = (moment: string) => {
    const date = new Date(moment);
    return date.toDateString() === new Date().toDateString()
      ? date.toLocaleTimeString(texts.language, { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleString(texts.language, { dateStyle: "short", timeStyle: "short" });
  };
  const at = (moment: string) => t("workbench.maintenance.time", { time: time(moment) });

  const run = async (good: string, step: "on" | "now" | "off", body?: unknown) => {
    setBusy(true);
    setSaid(null);
    try {
      await call(step, body);
      setSaid({ tone: "good", text: good });
      maintenanceChanged();
    } catch (error) {
      setSaid({
        tone: "bad",
        text:
          (error instanceof TypeError ? "" : (error as Error).message) ||
          t("workbench.maintenance.failed"),
      });
    } finally {
      setBusy(false);
    }
  };
  const input = () => ({ text, end: toIso(end) });
  const others = s.sessions?.filter((x) => !x.current).length ?? 0;
  const problem = planProblem(start, end, new Date());
  const off = s.stage === "off";

  return (
    <div className="ba-maintenance">
      {head}
      {failed && <Notice tone="bad">{t("workbench.maintenance.load-failed")}</Notice>}
      <section>
        <SectionTitle>{t("workbench.maintenance.state")}</SectionTitle>
        <Facts
          rows={[
            {
              label: t("workbench.area.maintenance-mode.name"),
              value: (
                <Tag tone={off ? "muted" : s.stage === "active" ? "bad" : "warn"}>
                  {t(`workbench.maintenance.stage.${s.stage}`)}
                </Tag>
              ),
            },
            {
              label: t("workbench.maintenance.from"),
              value:
                s.stage === "announced" &&
                s.start &&
                t("workbench.maintenance.in", {
                  time: time(s.start),
                  left: durationText(s.secondsUntilStart ?? 0, texts.language),
                }),
            },
            {
              label: t("workbench.maintenance.since"),
              value:
                s.stage === "active" &&
                s.start &&
                (s.lockedNow
                  ? t("workbench.maintenance.locked-now", { time: time(s.start) })
                  : at(s.start)),
            },
            { label: t("workbench.maintenance.until"), value: !off && s.end && at(s.end) },
            {
              label: t("workbench.maintenance.by"),
              value: !off && (s.by ?? t("workbench.maintenance.by-app")),
            },
          ].map((row) => ({ ...row, value: row.value || null }))}
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (s.stage === "active") void run(t("workbench.maintenance.applied"), "on", input());
            else if (off && !problem)
              void run(t("workbench.maintenance.announced", { time: time(start) }), "on", {
                ...input(),
                start: toIso(start),
              });
          }}
        >
          <div className="ba-maintenance__fields">
            <label className="ba-maintenance__field ba-maintenance__field--wide">
              <span>{t("workbench.maintenance.text")}</span>
              <input
                value={text}
                maxLength={200}
                disabled={s.stage === "announced"}
                onChange={(e) => setText(e.currentTarget.value)}
              />
              <small>{t("workbench.maintenance.text.hint")}</small>
            </label>
            {off && (
              <div className="ba-maintenance__field">
                <label>
                  <span>{t("workbench.maintenance.start")}</span>
                  <input
                    type="datetime-local"
                    value={start}
                    onChange={(e) => setStart(e.currentTarget.value)}
                  />
                </label>
                <div
                  className="ba-maintenance__quick"
                  role="group"
                  aria-label={t("workbench.maintenance.start.quick")}
                >
                  {QUICK.map((minutes) => (
                    <Button key={minutes} small onClick={() => setStart(inMinutes(minutes))}>
                      {t(`workbench.maintenance.start.${String(minutes)}`)}
                    </Button>
                  ))}
                </div>
                <small>{t("workbench.maintenance.start.hint")}</small>
              </div>
            )}
            <label className="ba-maintenance__field">
              <span>{t("workbench.maintenance.end")}</span>
              <input
                type="datetime-local"
                value={end}
                disabled={s.stage === "announced"}
                onChange={(e) => setEnd(e.currentTarget.value)}
              />
            </label>
          </div>
          {off && (
            <p className={problem ? "ba-maintenance__bad" : "ba-maintenance__quiet"} role="status">
              {problem ? t(problem) : t("workbench.maintenance.plan", { time: time(start) })}
            </p>
          )}
          <ButtonRow>
            {off && (
              <Button type="submit" kind="primary" disabled={busy || problem !== null}>
                {t("workbench.maintenance.announce")}
              </Button>
            )}
            {s.stage === "active" && (
              <Button type="submit" disabled={busy}>
                {t("workbench.maintenance.apply")}
              </Button>
            )}
            {!off && (
              <>
                <Button
                  kind="danger"
                  icon={<Icon name="door-open" />}
                  disabled={busy}
                  onClick={async () => {
                    const question = others
                      ? t("workbench.maintenance.now.ask-count", { count: others })
                      : t("workbench.maintenance.now.ask");
                    if (await ask(question, { yes: t("workbench.maintenance.now"), danger: true }))
                      await run(t("workbench.maintenance.now.done"), "now");
                  }}
                >
                  {t("workbench.maintenance.now")}
                </Button>
                <Button
                  kind="primary"
                  disabled={busy}
                  onClick={() => void run(t("workbench.maintenance.stopped"), "off")}
                >
                  {t("workbench.maintenance.stop")}
                </Button>
              </>
            )}
          </ButtonRow>
        </form>
        {off && (
          <div className="ba-maintenance__lock">
            <Button
              kind="danger"
              icon={<Icon name="lock" />}
              disabled={busy}
              onClick={async () => {
                const yes = t("workbench.maintenance.lock");
                if (await ask(t("workbench.maintenance.lock.ask"), { yes, danger: true }))
                  await run(t("workbench.maintenance.locked"), "on", { ...input(), lockNow: true });
              }}
            >
              {t("workbench.maintenance.lock")}
            </Button>
            <p className="ba-maintenance__quiet">{t("workbench.maintenance.lock.hint")}</p>
          </div>
        )}
        {said && <Notice tone={said.tone}>{said.text}</Notice>}
      </section>
      {s.sessions && <SessionTable sessions={s.sessions} texts={texts} time={time} />}
    </div>
  );
}

function SessionTable({
  sessions,
  texts,
  time,
}: {
  readonly sessions: readonly MaintenanceSession[];
  readonly texts: Texts;
  readonly time: (moment: string) => string;
}) {
  const t = texts.t;
  const device = (userAgent: string) => {
    const { browser, system } = deviceName(userAgent);
    if (browser && system) return t("workbench.maintenance.sessions.on", { browser, system });
    return browser || system || t("workbench.maintenance.sessions.unknown");
  };
  return (
    <section>
      <SectionTitle id="maintenance-sessions">{t("workbench.maintenance.sessions")}</SectionTitle>
      {sessions.length === 0 ? (
        <p className="ba-maintenance__quiet">{t("workbench.maintenance.sessions.none")}</p>
      ) : (
        // Scrolls on narrow screens, reachable with the keyboard.
        <div
          className="ba-maintenance__scroll"
          tabIndex={0}
          role="region"
          aria-labelledby="maintenance-sessions"
        >
          <table className="ba-maintenance__table">
            <thead>
              <tr>
                <th>{t("workbench.maintenance.sessions.person")}</th>
                <th>{t("workbench.maintenance.sessions.device")}</th>
                <th>{t("workbench.maintenance.sessions.last")}</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((x) => (
                <tr key={x.id}>
                  <td>
                    {x.name}{" "}
                    {x.admin && <Tag small>{t("workbench.maintenance.sessions.admin")}</Tag>}{" "}
                    {x.current && (
                      <Tag small tone="good">
                        {t("workbench.maintenance.sessions.this")}
                      </Tag>
                    )}
                  </td>
                  <td title={x.userAgent}>
                    {device(x.userAgent)}
                    {x.address && <span className="ba-maintenance__quiet"> · {x.address}</span>}
                  </td>
                  <td>{time(x.lastUsed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
