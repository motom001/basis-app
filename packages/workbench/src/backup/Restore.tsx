import { useState } from "react";
import { Button, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupSection } from "./BackupSection.js";
import { BackupRequestError, type BackupApi } from "./api.js";
import {
  defaultKeyChoice,
  kindLabel,
  kindText,
  quoted,
  said,
  size,
  startOf,
  when,
  type BackupAnswer,
  type BackupEntry,
  type Comparison,
  type KeyCheck,
  type RestoreKeyChoice,
  type RestoreRun,
} from "./backup.js";
import { asError, Refusal } from "./Refusal.js";
import type { Ask, BackupState } from "./BackupPage.js";
import { Steps } from "./TestRestore.js";

/**
 * Restore on the running system. From Ablago (motom001/dms), paths
 * web/src/werkbank/Wiederherstellung.tsx, web/src/wiederherstellen.tsx and
 * web/src/wiederherstellung/teile.tsx: choose a backup, read the comparison then ↔ now with
 * problems and notes, enter the key from the emergency sheet when the backup needs another one,
 * back up the current state first (recommended; clearing it asks once), confirm, and start. The
 * server switches maintenance mode on meanwhile.
 *
 * With another key (#202, after Ablago's restore parts): when the backup was made with another key
 * or no key is in place, the page asks for the key from the emergency sheet, checks it against the
 * backup (fits, does not fit, or an older backup without a check word), and asks what happens to
 * the key afterwards: re-encrypt every value to the key in place, or put the sheet's key in place,
 * with the server's default chosen. After the restore it says whether every encrypted value is
 * readable, or which kinds are not. When the backup before fails, nothing is
 * replaced and the page asks "Restore anyway without a backup?" instead of trying again by itself.
 */
export function Restore({
  answer,
  texts,
  api,
  state,
  ask,
  fresh,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly ask: Ask;
  /** The address of the fresh sign-in, coming back here. */
  readonly fresh: () => string;
}) {
  const t = texts.t;
  const lang = texts.language;
  const [chosen, setChosen] = useState<string | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [key, setKey] = useState("");
  /** The backup needs the key from the emergency sheet (another key, or none in place). */
  const [keyAsked, setKeyAsked] = useState(false);
  const [checked, setChecked] = useState<
    { ok: true; result: KeyCheck } | { ok: false; error: Error } | null
  >(null);
  const [checking, setChecking] = useState(false);
  const [choice, setChoice] = useState<RestoreKeyChoice>(() => defaultKeyChoice(answer.status));
  const [first, setFirst] = useState(true);
  const [understood, setUnderstood] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<Error | null>(null);
  const [beforeFailed, setBeforeFailed] = useState<string | null>(null);
  const run = answer.restore?.kind === "restore" ? answer.restore : null;
  const busy = answer.run?.status === "running" || answer.restore?.status === "running";

  const compare = async (name: string, withKey?: string) => {
    setChosen(name);
    setProblem(null);
    setBeforeFailed(null);
    setWorking(true);
    try {
      const found = await api.compare(name, withKey);
      setComparison(found);
      if (found.needsKey || !answer.status.key) setKeyAsked(true);
    } catch (error) {
      setComparison(null);
      setProblem(asError(error));
    } finally {
      setWorking(false);
    }
  };

  /** Checks the key against the backup; when it fits, compares again with it. */
  const checkKey = async (name: string) => {
    const typed = key.trim();
    setProblem(null);
    setChecked(null);
    setChecking(true);
    try {
      const result = await api.checkKey(name, typed);
      setChecked({ ok: true, result });
      setChoice(defaultKeyChoice(answer.status));
      setComparison(await api.compare(name, typed));
    } catch (error) {
      if (error instanceof BackupRequestError && error.notFresh) setProblem(error);
      else setChecked({ ok: false, error: asError(error) });
    } finally {
      setChecking(false);
    }
  };

  const reset = () => {
    setKey("");
    setKeyAsked(false);
    setChecked(null);
    setUnderstood(false);
  };

  const start = async (without = false) => {
    // After a cancelled run the page may have been reloaded: then the run names the backup.
    const name = comparison?.name ?? run?.backup;
    if (!name) return;
    const entry = answer.list.find((x) => x.name === name);
    const time = entry ? labelOf(entry, texts) : name;
    const yes = t("workbench.backup.restore.start");
    if (!(await ask(t("workbench.backup.restore.ask", { time }), { yes, danger: true }))) return;
    setWorking(true);
    setProblem(null);
    setBeforeFailed(null);
    try {
      const started = await api.restore(name, {
        // "Anyway without a backup" is confirmed by its own question.
        confirmed: without || understood,
        backupFirst: !without && first,
        ...(key.trim() ? { key: key.trim() } : {}),
        ...(keyAsked ? { keyChoice: choice } : {}),
      });
      state.setAnswer((a) => ({ ...a, restore: started }));
      if (started.status !== "running") await state.reload();
    } catch (error) {
      if (error instanceof BackupRequestError && error.details.beforeFailed === true)
        setBeforeFailed(error.message);
      else setProblem(asError(error));
    } finally {
      setWorking(false);
    }
  };

  const ready =
    comparison !== null &&
    comparison.problems.length === 0 &&
    !comparison.needsKey &&
    comparison.metadata !== null &&
    (!keyAsked || checked?.ok === true) &&
    understood;

  return (
    <BackupSection id="restore" title={t("workbench.backup.restore.title")}>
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
                  reset();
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
      <Refusal error={problem} texts={texts} fresh={fresh} />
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
          {keyAsked && (
            <SheetKey
              texts={texts}
              answer={answer}
              comparison={comparison}
              value={key}
              change={(value) => {
                setKey(value);
                setChecked(null);
              }}
              checking={checking}
              check={() => void checkKey(comparison.name)}
              checked={checked}
              choice={choice}
              choose={setChoice}
            />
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
                  const yes = t("workbench.backup.restore.without-yes");
                  if (await ask(t("workbench.backup.restore.without-ask"), { yes, danger: true }))
                    setFirst(false);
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
                reset();
                setBeforeFailed(null);
              }}
            >
              {t("workbench.backup.restore.cancel")}
            </Button>
          </div>
        </div>
      )}
    </BackupSection>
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
      {run.status === "done" && <Encryption run={run} texts={texts} />}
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

/**
 * The key from the emergency sheet (#202): the field, "Check key" with its result, and what
 * happens to the key after the restore.
 */
function SheetKey({
  texts,
  answer,
  comparison,
  value,
  change,
  checking,
  check,
  checked,
  choice,
  choose,
}: {
  readonly texts: Texts;
  readonly answer: BackupAnswer;
  readonly comparison: Comparison;
  readonly value: string;
  readonly change: (value: string) => void;
  readonly checking: boolean;
  readonly check: () => void;
  readonly checked: { ok: true; result: KeyCheck } | { ok: false; error: Error } | null;
  readonly choice: RestoreKeyChoice;
  readonly choose: (choice: RestoreKeyChoice) => void;
}) {
  const t = texts.t;
  const status = answer.status;
  const preset = defaultKeyChoice(status);
  const backupPrint =
    (checked?.ok ? checked.result.fingerprint : null) ??
    comparison.metadata?.encryption.fingerprint ??
    answer.list.find((x) => x.name === comparison.name)?.fingerprint ??
    "–";
  const option = (id: RestoreKeyChoice, help: string, disabled = false) => (
    <label className="ba-backup__choice">
      <span className="ba-backup__check">
        <input
          type="radio"
          name="backup-key-choice"
          value={id}
          checked={choice === id}
          disabled={disabled}
          onChange={() => {
            choose(id);
          }}
        />
        <span>
          <strong>{t(`workbench.backup.restore.key-choice.${id}`)}</strong>
          {id === preset && (
            <span className="ba-backup__quiet">
              {" "}
              ({t("workbench.backup.restore.key-choice.preset")})
            </span>
          )}
        </span>
      </span>
      <small>{help}</small>
    </label>
  );
  return (
    <div className="ba-backup__key" role="group" aria-labelledby="backup-restore-key">
      <h3 id="backup-restore-key">{t("workbench.backup.restore.key-title")}</h3>
      <p className="ba-backup__quiet">
        {status.key
          ? t("workbench.backup.restore.key-other", { fingerprint: status.fingerprint ?? "–" })
          : t("workbench.backup.restore.key-none")}
      </p>
      <div className="ba-backup__grid">
        <label className="ba-backup__field ba-backup__wide">
          <span>{t("workbench.backup.restore.key")}</span>
          <input
            value={value}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              change(e.currentTarget.value);
            }}
          />
          <small>{t("workbench.backup.restore.key-help")}</small>
        </label>
        <div>
          <Button
            small
            disabled={!value.trim() || checking}
            busy={checking}
            busyText={t("workbench.backup.restore.key-checking")}
            onClick={check}
          >
            {t("workbench.backup.restore.key-check")}
          </Button>
        </div>
      </div>
      {checked?.ok === true && (
        <Notice tone={checked.result.checkWord ? "good" : "warn"}>
          <strong>
            {checked.result.checkWord
              ? t("workbench.backup.restore.key-fits")
              : t("workbench.backup.restore.key-fits-old")}
          </strong>{" "}
          {said(checked.result.note)}
        </Notice>
      )}
      {checked?.ok === false && (
        <Notice tone="bad">
          <strong>{t("workbench.backup.restore.key-no-fit")}</strong> {checked.error.message}
        </Notice>
      )}
      {checked?.ok === true && (
        <fieldset className="ba-backup__choices">
          <legend>{t("workbench.backup.restore.key-choice.title")}</legend>
          {option(
            "reencrypt",
            status.key
              ? t("workbench.backup.restore.key-choice.reencrypt-help", {
                  fingerprint: status.fingerprint ?? "–",
                })
              : t("workbench.backup.restore.key-choice.reencrypt-none"),
            !status.key,
          )}
          {option(
            "adopt",
            t("workbench.backup.restore.key-choice.adopt-help", { fingerprint: backupPrint }),
          )}
        </fieldset>
      )}
    </div>
  );
}

/** After the restore: what happened to the key, and whether every encrypted value is readable. */
function Encryption({ run, texts }: { readonly run: RestoreRun; readonly texts: Texts }) {
  const t = texts.t;
  const result = run.result;
  if (result?.encryptionError) return <Notice tone="bad">{said(result.encryptionError)}</Notice>;
  const outcome = result?.encryption;
  if (!outcome) return null;
  const fingerprint = outcome.fingerprint ?? "–";
  const what =
    outcome.choice === "kept"
      ? t("workbench.backup.restore.result.kept")
      : outcome.choice === "adopted"
        ? t("workbench.backup.restore.result.adopted", { fingerprint })
        : t("workbench.backup.restore.result.reencrypted", {
            count: outcome.resealed,
            fingerprint,
          });
  const missing = outcome.kinds.filter((k) => k.unreadable > 0 || k.failed);
  return (
    <div className="ba-backup__key" role="group" aria-labelledby="backup-restore-encryption">
      <h3 id="backup-restore-encryption">{t("workbench.backup.restore.result.title")}</h3>
      <p>
        {what}
        {outcome.previousKeyFile && (
          <> {t("workbench.backup.restore.result.previous", { where: outcome.previousKeyFile })}</>
        )}
      </p>
      {outcome.readable ? (
        <Notice tone="good">{t("workbench.backup.restore.result.readable")}</Notice>
      ) : (
        <Notice tone="warn">
          <strong>{t("workbench.backup.restore.result.unreadable")}</strong>
          <ul className="ba-backup__kinds">
            {missing.map((k) => (
              <li key={k.id}>
                {k.failed
                  ? t("workbench.backup.restore.result.kind-failed", {
                      kind: kindLabel(k.label, texts.language),
                    })
                  : t("workbench.backup.restore.result.kind", {
                      kind: kindLabel(k.label, texts.language),
                      count: k.unreadable,
                      of: k.count,
                    })}
              </li>
            ))}
          </ul>
          {t("workbench.backup.restore.result.again")}
        </Notice>
      )}
    </div>
  );
}
