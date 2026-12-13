import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, ButtonRow, Facts, Notice, SectionTitle, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { bytes } from "../health/HealthPage.js";
import {
  busy,
  otherKey,
  REASON_MAX,
  startOf,
  type BackupAnswer,
  type BackupComparison,
  type BackupEntry,
  type BackupErrorAnswer,
  type BackupPlan,
  type RestoreRun,
  type ServerMessage,
  type TestLight,
  type TestPlan,
} from "./backup.js";

/**
 * Workbench → Keep data safe → Backup (#200). From Ablago (motom001/dms), paths
 * web/src/werkbank/Sicherung.tsx, SicherungListe.tsx, SicherungWozu.tsx, Wiederherstellung.tsx and
 * sicherung/ (all), on the routes of `@basis-app/server`'s backup (#33): back up now with "What
 * for?", upload a downloaded backup (#204), the list with download, check, restore and delete
 * (several at once), the test restore with its traffic light, schedule and retention, storage and
 * location. While a backup, check, test or restore runs, the page follows it every second.
 */
export interface BackupPageProps {
  readonly texts: Texts;
  /** Start of the backup routes; default "/api/backup". */
  readonly api?: string;
  /** Link to the page in the manual (#53). */
  readonly help?: string;
  readonly narrow?: boolean;
  /** Where the emergency sheet is downloaded (the encryption page); without it no link. */
  readonly emergencySheetHref?: string;
  /** Tests and demos pass their own; default `fetch`. */
  readonly fetcher?: typeof fetch;
  /** Follow a running backup every … ms; default 1000. */
  readonly every?: number;
  /** What the app's backup holds, in its own words; shown under the lead. */
  readonly children?: ReactNode;
}

type Say = { readonly tone: "good" | "bad"; readonly text: string } | null;

const LIGHT_TONE: Record<TestLight, "good" | "warn" | "bad"> = {
  green: "good",
  yellow: "warn",
  red: "bad",
};

const call = (fetcher: typeof fetch, url: string, method = "GET", body?: unknown) =>
  fetcher(url, {
    method,
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** The text of a server message; falls back to its key. */
const said = (m: ServerMessage | undefined) => m?.text ?? m?.key ?? "";

async function errorOf(response: Response, texts: Texts): Promise<BackupErrorAnswer> {
  try {
    const body = (await response.json()) as Partial<BackupErrorAnswer>;
    if (body.error) return body as BackupErrorAnswer;
  } catch {
    /* below */
  }
  return { error: { key: "failed", text: texts.t("workbench.backup.failed") } };
}

export function BackupPage({
  texts,
  api = "/api/backup",
  help,
  narrow = false,
  emergencySheetHref,
  fetcher = (...a) => fetch(...a),
  every = 1000,
  children,
}: BackupPageProps) {
  const base = api.replace(/\/$/u, "");
  const [state, setState] = useState<BackupAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const response = await call(fetcher, base);
      if (!response.ok) throw new Error(String(response.status));
      setState((await response.json()) as BackupAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [base, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);
  const running = state ? busy(state) : false;
  useEffect(() => {
    if (!running || !every) return;
    const timer = setInterval(() => void load(), every);
    return () => {
      clearInterval(timer);
    };
  }, [running, every, load]);
  const t = texts.t;
  const shared = { texts, fetcher, base, reload: load };

  return (
    <div className="ba-wb-page ba-backup">
      <PageHead
        title={t("workbench.backup.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{t("workbench.backup.lead")}</p>
        {children}
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.backup.failed")}</Notice>}
      {!state && !failed && <p className="ba-backup__quiet">{t("workbench.backup.loading")}</p>}
      {state && (
        <>
          <Notices state={state} texts={texts} emergencySheetHref={emergencySheetHref} />
          <NowPart state={state} {...shared} />
          {state.restore && state.restore.kind === "restore" && (
            <RestoreProgress run={state.restore} {...shared} />
          )}
          <ListPart
            state={state}
            {...shared}
            restoring={restoring}
            onRestore={(name) => {
              setRestoring(name);
            }}
          />
          {restoring && !running && (
            <RestorePart
              name={restoring}
              {...shared}
              close={() => {
                setRestoring(null);
              }}
            />
          )}
          <TestPart state={state} {...shared} />
          <PlanPart
            key={JSON.stringify(state.plan)}
            state={state}
            {...shared}
            emergencySheetHref={emergencySheetHref}
          />
          <StoragePart state={state} texts={texts} />
        </>
      )}
    </div>
  );
}

interface Shared {
  readonly texts: Texts;
  readonly fetcher: typeof fetch;
  readonly base: string;
  readonly reload: () => Promise<void>;
}

function when(iso: string | null | undefined, texts: Texts) {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(texts.language, { dateStyle: "medium", timeStyle: "short" });
}

function Notices({
  state,
  texts,
  emergencySheetHref,
}: {
  readonly state: BackupAnswer;
  readonly texts: Texts;
  readonly emergencySheetHref: string | undefined;
}) {
  const t = texts.t;
  const { status, storage } = state;
  const sheet = emergencySheetHref ? (
    <a className="ba-backup__link" href={emergencySheetHref}>
      {t("workbench.backup.notice.sheet-link")}
    </a>
  ) : null;
  return (
    <>
      {!status.key && <Notice tone="bad">{t("workbench.backup.notice.no-key")}</Notice>}
      {status.failure && (
        <Notice tone="bad">
          {t("workbench.backup.notice.failed-at", {
            time: when(status.failure.at, texts),
            reason: said(status.failure.reason),
          })}
        </Notice>
      )}
      {!status.failure && status.tooOld && (
        <Notice tone="bad">{t("workbench.backup.notice.old")}</Notice>
      )}
      {status.key && !status.emergencySheet && (
        <Notice tone="warn">
          {t("workbench.backup.notice.sheet")} {sheet}
        </Notice>
      )}
      {storage.low && <Notice tone="warn">{t("workbench.backup.notice.space")}</Notice>}
      {status.location.sameDisk && (
        <Notice tone="info">{t("workbench.backup.notice.same-disk")}</Notice>
      )}
    </>
  );
}

/** Back up now (with "What for?") and upload a downloaded backup (#204). */
function NowPart({
  state,
  texts,
  fetcher,
  base,
  reload,
}: { readonly state: BackupAnswer } & Shared) {
  const t = texts.t;
  const lang = texts.language;
  const [reason, setReason] = useState("");
  const [say, setSay] = useState<Say>(null);
  const [sending, setSending] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const run = state.run;
  const running = run?.status === "running";
  const restoreRunning = state.restore?.status === "running";

  const now = async () => {
    setSay(null);
    const response = await call(fetcher, `${base}/now`, "POST", {
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
    if (!response.ok) {
      setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
      return;
    }
    setReason("");
    await reload();
  };

  const upload = async (chosen: File | undefined) => {
    if (!chosen) return;
    setSay(null);
    setSending(true);
    try {
      const response = await fetcher(`${base}/upload/${encodeURIComponent(chosen.name)}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/octet-stream" },
        body: chosen,
      });
      if (!response.ok) {
        setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
        return;
      }
      setSay({ tone: "good", text: t("workbench.backup.upload.done", { name: chosen.name }) });
      await reload();
    } finally {
      setSending(false);
      if (file.current) file.current.value = "";
    }
  };

  return (
    <section aria-labelledby="backup-now" id="now">
      <SectionTitle id="backup-now">{t("workbench.backup.now.title")}</SectionTitle>
      <p className="ba-backup__quiet">
        {state.status.last
          ? t("workbench.backup.now.last", {
              time: when(state.status.last.end, texts),
              kind: t(`workbench.backup.kind.${state.status.last.kind}`),
            })
          : t("workbench.backup.now.none")}
      </p>
      {running && run ? (
        <div className="ba-backup__progress">
          <p>
            <strong>{said(run.title)}</strong> – {said(run.step)}
          </p>
          <progress max={Math.max(run.total, run.bytes, 1)} value={run.bytes} />
          <p className="ba-backup__quiet">
            {t(run.total ? "workbench.backup.now.progress-of" : "workbench.backup.now.progress", {
              bytes: bytes(run.bytes, lang),
              total: bytes(run.total, lang),
              time: when(run.started, texts),
            })}
          </p>
        </div>
      ) : (
        <>
          <p className="ba-backup__quiet">{t("workbench.backup.now.lead")}</p>
          <label className="ba-backup__field">
            <span>
              {t("workbench.backup.reason")}{" "}
              <span className="ba-backup__quiet">{t("workbench.backup.optional")}</span>
            </span>
            <input
              value={reason}
              maxLength={REASON_MAX}
              placeholder={t("workbench.backup.reason.example")}
              onChange={(e) => {
                setReason(e.currentTarget.value);
              }}
            />
          </label>
          <ButtonRow>
            <Button
              kind="primary"
              disabled={!state.status.key || restoreRunning}
              onClick={() => void now()}
            >
              {t("workbench.backup.now.button")}
            </Button>
            <Button
              busy={sending}
              busyText={t("workbench.backup.upload.busy")}
              disabled={restoreRunning}
              onClick={() => file.current?.click()}
            >
              {t("workbench.backup.upload.button")}
            </Button>
            <input
              ref={file}
              className="ba-backup__file"
              type="file"
              accept=".backup"
              aria-label={t("workbench.backup.upload.button")}
              onChange={(e) => void upload(e.currentTarget.files?.[0])}
            />
          </ButtonRow>
          <p className="ba-backup__quiet">{t("workbench.backup.upload.lead")}</p>
          {run?.status === "failed" && (
            <Notice tone="bad">
              {t("workbench.backup.now.failed", {
                title: said(run.title),
                error: said(run.error),
              })}
            </Notice>
          )}
          {run?.status === "done" && (
            <Notice tone="good">
              {t("workbench.backup.now.done", {
                title: said(run.title),
                time: when(run.ended, texts),
              })}
            </Notice>
          )}
        </>
      )}
      {say && <Notice tone={say.tone}>{say.text}</Notice>}
    </section>
  );
}

function EntryTags({
  entry,
  state,
  texts,
}: {
  readonly entry: BackupEntry;
  readonly state: BackupAnswer;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const tags: ReactNode[] = [];
  if (!entry.metadata)
    tags.push(
      <Tag key="file" small tone="info" title={t("workbench.backup.list.only-file.help")}>
        {t("workbench.backup.list.only-file")}
      </Tag>,
    );
  if (otherKey(entry, state.status))
    tags.push(
      <Tag key="key" small tone="warn" title={t("workbench.backup.list.other-key.help")}>
        {t("workbench.backup.list.other-key")}
      </Tag>,
    );
  if (entry.check)
    tags.push(
      <Tag
        key="check"
        small
        tone={entry.check.ok ? "good" : "bad"}
        title={when(entry.check.at, texts)}
      >
        {t(entry.check.ok ? "workbench.backup.list.unchanged" : "workbench.backup.list.changed")}
      </Tag>,
    );
  if (entry.test)
    tags.push(
      <Tag key="test" small tone={entry.test.ok ? "good" : "bad"} title={entry.test.info}>
        {t(entry.test.ok ? "workbench.backup.list.test-ok" : "workbench.backup.list.test-failed")}
      </Tag>,
    );
  return <>{tags}</>;
}

/** The backups in the folder: download, check, restore, delete several at once. */
function ListPart({
  state,
  texts,
  fetcher,
  base,
  reload,
  restoring,
  onRestore,
}: {
  readonly state: BackupAnswer;
  readonly restoring: string | null;
  readonly onRestore: (name: string) => void;
} & Shared) {
  const t = texts.t;
  const lang = texts.language;
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const [say, setSay] = useState<Say>(null);
  const locked = busy(state);
  const names = new Set(state.list.map((e) => e.name));
  const selected = [...chosen].filter((n) => names.has(n));

  const remove = async () => {
    setSay(null);
    const response = await call(fetcher, `${base}/delete`, "POST", { names: selected });
    setAsking(false);
    if (!response.ok) {
      setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
      return;
    }
    const result = (await response.json()) as {
      deleted: string[];
      failed: Array<{ name: string; error: ServerMessage }>;
    };
    setChosen(new Set());
    setSay(
      result.failed.length
        ? {
            tone: "bad",
            text: t("workbench.backup.list.delete-partly", {
              count: result.deleted.length,
              failed: result.failed.map((f) => `${f.name}: ${said(f.error)}`).join("; "),
            }),
          }
        : {
            tone: "good",
            text: t("workbench.backup.list.deleted", { count: result.deleted.length }),
          },
    );
    await reload();
  };

  const check = async (name: string) => {
    setSay(null);
    const response = await call(fetcher, `${base}/${encodeURIComponent(name)}/check`, "POST");
    if (!response.ok) setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
    await reload();
  };

  return (
    <section aria-labelledby="backup-list" id="list">
      <SectionTitle id="backup-list">
        {t("workbench.backup.list.title")} <Tag small>{state.list.length}</Tag>
      </SectionTitle>
      {state.list.length === 0 ? (
        <p className="ba-backup__quiet">{t("workbench.backup.list.empty")}</p>
      ) : (
        <ul className="ba-backup__list">
          {state.list.map((entry) => {
            const m = entry.metadata;
            const id = `backup-${entry.name}`;
            return (
              <li key={entry.name} className={restoring === entry.name ? "is-chosen" : undefined}>
                <input
                  type="checkbox"
                  aria-labelledby={id}
                  checked={chosen.has(entry.name)}
                  disabled={locked}
                  onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.currentTarget.checked) next.add(entry.name);
                    else next.delete(entry.name);
                    setChosen(next);
                  }}
                />
                <div className="ba-backup__entry">
                  <div id={id}>
                    <strong>{when(startOf(entry), texts)}</strong>
                    {" · "}
                    {m
                      ? t(`workbench.backup.kind.${m.kind}`) +
                        (m.caughtUp ? ` · ${t("workbench.backup.kind.caught-up")}` : "")
                      : entry.name}
                    {m?.reason
                      ? ` · ${t("workbench.backup.list.reason", { reason: m.reason })}`
                      : ""}
                  </div>
                  <div className="ba-backup__quiet">
                    {bytes(entry.bytes, lang)}
                    {m ? ` · ${t("workbench.backup.list.by", { who: m.startedBy })}` : ""}{" "}
                    <EntryTags entry={entry} state={state} texts={texts} />
                  </div>
                </div>
                <div className="ba-backup__actions">
                  <a
                    className="ba-backup__link"
                    href={`${base}/${encodeURIComponent(entry.name)}/file`}
                    download
                  >
                    {t("workbench.backup.list.download")}
                  </a>
                  <Button
                    small
                    kind="link"
                    disabled={locked}
                    onClick={() => void check(entry.name)}
                  >
                    {t("workbench.backup.list.check")}
                  </Button>
                  <Button
                    small
                    kind="link"
                    disabled={locked}
                    onClick={() => {
                      onRestore(entry.name);
                    }}
                  >
                    {t("workbench.backup.list.restore")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {selected.length > 0 && !asking && (
        <ButtonRow>
          <Button
            small
            kind="danger"
            disabled={locked}
            onClick={() => {
              setAsking(true);
            }}
          >
            {t("workbench.backup.list.delete", { count: selected.length })}
          </Button>
        </ButtonRow>
      )}
      {asking && (
        <Notice tone="warn">
          {t("workbench.backup.list.delete-ask", { count: selected.length })}{" "}
          <ButtonRow>
            <Button small kind="danger" onClick={() => void remove()}>
              {t("workbench.backup.list.delete-yes", { count: selected.length })}
            </Button>
            <Button
              small
              onClick={() => {
                setAsking(false);
              }}
            >
              {t("workbench.backup.cancel")}
            </Button>
          </ButtonRow>
        </Notice>
      )}
      {say && <Notice tone={say.tone}>{say.text}</Notice>}
    </section>
  );
}

/** Restore on the running system: comparison, key if needed, backup first, confirmation. */
function RestorePart({
  name,
  texts,
  fetcher,
  base,
  reload,
  close,
}: { readonly name: string; readonly close: () => void } & Shared) {
  const t = texts.t;
  const [comparison, setComparison] = useState<BackupComparison | null>(null);
  const [key, setKey] = useState("");
  const [backupFirst, setBackupFirst] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState<BackupErrorAnswer | null>(null);
  const url = `${base}/${encodeURIComponent(name)}`;

  const compare = useCallback(
    async (withKey?: string) => {
      setProblem(null);
      const response = await call(
        fetcher,
        `${url}/compare`,
        "POST",
        withKey ? { key: withKey } : {},
      );
      if (!response.ok) {
        setProblem(await errorOf(response, texts));
        return;
      }
      setComparison((await response.json()) as BackupComparison);
    },
    [fetcher, url, texts],
  );
  useEffect(() => {
    void compare();
  }, [compare]);

  const start = async (first: boolean) => {
    setProblem(null);
    const response = await call(fetcher, `${url}/restore`, "POST", {
      confirmed: true,
      backupFirst: first,
      ...(key.trim() ? { key: key.trim() } : {}),
    });
    if (!response.ok) {
      setProblem(await errorOf(response, texts));
      return;
    }
    close();
    await reload();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void start(backupFirst);
  };

  const keyFits = comparison !== null && !comparison.needsKey;
  const blocked = (comparison?.problems.length ?? 0) > 0;

  return (
    <section aria-labelledby="backup-restore" id="restore" className="ba-backup__restore">
      <SectionTitle id="backup-restore">{t("workbench.backup.restore.title")}</SectionTitle>
      <p>
        {t("workbench.backup.restore.lead", {
          name: comparison?.metadata ? when(comparison.metadata.start, texts) : name,
        })}
      </p>
      {!comparison && !problem && (
        <p className="ba-backup__quiet">{t("workbench.backup.loading")}</p>
      )}
      {comparison && (
        <>
          {comparison.versions.length > 0 && (
            <table className="ba-backup__versions">
              <caption>{t("workbench.backup.restore.versions")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("workbench.backup.restore.what")}</th>
                  <th scope="col">{t("workbench.backup.restore.then")}</th>
                  <th scope="col">{t("workbench.backup.restore.now")}</th>
                </tr>
              </thead>
              <tbody>
                {comparison.versions.map((v) => (
                  <tr key={v.what} className={v.same ? undefined : "is-different"}>
                    <th scope="row">{v.what}</th>
                    <td>{v.then}</td>
                    <td>{v.now}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {comparison.metadata && comparison.metadata.sources.length > 0 && (
            <Facts
              rows={comparison.metadata.sources.map((s) => ({
                label: s.name,
                value:
                  Object.entries(s.counts)
                    .map(([k, n]) => `${k}: ${n.toLocaleString(texts.language)}`)
                    .join(" · ") || "–",
              }))}
            />
          )}
          {comparison.problems.map((p) => (
            <Notice tone="bad" key={p.key + JSON.stringify(p.values ?? {})}>
              {said(p)}
            </Notice>
          ))}
          {comparison.notes.map((n) => (
            <Notice tone="info" key={n.key + JSON.stringify(n.values ?? {})}>
              {said(n)}
            </Notice>
          ))}
        </>
      )}
      <form onSubmit={submit} className="ba-backup__form">
        {comparison?.needsKey && (
          <div className="ba-backup__key">
            <label className="ba-backup__field">
              <span>{t("workbench.backup.restore.key")}</span>
              <input
                value={key}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setKey(e.currentTarget.value);
                }}
              />
            </label>
            <p className="ba-backup__quiet">{t("workbench.backup.restore.key-lead")}</p>
            <Button small disabled={!key.trim()} onClick={() => void compare(key.trim())}>
              {t("workbench.backup.restore.key-check")}
            </Button>
          </div>
        )}
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={backupFirst}
            onChange={(e) => {
              setBackupFirst(e.currentTarget.checked);
            }}
          />
          {t("workbench.backup.restore.backup-first")}
        </label>
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.currentTarget.checked);
            }}
          />
          {t("workbench.backup.restore.confirm")}
        </label>
        <ButtonRow>
          <Button kind="danger" type="submit" disabled={!confirmed || !keyFits || blocked}>
            {t("workbench.backup.restore.button")}
          </Button>
          <Button onClick={close}>{t("workbench.backup.cancel")}</Button>
        </ButtonRow>
      </form>
      {problem && (
        <Notice tone="bad">
          {said(problem.error)}
          {problem.problems?.map((p) => (
            <span key={p.key} className="ba-backup__line">
              {said(p)}
            </span>
          ))}
          {problem.beforeFailed && (
            <ButtonRow>
              <Button small kind="danger" onClick={() => void start(false)}>
                {t("workbench.backup.restore.without-before")}
              </Button>
            </ButtonRow>
          )}
        </Notice>
      )}
    </section>
  );
}

function Steps({ run, texts }: { readonly run: RestoreRun; readonly texts: Texts }) {
  const t = texts.t;
  const tone = (s: RestoreRun["steps"][number]["status"]) =>
    s === "ok" ? "good" : s === "failed" ? "bad" : s === "running" ? "info" : "muted";
  return (
    <ol className="ba-backup__steps">
      {run.steps.map((s) => (
        <li key={s.name}>
          <Tag small dot tone={tone(s.status)}>
            {t(`workbench.backup.step.status.${s.status}`)}
          </Tag>{" "}
          {t(`workbench.backup.step.${s.name}`)}
          {s.info ? <span className="ba-backup__quiet"> – {said(s.info)}</span> : null}
        </li>
      ))}
    </ol>
  );
}

function RestoreProgress({ run, texts }: { readonly run: RestoreRun } & Shared) {
  const t = texts.t;
  return (
    <section aria-labelledby="backup-restoring" className="ba-backup__restore">
      <SectionTitle id="backup-restoring">
        {t(`workbench.backup.restore.${run.status}`)}
      </SectionTitle>
      <p className="ba-backup__quiet">
        {t("workbench.backup.restore.of", { name: run.backup, time: when(run.started, texts) })}
      </p>
      <Steps run={run} texts={texts} />
      {run.status === "failed" && run.error && <Notice tone="bad">{said(run.error)}</Notice>}
      {run.status === "done" && (
        <Notice tone="good">{t("workbench.backup.restore.done-lead")}</Notice>
      )}
    </section>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function weekdayName(day: number, texts: Texts) {
  // 2024-01-01 was a Monday.
  return new Date(Date.UTC(2024, 0, day)).toLocaleDateString(texts.language, {
    weekday: "long",
    timeZone: "UTC",
  });
}

/** Test restore: traffic light, last result, start now, schedule. */
function TestPart({
  state,
  texts,
  fetcher,
  base,
  reload,
}: { readonly state: BackupAnswer } & Shared) {
  const t = texts.t;
  const { test } = state.status;
  const [plan, setPlan] = useState<TestPlan>(state.testPlan);
  const [say, setSay] = useState<Say>(null);
  const run = state.restore?.kind === "test" ? state.restore : null;

  const start = async () => {
    setSay(null);
    const response = await call(fetcher, `${base}/test`, "POST", {});
    if (!response.ok) setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
    await reload();
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSay(null);
    const response = await call(fetcher, `${base}/test-plan`, "PUT", plan);
    if (!response.ok) {
      setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
      return;
    }
    setSay({ tone: "good", text: t("workbench.backup.saved") });
    await reload();
  };

  return (
    <section aria-labelledby="backup-test" id="test">
      <SectionTitle id="backup-test">
        {t("workbench.backup.test.title")}{" "}
        {test.light && (
          <Tag tone={LIGHT_TONE[test.light]} dot>
            {t(`workbench.backup.test.light.${test.light}`)}
          </Tag>
        )}
      </SectionTitle>
      <p className="ba-backup__quiet">{t("workbench.backup.test.lead")}</p>
      <p>
        {test.last
          ? t(
              test.last.ok ? "workbench.backup.test.last-ok" : "workbench.backup.test.last-failed",
              {
                time: when(test.last.at, texts),
                info: test.last.info,
              },
            )
          : t("workbench.backup.test.never")}
      </p>
      {run && (
        <>
          <Steps run={run} texts={texts} />
          {run.status === "failed" && run.error && <Notice tone="bad">{said(run.error)}</Notice>}
        </>
      )}
      <ButtonRow>
        <Button
          small
          disabled={busy(state) || state.list.length === 0}
          onClick={() => void start()}
        >
          {t("workbench.backup.test.now")}
        </Button>
      </ButtonRow>
      <form className="ba-backup__form ba-backup__inline" onSubmit={(e) => void save(e)}>
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={plan.active}
            onChange={(e) => {
              setPlan({ ...plan, active: e.currentTarget.checked });
            }}
          />
          {t("workbench.backup.test.active")}
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.plan.weekday")}</span>
          <select
            value={plan.weekday}
            disabled={!plan.active}
            onChange={(e) => {
              setPlan({ ...plan, weekday: Number(e.currentTarget.value) });
            }}
          >
            {WEEKDAYS.map((d) => (
              <option key={d} value={d}>
                {weekdayName(d, texts)}
              </option>
            ))}
          </select>
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.plan.time")}</span>
          <input
            type="time"
            value={plan.time}
            disabled={!plan.active}
            onChange={(e) => {
              setPlan({ ...plan, time: e.currentTarget.value });
            }}
          />
        </label>
        <Button small kind="primary" type="submit">
          {t("workbench.backup.save")}
        </Button>
      </form>
      {say && <Notice tone={say.tone}>{say.text}</Notice>}
    </section>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly disabled?: boolean;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label className="ba-backup__field ba-backup__number">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          onChange(Number(e.currentTarget.value));
        }}
      />
    </label>
  );
}

/** Schedule and retention; on only after the emergency sheet. */
function PlanPart({
  state,
  texts,
  fetcher,
  base,
  reload,
  emergencySheetHref,
}: { readonly state: BackupAnswer; readonly emergencySheetHref: string | undefined } & Shared) {
  const t = texts.t;
  const lang = texts.language;
  const [plan, setPlan] = useState<BackupPlan>(state.plan);
  const [say, setSay] = useState<Say>(null);
  const sheet = state.status.emergencySheet;
  const possible = state.status.keepOnlyNewest.possible;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSay(null);
    const response = await call(fetcher, `${base}/plan`, "PUT", plan);
    if (!response.ok) {
      setSay({ tone: "bad", text: said((await errorOf(response, texts)).error) });
      return;
    }
    setSay({ tone: "good", text: t("workbench.backup.saved") });
    await reload();
  };
  const retention = (part: keyof BackupPlan["retention"], max: number) => (
    <NumberField
      label={t(`workbench.backup.plan.keep-${part}`)}
      value={plan.retention[part]}
      min={0}
      max={max}
      disabled={!plan.active}
      onChange={(n) => {
        setPlan({ ...plan, retention: { ...plan.retention, [part]: n } });
      }}
    />
  );

  return (
    <section aria-labelledby="backup-plan" id="plan">
      <SectionTitle id="backup-plan">{t("workbench.backup.plan.title")}</SectionTitle>
      <p className="ba-backup__quiet">{t("workbench.backup.plan.lead")}</p>
      {!sheet && (
        <Notice tone="info">
          {t("workbench.backup.plan.sheet-first")}{" "}
          {emergencySheetHref && (
            <a className="ba-backup__link" href={emergencySheetHref}>
              {t("workbench.backup.notice.sheet-link")}
            </a>
          )}
        </Notice>
      )}
      <form className="ba-backup__form" onSubmit={(e) => void save(e)}>
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={plan.active}
            disabled={!sheet && !plan.active}
            onChange={(e) => {
              setPlan({ ...plan, active: e.currentTarget.checked });
            }}
          />
          {t("workbench.backup.plan.active")}
        </label>
        <div className="ba-backup__inline">
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.frequency")}</span>
            <select
              value={plan.frequency}
              disabled={!plan.active}
              onChange={(e) => {
                setPlan({ ...plan, frequency: e.currentTarget.value as BackupPlan["frequency"] });
              }}
            >
              <option value="daily">{t("workbench.backup.plan.daily")}</option>
              <option value="weekly">{t("workbench.backup.plan.weekly")}</option>
            </select>
          </label>
          {plan.frequency === "weekly" && (
            <label className="ba-backup__field">
              <span>{t("workbench.backup.plan.weekday")}</span>
              <select
                value={plan.weekday}
                disabled={!plan.active}
                onChange={(e) => {
                  setPlan({ ...plan, weekday: Number(e.currentTarget.value) });
                }}
              >
                {WEEKDAYS.map((d) => (
                  <option key={d} value={d}>
                    {weekdayName(d, texts)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.time")}</span>
            <input
              type="time"
              value={plan.time}
              disabled={!plan.active}
              onChange={(e) => {
                setPlan({ ...plan, time: e.currentTarget.value });
              }}
            />
          </label>
        </div>
        <fieldset className="ba-backup__inline">
          <legend>{t("workbench.backup.plan.keep")}</legend>
          {retention("daily", 365)}
          {retention("weekly", 520)}
          {retention("monthly", 120)}
        </fieldset>
        <p className="ba-backup__quiet">{t("workbench.backup.plan.keep-lead")}</p>
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={plan.keepOnlyNewest}
            disabled={!possible && !plan.keepOnlyNewest}
            onChange={(e) => {
              setPlan({ ...plan, keepOnlyNewest: e.currentTarget.checked });
            }}
          />
          {t("workbench.backup.plan.only-newest")}
        </label>
        {!possible && (
          <p className="ba-backup__quiet">{t("workbench.backup.plan.only-newest-off")}</p>
        )}
        <NumberField
          label={t("workbench.backup.plan.minimum")}
          value={plan.minimumFreeGB}
          min={0}
          max={10_000}
          onChange={(n) => {
            setPlan({ ...plan, minimumFreeGB: n });
          }}
        />
        <p className="ba-backup__quiet">
          {t("workbench.backup.plan.projection", {
            size: bytes(state.storage.projection, lang),
          })}
        </p>
        <Button small kind="primary" type="submit">
          {t("workbench.backup.save")}
        </Button>
      </form>
      {say && <Notice tone={say.tone}>{say.text}</Notice>}
    </section>
  );
}

/** Storage calculation and location. */
function StoragePart({ state, texts }: { readonly state: BackupAnswer; readonly texts: Texts }) {
  const t = texts.t;
  const lang = texts.language;
  const { storage, status } = state;
  const size = (n: number | null) =>
    n === null ? t("workbench.backup.storage.unknown") : bytes(n, lang);
  return (
    <section aria-labelledby="backup-storage" id="storage">
      <SectionTitle id="backup-storage">
        {t("workbench.backup.storage.title")}{" "}
        {storage.low && (
          <Tag tone="warn" dot>
            {t("workbench.backup.storage.low")}
          </Tag>
        )}
      </SectionTitle>
      <Facts
        rows={[
          { label: t("workbench.backup.storage.data"), value: size(storage.sourcesBytes) },
          ...Object.entries(storage.sources).map(([name, n]) => ({
            label: `  ${name}`,
            value: size(n),
          })),
          {
            label: t("workbench.backup.storage.backups"),
            value: t("workbench.backup.storage.backups-value", {
              size: size(storage.backupsBytes),
              count: storage.count,
            }),
          },
          { label: t("workbench.backup.storage.projection"), value: size(storage.projection) },
          {
            label: t("workbench.backup.storage.free"),
            value:
              storage.free === null
                ? size(null)
                : t("workbench.backup.storage.free-value", {
                    free: size(storage.free),
                    total: size(storage.total),
                  }),
          },
          { label: t("workbench.backup.storage.minimum"), value: size(storage.minimumBytes) },
          {
            label: t("workbench.backup.storage.folder"),
            value: <code>{status.location.folder}</code>,
          },
        ]}
      />
      <p className="ba-backup__quiet">
        {status.location.sameDisk === true
          ? t("workbench.backup.storage.same-disk")
          : status.location.sameDisk === false
            ? t("workbench.backup.storage.other-disk")
            : t("workbench.backup.storage.disk-unknown")}{" "}
        {t("workbench.backup.storage.rule")}
      </p>
    </section>
  );
}
