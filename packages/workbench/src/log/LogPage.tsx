import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Button,
  ButtonRow,
  Facts,
  LiveSwitch,
  LogFilter,
  LogLine,
  LogLines,
  LogSelect,
  Notice,
  SearchField,
  Tag,
  useLive,
  type LogTone,
  type Tone,
  ListHead,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import {
  entriesText,
  entryId,
  entryTitle,
  line,
  type DebugState,
  type Level,
  type LogAnswer,
  type LogEntry,
} from "./log.js";
import type { AuditLine } from "./server.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Maintenance and troubleshooting → Log (#68). After Ablago (motom001/dms), path
 * web/src/werkbank/Protokoll.tsx: in the middle the entries (newest on top, filters, live), on
 * the right the chosen entry, or the debug mode and the audit log when none is chosen.
 *
 * `useLog` holds the state; the app calls it once and gives it to `LogList` and `LogDetail`.
 */
const SHOWN_MAX = 2000;
const LIVE_MS = 2000;
/** How many older entries one click brings. */
const OLDER = 500;

const FILTER_LEVELS: readonly Level[] = ["trace", "debug", "info", "warn", "error"];
const LEVEL_TONE: Partial<Record<Level, Tone>> = {
  info: "info",
  warn: "warn",
  error: "bad",
  fatal: "bad",
};
const LEVEL_EDGE: Partial<Record<Level, LogTone>> = { warn: "warn", error: "bad", fatal: "bad" };

export interface LogFilterState {
  readonly level: Level;
  readonly module: string;
  readonly account: string;
  readonly request: string;
  readonly search: string;
}

const call = (fetcher: typeof fetch, url: string, init?: RequestInit) =>
  fetcher(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });

export interface UseLogOptions {
  readonly api?: string;
  readonly fetcher?: typeof fetch;
  /** Loads only while the log is open. */
  readonly visible?: boolean;
  /** Polling while live; default 2 s. */
  readonly every?: number;
}

export function useLog({
  api = "/api/workbench",
  fetcher = browserFetch,
  visible = true,
  every = LIVE_MS,
}: UseLogOptions = {}) {
  const [filter, setFilter] = useState<LogFilterState>({
    level: "debug",
    module: "",
    account: "",
    request: "",
    search: "",
  });
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [answer, setAnswer] = useState<Omit<LogAnswer, "entries"> | null>(null);
  const [live, setLive] = useState(true);
  const [failed, setFailed] = useState(false);
  /** May there be older entries than those shown? */
  const [more, setMore] = useState(false);
  const last = useRef<number | string>(0);
  /** The language the entries are shown in, told by `LogList`; the search looks at them as shown. */
  const [language, setLanguage] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(filter.search.trim());
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [filter.search]);
  const searchLanguage = search ? language : "";
  const query = useMemo(() => {
    const q = new URLSearchParams({ level: filter.level });
    if (filter.module) q.set("module", filter.module);
    if (filter.account) q.set("account", filter.account);
    if (filter.request) q.set("request", filter.request);
    if (search) {
      q.set("search", search);
      if (searchLanguage) q.set("language", searchLanguage);
    }
    return q;
  }, [filter.level, filter.module, filter.account, filter.request, search, searchLanguage]);

  const load = useCallback(
    async (onlyNew: boolean) => {
      try {
        const q = new URLSearchParams(query);
        q.set("max", String(onlyNew ? 500 : SHOWN_MAX));
        if (onlyNew) q.set("since", String(last.current));
        const response = await call(fetcher, `${api}/log?${q.toString()}`);
        if (!response.ok) throw new Error(String(response.status));
        const { entries: fresh, ...rest } = (await response.json()) as LogAnswer;
        last.current = rest.last;
        setAnswer(rest);
        setFailed(false);
        if (!onlyNew) setMore(fresh.length >= SHOWN_MAX);
        // Older entries that were asked for stay.
        setEntries((old) =>
          onlyNew ? [...fresh, ...old].slice(0, Math.max(SHOWN_MAX, old.length)) : [...fresh],
        );
      } catch {
        setFailed(true);
      }
    },
    [api, fetcher, query],
  );
  useEffect(() => {
    if (visible) void load(false);
  }, [load, visible]);
  const oldest = entries.at(-1)?.at;
  const older = useCallback(async () => {
    if (!oldest) return;
    try {
      const q = new URLSearchParams(query);
      q.set("max", String(OLDER));
      q.set("until", oldest);
      const response = await call(fetcher, `${api}/log?${q.toString()}`);
      if (!response.ok) throw new Error(String(response.status));
      const { entries: found } = (await response.json()) as LogAnswer;
      setFailed(false);
      setMore(found.length >= OLDER);
      setEntries((old) => {
        const known = new Set(old.map(entryId));
        return [...old, ...found.filter((e) => !known.has(entryId(e)))];
      });
    } catch {
      setFailed(true);
    }
  }, [api, fetcher, query, oldest]);
  useLive(() => load(true), { on: live, visible, every });

  const setDebug = useCallback(
    async (on: boolean) => {
      const response = await call(fetcher, `${api}/log/debug`, {
        method: "PUT",
        body: JSON.stringify({ on }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const debug = (await response.json()) as DebugState;
      setAnswer((old) => (old ? { ...old, debug } : old));
      return debug;
    },
    [api, fetcher],
  );

  return {
    filter,
    setFilter,
    entries,
    answer,
    live,
    setLive,
    setLanguage,
    failed,
    reload: () => load(false),
    more,
    older,
    setDebug,
    api,
    fetcher,
  };
}
export type LogView = ReturnType<typeof useLog>;

/** "24 hours", "7 days". */
export const keepText = (texts: Texts, hours: number) =>
  hours % 24 === 0 && hours > 24
    ? texts.t("workbench.logging.days", { count: hours / 24 })
    : texts.t("workbench.logging.hours", { count: hours });

const dateTime = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language, { dateStyle: "medium", timeStyle: "medium" });

/** Readable name of a module; unknown ones stay as they are. */
export const moduleName = (texts: Texts, module: string) =>
  texts.has(`workbench.log.module.${module}`) ? texts.t(`workbench.log.module.${module}`) : module;

const levelName = (texts: Texts, level: Level) => texts.t(`workbench.log.level.${level}`);

export interface LogListProps {
  readonly log: LogView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (id: string) => string;
  /** Names for accounts in the filter, e.g. "package:demo-weather" → "Demo weather (package)". */
  readonly nameOf?: (account: string) => string;
}

export function LogList({ log, texts, current, hrefOf, nameOf = (a) => a }: LogListProps) {
  const t = texts.t;
  const f = log.filter;
  const { setLanguage } = log;
  useEffect(() => {
    setLanguage(texts.language);
  }, [setLanguage, texts.language]);
  const set = (x: Partial<LogFilterState>) => {
    log.setFilter({ ...f, ...x });
  };
  const accounts = useMemo(() => {
    const all = new Set(log.answer?.accounts ?? []);
    for (const e of log.entries) if (e.account) all.add(e.account);
    if (f.account) all.add(f.account);
    return [...all].sort();
  }, [log.answer, log.entries, f.account]);
  const perModule = log.answer?.perModule ?? {};
  // The counts cover what is in memory; on the disk there may be more.
  const counted =
    Object.values(perModule).reduce((sum, n) => sum + n, 0) >= (log.answer?.kept ?? 0);
  return (
    <div className="ba-log-list">
      <ListHead title={t("workbench.log.title")} />
      <p className="ba-log__quiet">
        {log.answer &&
          t("workbench.log.kept", {
            count: log.answer.kept,
            n: log.answer.kept.toLocaleString(texts.language),
            time: keepText(texts, log.answer.keep?.hours ?? 24),
          })}
      </p>
      <LogFilter label={t("workbench.log.filter")}>
        <LogSelect
          label={t("workbench.log.level")}
          value={f.level}
          onChange={(level) => {
            set({ level: level as Level });
          }}
        >
          {FILTER_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`workbench.log.from.${level}`)}
            </option>
          ))}
        </LogSelect>
        <LogSelect
          label={t("workbench.log.module")}
          value={f.module}
          onChange={(module) => {
            set({ module });
          }}
        >
          <option value="">{t("workbench.log.all-modules")}</option>
          {(log.answer?.modules ?? []).map((m) => (
            <option key={m} value={m}>
              {moduleName(texts, m)}
              {perModule[m] || !counted ? "" : ` ${t("workbench.log.module.empty")}`}
            </option>
          ))}
        </LogSelect>
        <LogSelect
          label={t("workbench.log.account")}
          value={f.account}
          onChange={(account) => {
            set({ account });
          }}
        >
          <option value="">{t("workbench.log.all-accounts")}</option>
          {accounts.map((a) => (
            <option key={a} value={a}>
              {nameOf(a)}
            </option>
          ))}
        </LogSelect>
        <SearchField
          label={t("workbench.log.search-placeholder")}
          clearText={t("workbench.search.clear")}
          value={f.search}
          onChange={(search) => {
            set({ search });
          }}
        />
        <LiveSwitch label={t("workbench.log.live")} on={log.live} onChange={log.setLive} />
      </LogFilter>
      {f.request && (
        <Notice tone="info">
          {t("workbench.log.only-request", { request: f.request })}{" "}
          <Button
            kind="link"
            small
            onClick={() => {
              set({ request: "" });
            }}
          >
            {t("workbench.log.show-all")}
          </Button>
        </Notice>
      )}
      {log.failed && <Notice tone="bad">{t("workbench.log.failed")}</Notice>}
      {log.answer && log.entries.length === 0 && (
        <p className="ba-log__quiet">
          {t(
            f.module || f.account || f.search
              ? "workbench.log.none-filtered"
              : "workbench.log.none",
          )}
        </p>
      )}
      {log.entries.length > 0 && (
        <LogLines label={t("workbench.log.title")}>
          {log.entries.map((e) => {
            const id = entryId(e);
            return (
              <LogLine
                key={id}
                href={hrefOf(id)}
                current={id === current}
                at={e.at}
                language={texts.language}
                tone={LEVEL_EDGE[e.level]}
                tag={
                  <Tag tone={LEVEL_TONE[e.level] ?? "muted"} small>
                    {levelName(texts, e.level)}
                  </Tag>
                }
                source={[
                  moduleName(texts, e.module),
                  ...(e.process === undefined
                    ? []
                    : [t("workbench.log.process", { nr: e.process })]),
                ].join(" · ")}
                title={entryTitle(e, texts)}
                {...(e.account ? { sub: nameOf(e.account) } : {})}
              />
            );
          })}
        </LogLines>
      )}
      {log.more && (
        <ButtonRow>
          <Button small onClick={() => void log.older()}>
            {t("workbench.log.older")}
          </Button>
        </ButtonRow>
      )}
    </div>
  );
}

export interface LogDetailProps {
  readonly log: LogView;
  readonly texts: Texts;
  /** The chosen entry; without it the debug mode and the audit log. */
  readonly id?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Shows the audit log of who did what (#27); the server needs `audit`. */
  readonly audit?: boolean;
  /** The area "Logging" (`LOGGING_AREA`), for people who may manage it. */
  readonly settingsHref?: string;
  readonly nameOf?: (account: string) => string;
  /** For tests: the clipboard. */
  readonly clipboard?: { writeText(text: string): Promise<void> };
}

export function LogDetail({
  log,
  texts,
  id,
  help,
  narrow = false,
  audit = false,
  settingsHref,
  nameOf = (a) => a,
  clipboard,
}: LogDetailProps) {
  const t = texts.t;
  const lang = texts.language;
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const copy = async (text: string) => {
    try {
      await (clipboard ?? navigator.clipboard).writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };
  const copyNote = copied && (
    <Notice tone={copied === "ok" ? "good" : "warn"}>
      {t(copied === "ok" ? "workbench.log.copied" : "workbench.log.copy-failed")}
    </Notice>
  );
  const head = (title: string, children?: ReactNode) => (
    <PageHead
      title={title}
      over={t("workbench.log.title")}
      {...(help ? { help } : {})}
      narrow={narrow}
      texts={texts}
    >
      {children}
    </PageHead>
  );

  if (id) {
    const e = log.entries.find((x) => entryId(x) === id);
    if (!e) return <Notice tone="warn">{t("workbench.log.not-found")}</Notice>;
    return (
      <div className="ba-wb-page ba-log">
        {head(entryTitle(e, texts))}
        <Facts
          rows={[
            { label: t("workbench.log.time"), value: dateTime(e.at, lang) },
            {
              label: t("workbench.log.level"),
              value: (
                <Tag tone={LEVEL_TONE[e.level] ?? "muted"} small>
                  {levelName(texts, e.level)}
                </Tag>
              ),
            },
            {
              label: t("workbench.log.module"),
              value: `${moduleName(texts, e.module)} (${e.module})`,
            },
            ...(e.process === undefined
              ? []
              : [
                  {
                    label: t("workbench.log.process-title"),
                    value: t("workbench.log.process", { nr: e.process }),
                  },
                ]),
            ...(e.account ? [{ label: t("workbench.log.account"), value: nameOf(e.account) }] : []),
            ...(e.request
              ? [{ label: t("workbench.log.request"), value: <code>{e.request}</code> }]
              : []),
          ]}
        />
        {e.details && (
          <>
            <h3 className="ba-log__h">{t("workbench.log.details")}</h3>
            <pre className="ba-log__pre">{JSON.stringify(e.details, null, 2)}</pre>
          </>
        )}
        {copyNote}
        <ButtonRow>
          <Button onClick={() => void copy(line(e))}>{t("workbench.log.copy-entry")}</Button>
          {e.request && (
            <Button
              onClick={() => {
                log.setFilter({ ...log.filter, request: e.request ?? "" });
              }}
            >
              {t("workbench.log.follow-request")}
            </Button>
          )}
        </ButtonRow>
      </div>
    );
  }

  return (
    <div className="ba-wb-page ba-log">
      {head(t("workbench.log.title"), <p>{t("workbench.log.lead")}</p>)}
      {settingsHref && (
        <p className="ba-log__quiet">
          <a href={settingsHref}>{t("workbench.log.settings")}</a>
        </p>
      )}
      <DebugPanel log={log} texts={texts} />
      <h3 className="ba-log__h">{t("workbench.log.support")}</h3>
      <p className="ba-log__quiet">{t("workbench.log.support-text")}</p>
      {copyNote}
      <ButtonRow>
        <Button
          disabled={log.entries.length === 0}
          onClick={() => void copy(entriesText(log.entries))}
        >
          {t("workbench.log.copy-shown", { count: log.entries.length })}
        </Button>
      </ButtonRow>
      {audit && <AuditPanel log={log} texts={texts} nameOf={nameOf} />}
    </div>
  );
}

function DebugPanel({ log, texts }: { readonly log: LogView; readonly texts: Texts }) {
  const t = texts.t;
  const d = log.answer?.debug;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const turn = async (on: boolean) => {
    setBusy(true);
    try {
      await log.setDebug(on);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ba-log__debug">
      <h3 className="ba-log__h">{t("workbench.log.debug")}</h3>
      {d?.on ? (
        <Notice tone="warn">
          {t("workbench.log.debug-on", {
            until: new Date(d.until ?? Date.now()).toLocaleString(texts.language, {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}{" "}
          {t(
            d.source === "variable"
              ? "workbench.log.debug-from-variable"
              : "workbench.log.debug-from-workbench",
            { by: d.by ?? "?" },
          )}
        </Notice>
      ) : (
        <p className="ba-log__quiet">
          {t("workbench.log.debug-off", { level: levelName(texts, d?.base ?? "info") })}
        </p>
      )}
      {!d?.on && d?.variableEnded && (
        <Notice tone="info">{t("workbench.log.debug-variable-ended")}</Notice>
      )}
      <p className="ba-log__quiet">{t("workbench.log.debug-text")}</p>
      {failed && <Notice tone="bad">{t("workbench.log.failed")}</Notice>}
      <ButtonRow>
        {d?.on ? (
          <>
            <Button busy={busy} onClick={() => void turn(true)}>
              {t("workbench.log.debug-renew")}
            </Button>
            <Button busy={busy} onClick={() => void turn(false)}>
              {t("workbench.log.debug-stop")}
            </Button>
          </>
        ) : (
          <Button kind="primary" busy={busy} onClick={() => void turn(true)}>
            {t("workbench.log.debug-start")}
          </Button>
        )}
      </ButtonRow>
    </section>
  );
}

function AuditPanel({
  log,
  texts,
  nameOf,
}: {
  readonly log: LogView;
  readonly texts: Texts;
  readonly nameOf: (account: string) => string;
}) {
  const t = texts.t;
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<readonly AuditLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || lines) return;
    void call(log.fetcher, `${log.api}/log/audit?limit=200`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setLines((await r.json()) as AuditLine[]);
      })
      .catch(() => {
        setFailed(true);
      });
  }, [open, lines, log.api, log.fetcher]);
  return (
    <section className="ba-log__audit">
      <h3 className="ba-log__h">{t("workbench.log.audit")}</h3>
      <p className="ba-log__quiet">{t("workbench.log.audit-text")}</p>
      {!open ? (
        <ButtonRow>
          <Button
            onClick={() => {
              setOpen(true);
            }}
          >
            {t("workbench.log.audit-open")}
          </Button>
        </ButtonRow>
      ) : failed ? (
        <Notice tone="bad">{t("workbench.log.failed")}</Notice>
      ) : !lines ? null : lines.length === 0 ? (
        <p className="ba-log__quiet">{t("workbench.log.audit-none")}</p>
      ) : (
        <div className="ba-log__table">
          <table>
            <thead>
              <tr>
                <th>{t("workbench.log.time")}</th>
                <th>{t("workbench.log.audit-who")}</th>
                <th>{t("workbench.log.audit-what")}</th>
                <th>{t("workbench.log.audit-result")}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((x) => (
                <tr key={x.seq}>
                  <td>{dateTime(new Date(x.at).toISOString(), texts.language)}</td>
                  <td>{x.actor ? nameOf(x.actor) : "–"}</td>
                  <td>
                    <code>{x.action}</code>
                    {x.target ? ` · ${x.target}` : ""}
                  </td>
                  <td>{x.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
