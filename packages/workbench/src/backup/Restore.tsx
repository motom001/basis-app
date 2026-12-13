import { useState } from "react";
import { Button, Notice, SectionTitle } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupRequestError, type BackupApi } from "./api.js";
import {
  kindText,
  quoted,
  said,
  size,
  startOf,
  when,
  type BackupAnswer,
  type BackupEntry,
  type Comparison,
} from "./backup.js";
import type { Ask, BackupState } from "./BackupPage.js";
import { Steps } from "./TestRestore.js";

/**
 * Restore on the running system. From Ablago (motom001/dms), paths
 * web/src/werkbank/Wiederherstellung.tsx, web/src/wiederherstellen.tsx and
 * web/src/wiederherstellung/teile.tsx: choose a backup, read the comparison then ↔ now with
 * problems and notes, enter the key from the emergency sheet when the backup needs another one,
 * back up the current state first (recommended; clearing it asks once), confirm, and start. The
 * server switches maintenance mode on meanwhile. When the backup before fails, nothing is
 * replaced and the page asks "Restore anyway without a backup?" instead of trying again by itself.
 */
export function Restore({
  answer,
  texts,
  api,
  state,
  ask,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly ask: Ask;
}) {
  const t = texts.t;
  const lang = texts.language;
  const [chosen, setChosen] = useState<string | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [key, setKey] = useState("");
  const [first, setFirst] = useState(true);
  const [understood, setUnderstood] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [beforeFailed, setBeforeFailed] = useState<string | null>(null);
  const run = answer.restore?.kind === "restore" ? answer.restore : null;
  const busy = answer.run?.status === "running" || answer.restore?.status === "running";

  const compare = async (name: string, withKey?: string) => {
    setChosen(name);
    setProblem(null);
    setBeforeFailed(null);
    setWorking(true);
    try {
      setComparison(await api.compare(name, withKey));
    } catch (error) {
      setComparison(null);
      setProblem((error as Error).message);
    } finally {
      setWorking(false);
    }
  };

  const start = async (without = false) => {
    // After a cancelled run the page may have been reloaded: then the run names the backup.
    const name = comparison?.name ?? run?.backup;
    if (!name) return;
    const entry = answer.list.find((x) => x.name === name);
    const time = entry ? labelOf(entry, texts) : name;
    if (!(await ask(t("workbench.backup.restore.ask", { time })))) return;
    setWorking(true);
    setProblem(null);
    setBeforeFailed(null);
    try {
      const started = await api.restore(name, {
        // "Anyway without a backup" is confirmed by its own question.
        confirmed: without || understood,
        backupFirst: !without && first,
        ...(key.trim() ? { key: key.trim() } : {}),
      });
      state.setAnswer((a) => ({ ...a, restore: started }));
      if (started.status !== "running") await state.reload();
    } catch (error) {
      if (error instanceof BackupRequestError && error.details.beforeFailed === true)
        setBeforeFailed(error.message);
      else setProblem((error as Error).message);
    } finally {
      setWorking(false);
    }
  };

  const ready =
    comparison !== null &&
    comparison.problems.length === 0 &&
    !comparison.needsKey &&
    comparison.metadata !== null &&
    understood;

  return (
    <section aria-labelledby="backup-restore" id="backup-restore-section">
      <SectionTitle id="backup-restore">{t("workbench.backup.restore.title")}</SectionTitle>
      <p className="ba-backup__quiet">{t("workbench.backup.restore.lead")}</p>
      {run && <RestoreRunState answer={answer} texts={texts} start={start} working={working} />}
      {answer.list.length === 0 ? (
        <p className="ba-backup__quiet">{t("workbench.backup.restore.none")}</p>
      ) : (
        <fieldset className="ba-backup__choices" disabled={busy}>
          <legend>{t("workbench.backup.restore.choose")}</legend>
          {answer.list.map((x) => (
            <label key={x.name} className="ba-backup__check">
              <input
                type="radio"
                name="backup-restore"
                checked={chosen === x.name}
                onChange={() => {
                  setKey("");
                  setUnderstood(false);
                  void compare(x.name);
                }}
              />
              <span>
                <strong>{labelOf(x, texts)}</strong>{" "}
                <span className="ba-backup__quiet">
                  ·{" "}
                  {x.metadata
                    ? [
                        kindText(x.metadata, texts),
                        x.metadata.reason ? quoted(x.metadata.reason, texts) : null,
                        size(x.bytes, lang),
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : `${t("workbench.backup.restore.only-file")} · ${size(x.bytes, lang)}`}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {working && !comparison && (
        <p className="ba-backup__quiet">{t("workbench.backup.restore.comparing")}</p>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {comparison && chosen === comparison.name && (
        <div className="ba-backup__form">
          <h3>{t("workbench.backup.restore.compare")}</h3>
          {comparison.versions.length > 0 && (
            <div className="ba-backup__scroll">
              <table className="ba-backup__table">
                <thead>
                  <tr>
                    <th scope="col">{t("workbench.backup.restore.what")}</th>
                    <th scope="col">{t("workbench.backup.restore.then")}</th>
                    <th scope="col">{t("workbench.backup.restore.now")}</th>
                    <th scope="col">
                      <span className="ba-sr">{t("workbench.backup.restore.same")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.versions.map((v) => (
                    <tr key={v.what}>
                      <th scope="row">{v.what}</th>
                      <td>{v.then}</td>
                      <td>{v.now}</td>
                      <td className={v.same ? "ba-backup__good" : "ba-backup__warn"}>
                        {v.same
                          ? t("workbench.backup.restore.same")
                          : t("workbench.backup.restore.differs")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {comparison.problems.map((p) => (
            <Notice key={p.key + JSON.stringify(p.values ?? {})} tone="bad">
              {said(p)}
            </Notice>
          ))}
          {comparison.notes.map((n) => (
            <Notice key={n.key + JSON.stringify(n.values ?? {})} tone="warn">
              {said(n)}
            </Notice>
          ))}
          {(comparison.needsKey || key) && (
            <div className="ba-backup__grid">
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
                <small>{t("workbench.backup.restore.key-help")}</small>
              </label>
              <div>
                <Button
                  small
                  disabled={!key.trim() || working}
                  onClick={() => void compare(comparison.name, key.trim())}
                >
                  {t("workbench.backup.restore.key-check")}
                </Button>
              </div>
            </div>
          )}
          <label className="ba-backup__check">
            <input
              type="checkbox"
              checked={first}
              onChange={(e) => {
                const on = e.currentTarget.checked;
                if (on) {
                  setFirst(true);
                  return;
                }
                void (async () => {
                  if (await ask(t("workbench.backup.restore.without-ask"))) setFirst(false);
                })();
              }}
            />
            {t("workbench.backup.restore.before")}
          </label>
          <p className="ba-backup__quiet">{t("workbench.backup.restore.before-help")}</p>
          <label className="ba-backup__check">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => {
                setUnderstood(e.currentTarget.checked);
              }}
            />
            {t("workbench.backup.restore.understood")}
          </label>
          {beforeFailed && (
            <Anyway reason={beforeFailed} texts={texts} working={working} start={start} />
          )}
          <div className="ba-backup__actions">
            <Button
              kind="danger"
              icon={<Back />}
              disabled={!ready || busy}
              busy={working}
              busyText={t("workbench.backup.restore.starting")}
              onClick={() => void start()}
            >
              {t("workbench.backup.restore.start")}
            </Button>
            <Button
              onClick={() => {
                setChosen(null);
                setComparison(null);
                setKey("");
                setUnderstood(false);
                setBeforeFailed(null);
              }}
            >
              {t("workbench.backup.restore.cancel")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** The icon of a restore: an arrow turning back. */
function Back() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path
        d="M3.5 6.5h6a3.5 3.5 0 0 1 0 7H6M6 3.5l-3 3 3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const labelOf = (entry: BackupEntry, texts: Texts) => {
  const start = startOf(entry);
  return start ? when(start, texts.language) : entry.name;
};

/** The backup before failed: say why, and offer to restore without it. */
function Anyway({
  reason,
  texts,
  working,
  start,
}: {
  readonly reason: string;
  readonly texts: Texts;
  readonly working: boolean;
  readonly start: (without: boolean) => Promise<void>;
}) {
  const t = texts.t;
  return (
    <div className="ba-backup__failures" role="alert">
      <p>
        <strong>{reason}</strong>
      </p>
      <p>{t("workbench.backup.restore.anyway-text")}</p>
      <Button kind="danger" small icon={<Back />} busy={working} onClick={() => void start(true)}>
        {t("workbench.backup.restore.anyway")}
      </Button>
    </div>
  );
}

/** The running, finished or cancelled restore with its steps. */
function RestoreRunState({
  answer,
  texts,
  start,
  working,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly start: (without: boolean) => Promise<void>;
  readonly working: boolean;
}) {
  const t = texts.t;
  const run = answer.restore!;
  return (
    <div className="ba-backup__progress" role="status" aria-live="polite">
      {run.status === "running" && (
        <p>
          <strong>{t("workbench.backup.restore.running", { name: run.backup })}</strong>
        </p>
      )}
      {run.status === "done" && (
        <Notice tone="good">{t("workbench.backup.restore.done", { name: run.backup })}</Notice>
      )}
      {run.status === "failed" && (
        <Notice tone="bad">
          {t("workbench.backup.restore.aborted", { error: said(run.error) })}
        </Notice>
      )}
      <Steps steps={run.steps} texts={texts} />
      {run.status === "failed" && run.beforeFailed && (
        <Anyway reason={said(run.error)} texts={texts} working={working} start={start} />
      )}
    </div>
  );
}
