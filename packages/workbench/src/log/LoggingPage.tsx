import { useCallback, useEffect, useState } from "react";
import {
  Button,
  ButtonRow,
  CheckField,
  Field,
  FieldGroup,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  Section,
  useDraft,
  useSections,
} from "@basis-app/ui";
import { bytes } from "../calls/calls.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";
import { PageHead } from "../web/PageHead.js";
import { keepText } from "./LogPage.js";
import {
  isHost,
  isPort,
  LOG_FROM,
  LOG_MB_MAX,
  LOG_MB_MIN,
  LOG_SERVER_PORTS,
  LOG_SERVER_WAYS,
  type LogServerTarget,
  type LogServerWay,
  type LogSettings,
  type LogSettingsAnswer,
  type LogTrouble,
} from "./settings.js";

/**
 * Workbench → Settings → Logging (`LOGGING_AREA`): how much the app writes into its log, where the log lies and for
 * how long, and the log server it is sent to. The log itself is read under Maintenance, Log.
 */

/** Times to keep, in hours. */
const KEEP = [1, 6, 24, 3 * 24, 7 * 24, 30 * 24, 90 * 24] as const;
const SECTIONS = ["what", "where", "server"] as const;
type SectionId = (typeof SECTIONS)[number];

export interface LoggingPageProps {
  readonly texts: Texts;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
  readonly narrow?: boolean;
  /** The area with the log itself, for people who may read it. */
  readonly logHref?: string;
}

export function LoggingPage({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  narrow = false,
  logHref,
}: LoggingPageProps) {
  const t = texts.t;
  const url = `${api.replace(/\/$/u, "")}/log/settings`;
  const barTexts = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const [answer, setAnswer] = useState<LogSettingsAnswer | null>(null);
  const [edits, setEdits] = useState<Partial<LogSettings>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [said, setSaid] = useState<"saved" | "save-failed" | null>(null);
  const [tested, setTested] = useState<{ sent: boolean; trouble?: LogTrouble } | null>(null);
  const sections = useSections<SectionId>(SECTIONS, ["what", "where"], {
    idOf: (key) => `ba-logging-${key}`,
  });

  const send = useCallback(
    async (path: string, method: string, body?: unknown): Promise<unknown> => {
      const response = await fetcher(`${url}${path}`, {
        method,
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new Error(String(response.status));
      return response.json();
    },
    [fetcher, url],
  );
  useEffect(() => {
    void send("", "GET")
      .then((a) => {
        setAnswer(a as LogSettingsAnswer);
        setFailed(false);
      })
      .catch(() => {
        setFailed(true);
      });
  }, [send]);

  const saved = answer?.settings ?? null;
  const current = saved && { ...saved, ...edits };
  const draft = useDraft(saved, current, {
    reset: () => {
      setEdits({});
      setSaid(null);
      setTested(null);
    },
    texts: barTexts,
  });

  const head = (
    <PageHead
      title={t("workbench.area.logging.name")}
      over={t("workbench.group.settings")}
      texts={texts}
      narrow={narrow}
    >
      {t("workbench.logging.lead")}
    </PageHead>
  );
  if (!answer || !current)
    return (
      <div className="ba-logging">
        {head}
        {failed ? (
          <Notice tone="bad">{t("workbench.logging.failed")}</Notice>
        ) : (
          <p className="ba-log__quiet">{t("workbench.logging.loading")}</p>
        )}
      </div>
    );

  const set = (patch: Partial<LogSettings>) => {
    setEdits({ ...edits, ...patch });
    setSaid(null);
  };
  const { server } = current;
  const setServer = (patch: Partial<LogServerTarget>) => {
    set({ server: { ...server, ...patch } });
    setTested(null);
  };
  const setWay = (way: LogServerWay) => {
    // The port follows as long as it is the usual one.
    const usual = server.port === LOG_SERVER_PORTS[server.way];
    setServer({ way, ...(usual ? { port: LOG_SERVER_PORTS[way] } : {}) });
  };
  const onDisk = current.storage === "disk" && answer.disk;
  const mbWrong = !(
    Number.isInteger(current.maxMB) &&
    current.maxMB >= LOG_MB_MIN &&
    current.maxMB <= LOG_MB_MAX
  );
  const hostWrong = server.on && !isHost(server.host);
  const portWrong = server.on && !isPort(server.port);
  const invalid = mbWrong || hostWrong || portWrong;

  const save = async () => {
    setBusy("save");
    setSaid(null);
    try {
      setAnswer((await send("", "PUT", edits)) as LogSettingsAnswer);
      setEdits({});
      setSaid("saved");
    } catch {
      setSaid("save-failed");
    } finally {
      setBusy(null);
    }
  };
  const test = async () => {
    setBusy("test");
    setTested(null);
    try {
      setTested((await send("/test", "POST", { server })) as { sent: boolean });
    } catch {
      setTested({ sent: false });
    } finally {
      setBusy(null);
    }
  };

  const number = (n: number) => n.toLocaleString(texts.language);
  const trouble = (x: LogTrouble) => t(`workbench.logging.trouble.${x.problem}`, { code: x.code });
  // A level of `LOG_LEVEL` that is not offered stays visible.
  const levels = [...new Set([current.level, saved.level, ...LOG_FROM])].sort(
    (a, b) => LOG_FROM.indexOf(a as never) - LOG_FROM.indexOf(b as never),
  );
  const kept =
    answer.kept.bytes === null
      ? t("workbench.logging.kept", { count: answer.kept.count, n: number(answer.kept.count) })
      : t("workbench.logging.kept-size", {
          count: answer.kept.count,
          n: number(answer.kept.count),
          size: bytes(answer.kept.bytes, texts.language),
        });
  const summary: Record<SectionId, string> = {
    what: t(`workbench.logging.level.${current.level}`),
    where: [
      t(`workbench.logging.${onDisk ? "disk" : "memory"}`),
      keepText(texts, current.keepHours),
      ...(onDisk ? [t("workbench.logging.at-most", { size: `${number(current.maxMB)} MB` })] : []),
    ].join(" · "),
    server: server.on ? `${server.host}:${String(server.port)}` : t("workbench.logging.server.off"),
  };
  const section = (id: SectionId) => ({
    id,
    state: sections,
    title: t(`workbench.logging.${id}`),
    summary: summary[id],
  });

  return (
    <div className="ba-logging">
      {head}
      {answer.diskTrouble && (
        <Notice tone="bad">
          {t("workbench.logging.disk.trouble")} {trouble(answer.diskTrouble)}
        </Notice>
      )}
      {answer.serverTrouble && (
        <Notice tone="warn">
          {t("workbench.logging.server.trouble")} {trouble(answer.serverTrouble)}
        </Notice>
      )}
      <form
        noValidate
        onKeyDown={draft.onKeyDown}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && draft.changed && !invalid) void save();
        }}
      >
        <Section {...section("what")}>
          <div className="ba-logging__body">
            <FieldGroup className="ba-logging__lines" label={t("workbench.logging.level")}>
              {levels.map((level) => (
                <CheckField
                  key={level}
                  label={t(`workbench.logging.level.${level}`)}
                  {...(texts.has(`workbench.logging.level.${level}.hint`)
                    ? { hint: t(`workbench.logging.level.${level}.hint`) }
                    : {})}
                >
                  <input
                    type="radio"
                    name="ba-logging-level"
                    checked={current.level === level}
                    onChange={() => set({ level })}
                  />
                </CheckField>
              ))}
            </FieldGroup>
            <p className="ba-log__quiet">
              {t("workbench.logging.debug-hint")}{" "}
              {logHref && <a href={logHref}>{t("workbench.logging.open-log")}</a>}
            </p>
          </div>
        </Section>

        <Section {...section("where")} marked={mbWrong}>
          <div className="ba-logging__body">
            <FieldGroup className="ba-logging__lines" label={t("workbench.logging.storage")}>
              {(["memory", "disk"] as const).map((where) => (
                <CheckField
                  key={where}
                  label={t(`workbench.logging.${where}`)}
                  hint={t(
                    where === "disk" && !answer.disk
                      ? "workbench.logging.disk.missing"
                      : `workbench.logging.${where}.hint`,
                    { max: number(answer.maxEntries) },
                  )}
                >
                  <input
                    type="radio"
                    name="ba-logging-storage"
                    checked={onDisk === (where === "disk")}
                    disabled={where === "disk" && !answer.disk}
                    onChange={() => set({ storage: where })}
                  />
                </CheckField>
              ))}
            </FieldGroup>
            <div className="ba-logging__fields">
              <Field label={t("workbench.logging.keep-for")}>
                <select
                  value={current.keepHours}
                  onChange={(e) => set({ keepHours: Number(e.currentTarget.value) })}
                >
                  {[...new Set([...KEEP, current.keepHours])]
                    .sort((a, b) => a - b)
                    .map((hours) => (
                      <option key={hours} value={hours}>
                        {keepText(texts, hours)}
                      </option>
                    ))}
                </select>
              </Field>
              {onDisk && (
                <Field
                  label={t("workbench.logging.max-mb")}
                  hint={t("workbench.logging.max-mb.hint")}
                  error={
                    mbWrong &&
                    t("workbench.logging.max-mb.wrong", { min: LOG_MB_MIN, max: LOG_MB_MAX })
                  }
                >
                  <input
                    type="number"
                    min={LOG_MB_MIN}
                    max={LOG_MB_MAX}
                    value={current.maxMB || ""}
                    onChange={(e) => set({ maxMB: Number(e.currentTarget.value) })}
                  />
                </Field>
              )}
            </div>
            <p className="ba-log__quiet">
              {kept} {t("workbench.logging.container")}
            </p>
          </div>
        </Section>

        <Section
          {...section("server")}
          description={t("workbench.logging.server.description")}
          marked={hostWrong || portWrong}
        >
          <div className="ba-logging__body">
            <CheckField label={t("workbench.logging.server.on")}>
              <input
                type="checkbox"
                checked={server.on}
                onChange={(e) => setServer({ on: e.currentTarget.checked })}
              />
            </CheckField>
            {server.on && (
              <>
                <div className="ba-logging__fields">
                  <Field
                    label={t("workbench.logging.server.host")}
                    hint={t("workbench.logging.server.host.hint")}
                    // An empty field only keeps "Save" away; it is not marked before anything was typed.
                    error={
                      hostWrong && server.host !== "" && t("workbench.logging.server.host.wrong")
                    }
                  >
                    <input
                      type="text"
                      autoCapitalize="none"
                      autoComplete="off"
                      spellCheck={false}
                      value={server.host}
                      onChange={(e) => setServer({ host: e.currentTarget.value.trim() })}
                    />
                  </Field>
                  <Field label={t("workbench.logging.server.way")}>
                    <select
                      value={server.way}
                      onChange={(e) => setWay(e.currentTarget.value as LogServerWay)}
                    >
                      {LOG_SERVER_WAYS.map((way) => (
                        <option key={way} value={way}>
                          {t(`workbench.logging.server.way.${way}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label={t("workbench.logging.server.port")}
                    error={portWrong && t("workbench.logging.server.port.wrong")}
                  >
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={server.port || ""}
                      onChange={(e) => setServer({ port: Number(e.currentTarget.value) })}
                    />
                  </Field>
                </div>
                {server.way !== "tls" && (
                  <p className="ba-log__quiet">{t("workbench.logging.server.plain")}</p>
                )}
                {answer.unsent > 0 && (
                  <p className="ba-log__quiet">
                    {t("workbench.logging.server.unsent", { count: answer.unsent })}
                  </p>
                )}
                <ButtonRow>
                  <Button
                    busy={busy === "test"}
                    disabled={hostWrong || portWrong}
                    onClick={() => void test()}
                  >
                    {t("workbench.logging.server.test")}
                  </Button>
                </ButtonRow>
                {tested && (
                  <Notice tone={tested.sent ? "good" : "bad"}>
                    {tested.sent
                      ? t(
                          server.way === "udp"
                            ? "workbench.logging.server.test.sent-udp"
                            : "workbench.logging.server.test.sent",
                        )
                      : t("workbench.logging.server.test.failed")}{" "}
                    {tested.trouble && trouble(tested.trouble)}
                  </Notice>
                )}
              </>
            )}
          </div>
        </Section>

        <SaveBar
          draft={draft}
          busy={busy === "save"}
          invalid={invalid}
          texts={barTexts}
          {...(said && {
            message: {
              tone: said === "saved" ? "good" : "bad",
              text: t(`workbench.logging.${said}`),
            },
          })}
        />
      </form>
    </div>
  );
}
