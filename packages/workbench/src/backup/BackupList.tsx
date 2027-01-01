import { useState, type ReactNode } from "react";
import { Button, Facts, Notice, Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupSection } from "./BackupSection.js";
import type { BackupApi } from "./api.js";
import {
  deleteQuestion,
  kindText,
  quoted,
  REASON_MAX,
  said,
  size,
  startOf,
  when,
  type BackupAnswer,
  type BackupEntry,
} from "./backup.js";
import type { Ask, BackupState } from "./BackupPage.js";
import type { CopyState } from "./offsite.js";
import { CopyTag } from "./OffsiteSection.js";
import { Refusal, asError } from "./Refusal.js";

/** What an app adds to the list of backups or draws in its own way (#530). */
export interface BackupListSlots {
  /** The column "Content"; default the parts of the backup and how many items they hold. */
  readonly content?: ((entry: BackupEntry) => ReactNode) | undefined;
  /** The kind of a backup without metadata; default "only the backup file". */
  readonly onlyFile?: ((entry: BackupEntry) => ReactNode) | undefined;
  /** The column "Off site" per backup; default the state of the copy, with `offsiteApi`. */
  readonly offsite?: ((entry: BackupEntry) => ReactNode) | undefined;
  /**
   * More rows, e.g. backups that are only off site, sorted in by `start` (ISO). `cells` are the
   * cells of the row in the order of the head.
   */
  readonly rows?:
    | ReadonlyArray<{ readonly key: string; readonly start: string; readonly cells: ReactNode }>
    | undefined;
  /** Above the list, e.g. the state of other places. */
  readonly head?: ReactNode;
  /** In the bar beside "Select all", e.g. what can be done with the app's own rows. */
  readonly bar?: ReactNode;
  /** Below the list. */
  readonly foot?: ReactNode;
  /** Drawn after a download instead of the name, size and checksum of the file. */
  readonly downloaded?: ((entry: BackupEntry, close: () => void) => ReactNode) | undefined;
}

/** Starts the download with a fresh link of its own, so the list's click handler does not run again. */
function followLink(link: HTMLAnchorElement): void {
  const a = document.createElement("a");
  a.href = link.href;
  a.download = link.download;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

/**
 * The list of backups. From Ablago (motom001/dms), paths web/src/werkbank/SicherungListe.tsx and
 * SicherungWozu.tsx: a box per backup, "Select all" and "Delete selected (n)" with one question
 * for all (how many, from when to when, the space that is freed; when all are chosen, that no
 * local backup is left). Exactly the chosen ones are deleted (by name); what fails stays chosen and
 * stands with its reason above the list. Above it what the retention clears away by itself.
 * Download, check and delete per backup; "What for?" can be changed for backups made by hand.
 * With an off-site target (#201) a column says per backup whether its copy is there, on its way
 * or failed (then "Copy again").
 */
export function BackupList({
  answer,
  texts,
  api,
  state,
  ask,
  copies,
  copyAgain,
  slots = {},
  fresh = () => `/signin/fresh?next=${encodeURIComponent(location.pathname + location.search)}`,
  follow = followLink,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly ask: Ask;
  /** The off-site copy per backup (#201); without it no column. */
  readonly copies?: Readonly<Record<string, CopyState>> | undefined;
  /** Copies a backup off site again. */
  readonly copyAgain?: ((name: string) => Promise<void>) | undefined;
  /** What the app adds or draws in its own way. */
  readonly slots?: BackupListSlots | undefined;
  /** The address of the fresh sign-in, coming back here (for downloading). */
  readonly fresh?: (() => string) | undefined;
  /** Follows a download link once it may be followed; default a plain click on it. */
  readonly follow?: ((link: HTMLAnchorElement) => void) | undefined;
}) {
  const t = texts.t;
  const lang = texts.language;
  const { list, plan, status } = answer;
  const [copying, setCopying] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [failures, setFailures] = useState<Array<{ name: string; time: string; reason: string }>>(
    [],
  );
  const [checking, setChecking] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const [refused, setRefused] = useState<Error | null>(null);
  const running = answer.run?.status === "running" || answer.restore?.status === "running";
  const locked = running || busy !== null;
  const picked = list.filter((x) => chosen.has(x.name));
  const timeOf = (x: BackupEntry) => {
    const start = startOf(x);
    return start ? when(start, lang) : x.name;
  };
  const choose = (name: string, on: boolean) => {
    setChosen((now) => {
      const next = new Set(now);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  };

  /** Deletes the given backups in one request; what fails stays chosen, with its reason. */
  async function remove(names: readonly BackupEntry[]) {
    setMessage(null);
    setFailures([]);
    setBusy({ done: 0, total: names.length });
    try {
      const result = await api.remove(names.map((x) => x.name));
      const failed = result.failed.map((f) => {
        const entry = list.find((x) => x.name === f.name);
        return { name: f.name, time: entry ? timeOf(entry) : f.name, reason: said(f.error) };
      });
      setFailures(failed);
      setChosen(new Set(failed.map((f) => f.name)));
      if (result.deleted.length > 0)
        setMessage({
          tone: "good",
          text: t("workbench.backup.list.deleted", { count: result.deleted.length }),
        });
    } catch (error) {
      setMessage({ tone: "bad", text: (error as Error).message });
    } finally {
      setBusy(null);
      await state.reload();
    }
  }

  async function check(name: string) {
    setMessage(null);
    setChecking(name);
    try {
      const run = await api.check(name);
      state.setAnswer((a) => ({ ...a, run }));
      if (run.status !== "running") await state.reload();
    } catch (error) {
      setMessage({ tone: "bad", text: (error as Error).message });
    }
  }

  const all = picked.length === list.length && list.length > 0;
  const shown = downloaded ? list.find((x) => x.name === downloaded) : undefined;
  const r = plan.retention;
  const away = copies !== undefined || slots.offsite !== undefined;
  const lines = slots.rows?.length
    ? [
        ...list.map((entry) => ({ entry, start: startOf(entry) ?? entry.name })),
        ...slots.rows,
      ].sort((a, b) => b.start.localeCompare(a.start))
    : list.map((entry) => ({ entry }));
  const closeDownloaded = () => {
    setDownloaded(null);
  };
  const row = (x: BackupEntry) => (
    <Row
      key={x.name}
      entry={x}
      texts={texts}
      fingerprint={status.fingerprint}
      content={slots.content}
      on={chosen.has(x.name)}
      choose={(on) => {
        choose(x.name, on);
      }}
      failed={failures.some((f) => f.name === x.name)}
      offsite={
        slots.offsite ? (
          slots.offsite(x)
        ) : copies ? (
          <CopyTag
            copy={copies[x.name]}
            texts={texts}
            busy={copying !== null}
            {...(copyAgain
              ? {
                  copyAgain: () => {
                    setCopying(x.name);
                    copyAgain(x.name)
                      .catch((error: unknown) => {
                        setMessage({ tone: "bad", text: (error as Error).message });
                      })
                      .finally(() => {
                        setCopying(null);
                      });
                  },
                }
              : {})}
          />
        ) : undefined
      }
      kind={
        x.metadata ? (
          <KindWithReason entry={x} texts={texts} api={api} state={state} locked={locked} />
        ) : (
          <span className="ba-backup__quiet">
            {slots.onlyFile?.(x) ?? t("workbench.backup.list.only-file")}
          </span>
        )
      }
      actions={
        <>
          <a
            className="ba-button ba-button--secondary ba-button--small"
            href={api.fileUrl(x.name)}
            download
            onClick={(event) => {
              // Downloading needs a fresh sign-in (as in Ablago): ask first, then follow the link.
              if (event.defaultPrevented) return;
              event.preventDefault();
              const link = event.currentTarget;
              setRefused(null);
              void api.mayDownload(x.name).then(
                (may) => {
                  if (may === false) return;
                  setDownloaded(x.name);
                  follow(link);
                },
                (e: unknown) => {
                  setRefused(asError(e));
                },
              );
            }}
          >
            <span className="ba-button__label">{t("workbench.backup.list.download")}</span>
          </a>
          <Button
            small
            disabled={locked || (x.metadata === null && x.fingerprint === null)}
            busy={answer.run?.kind === "check" && running && checking === x.name}
            busyText={t("workbench.backup.list.checking")}
            onClick={() => void check(x.name)}
          >
            {t("workbench.backup.list.check")}
          </Button>
          <Button
            kind="danger"
            small
            icon={<Bin />}
            disabled={locked}
            onClick={() => {
              void (async () => {
                const question = t("workbench.backup.list.ask.one", { time: timeOf(x) });
                if (await ask(question, { yes: t("workbench.backup.list.delete"), danger: true }))
                  await remove([x]);
              })();
            }}
          >
            {t("workbench.backup.list.delete")}
          </Button>
        </>
      }
    />
  );

  return (
    <BackupSection id="list" title={t("workbench.backup.list.title")}>
      <p className="ba-backup__quiet">
        {status.keepOnlyNewest.effective
          ? t("workbench.backup.list.retention-newest")
          : t("workbench.backup.list.retention", {
              daily: plan.frequency === "daily" ? r.daily : 0,
              weekly: r.weekly,
              monthly: r.monthly,
            })}{" "}
        <a href="#backup-plan">{t("workbench.backup.list.retention-change")}</a>
      </p>
      <EarlierKey
        list={list}
        fingerprint={status.fingerprint}
        texts={texts}
        locked={locked}
        remove={(earlier) => {
          void (async () => {
            const question = t("workbench.backup.list.ask.earlier", { count: earlier.length });
            if (await ask(question, { yes: t("workbench.backup.list.delete"), danger: true }))
              await remove(earlier);
          })();
        }}
      />
      {slots.head}
      {lines.length === 0 ? (
        <p className="ba-backup__quiet">
          {t("workbench.backup.list.empty", { folder: status.location.folder })}
        </p>
      ) : (
        <>
          <div className="ba-backup__bar">
            <label className="ba-backup__check">
              <input
                type="checkbox"
                disabled={locked || list.length === 0}
                checked={all}
                onChange={(e) => {
                  setChosen(e.currentTarget.checked ? new Set(list.map((x) => x.name)) : new Set());
                }}
              />
              {t("workbench.backup.list.all")}
            </label>
            {picked.length > 0 && (
              <Button
                kind="danger"
                small
                icon={<Bin />}
                disabled={locked}
                onClick={() => {
                  void (async () => {
                    const question = deleteQuestion(picked, all, texts);
                    const yes = t("workbench.backup.list.delete");
                    if (await ask(question, { yes, danger: true })) await remove(picked);
                  })();
                }}
              >
                {t("workbench.backup.list.delete-chosen", { count: picked.length })}
              </Button>
            )}
            {slots.bar}
          </div>
          {busy && (
            <div role="status" className="ba-backup__progress">
              <p>
                {t("workbench.backup.list.deleting", {
                  done: busy.done + 1,
                  total: busy.total,
                })}
              </p>
              <progress max={busy.total} value={busy.done} />
            </div>
          )}
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
          <Refusal error={refused} texts={texts} fresh={fresh} />
          {failures.length > 0 && (
            <div className="ba-backup__failures" role="alert">
              <p>{t("workbench.backup.list.not-deleted", { count: failures.length })}</p>
              <ul>
                {failures.map((f) => (
                  <li key={f.name}>
                    {f.time}: {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="ba-backup__scroll">
            <table className="ba-backup__table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="ba-sr">{t("workbench.backup.list.selection")}</span>
                  </th>
                  <th scope="col">{t("workbench.backup.list.time")}</th>
                  <th scope="col">{t("workbench.backup.list.kind")}</th>
                  <th scope="col" className="ba-backup__right">
                    {t("workbench.backup.list.size")}
                  </th>
                  <th scope="col">{t("workbench.backup.list.content")}</th>
                  <th scope="col">{t("workbench.backup.list.checksum")}</th>
                  <th scope="col">{t("workbench.backup.list.test")}</th>
                  {away && <th scope="col">{t("workbench.backup.list.offsite")}</th>}
                  <th scope="col">
                    <span className="ba-sr">{t("workbench.backup.list.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) =>
                  "cells" in line ? <tr key={line.key}>{line.cells}</tr> : row(line.entry),
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      {slots.foot}
      {shown &&
        (slots.downloaded ? (
          slots.downloaded(shown, closeDownloaded)
        ) : (
          <Downloaded entry={shown} texts={texts} close={closeDownloaded} />
        ))}
      <p className="ba-backup__quiet">{t("workbench.backup.list.check-help")}</p>
    </BackupSection>
  );
}

function Bin() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path
        d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Backups made with an earlier key need the emergency sheet of that time; one button deletes them
 * all, after a question.
 */
function EarlierKey({
  list,
  fingerprint,
  texts,
  locked,
  remove,
}: {
  readonly list: readonly BackupEntry[];
  readonly fingerprint: string | null;
  readonly texts: Texts;
  readonly locked: boolean;
  readonly remove: (earlier: readonly BackupEntry[]) => void;
}) {
  const earlier = list.filter(
    (x) => x.metadata && fingerprint && x.metadata.encryption.fingerprint !== fingerprint,
  );
  if (earlier.length === 0) return null;
  const count = earlier.length;
  return (
    <Notice tone="info">
      <p>{texts.t("workbench.backup.list.earlier", { count })}</p>
      <Button
        kind="danger"
        small
        icon={<Bin />}
        disabled={locked}
        onClick={() => {
          remove(earlier);
        }}
      >
        {texts.t("workbench.backup.list.earlier-delete")}
      </Button>
    </Notice>
  );
}

/** A row: box, facts, Download · Check · Delete. */
function Row({
  entry,
  texts,
  fingerprint,
  content,
  on,
  choose,
  failed,
  kind,
  offsite,
  actions,
}: {
  readonly entry: BackupEntry;
  readonly texts: Texts;
  readonly fingerprint: string | null;
  readonly content: BackupListSlots["content"];
  readonly on: boolean;
  readonly choose: (on: boolean) => void;
  readonly failed: boolean;
  readonly kind: ReactNode;
  /** The off-site copy's state; undefined: no column. */
  readonly offsite?: ReactNode;
  readonly actions: ReactNode;
}) {
  const t = texts.t;
  const lang = texts.language;
  const m = entry.metadata;
  const start = startOf(entry);
  const time = start ? when(start, lang) : entry.name;
  const items = m ? m.sources.reduce((sum, s) => sum + (s.counts.items ?? 0), 0) : null;
  const earlier = m && fingerprint && m.encryption.fingerprint !== fingerprint;
  return (
    <tr data-chosen={on || undefined}>
      <td>
        <label className="ba-backup__box">
          <input
            type="checkbox"
            checked={on}
            aria-label={t("workbench.backup.list.choose", { time })}
            onChange={(e) => {
              choose(e.currentTarget.checked);
            }}
          />
        </label>
      </td>
      <td title={entry.name}>
        {time}
        {failed && (
          <>
            {" "}
            <Tag tone="bad" small>
              {t("workbench.backup.list.not-deleted-tag")}
            </Tag>
          </>
        )}
      </td>
      <td>
        {kind}
        {earlier && (
          <>
            {" "}
            <Tag
              tone="warn"
              small
              title={t("workbench.backup.list.earlier-key-help", {
                fingerprint: m.encryption.fingerprint,
              })}
            >
              {t("workbench.backup.list.earlier-key")}
            </Tag>
          </>
        )}
      </td>
      <td className="ba-backup__right">{size(entry.bytes, lang)}</td>
      <td>
        {content ? (
          content(entry)
        ) : m ? (
          <>
            {m.sources.map((s) => s.name).join(", ")}
            {items !== null && items > 0 && (
              <span className="ba-backup__quiet">
                {" "}
                · {t("workbench.backup.list.items", { count: items })}
              </span>
            )}
          </>
        ) : (
          "–"
        )}
      </td>
      <td>
        {entry.check ? (
          <Tag
            tone={entry.check.ok ? "good" : "bad"}
            small
            title={t("workbench.backup.list.checked", { time: when(entry.check.at, lang) })}
          >
            {entry.check.ok
              ? t("workbench.backup.list.unchanged")
              : t("workbench.backup.list.differs")}
          </Tag>
        ) : (
          <span className="ba-backup__quiet">–</span>
        )}
      </td>
      <td>
        {entry.test ? (
          <Tag
            tone={entry.test.ok ? "good" : "bad"}
            small
            title={`${when(entry.test.at, lang)}: ${entry.test.info}`}
          >
            {entry.test.ok ? t("workbench.backup.list.fine") : t("workbench.backup.list.error")}
          </Tag>
        ) : (
          <span className="ba-backup__quiet">–</span>
        )}
      </td>
      {offsite !== undefined && <td>{offsite}</td>}
      <td>
        <span className="ba-backup__actions">{actions}</span>
      </td>
    </tr>
  );
}

/**
 * Kind with "What for?": "by hand" and the name below it, automatic ones say "automatic". "Change
 * “What for?”" opens the field in the same place.
 */
function KindWithReason({
  entry,
  texts,
  api,
  state,
  locked,
}: {
  readonly entry: BackupEntry;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly locked: boolean;
}) {
  const t = texts.t;
  const m = entry.metadata!;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(m.reason ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  if (!open)
    return (
      <span className="ba-backup__kind">
        <span>{kindText(m, texts)}</span>
        {m.reason && <span className="ba-backup__reason">{quoted(m.reason, texts)}</span>}
        {m.kind === "manual" && (
          <span>
            <Button
              kind="link"
              small
              disabled={locked}
              onClick={() => {
                setText(m.reason ?? "");
                setProblem(null);
                setOpen(true);
              }}
            >
              {t("workbench.backup.list.reason-change")}
            </Button>
          </span>
        )}
      </span>
    );
  return (
    <form
      className="ba-backup__kind"
      onSubmit={(e) => {
        e.preventDefault();
        setSending(true);
        setProblem(null);
        api
          .setReason(entry.name, text)
          .then(async () => {
            setOpen(false);
            await state.reload();
          })
          .catch((error: unknown) => {
            setProblem((error as Error).message);
          })
          .finally(() => {
            setSending(false);
          });
      }}
    >
      <label className="ba-backup__field">
        <span>{t("workbench.backup.list.reason")}</span>
        <input
          value={text}
          maxLength={REASON_MAX}
          // The field opens on request: the focus belongs there.
          autoFocus
          onChange={(e) => {
            setText(e.currentTarget.value);
          }}
        />
        <small>{t("workbench.backup.list.reason-empty")}</small>
      </label>
      {problem && <Notice tone="bad">{problem}</Notice>}
      <span className="ba-backup__actions">
        <Button kind="primary" small type="submit" busy={sending}>
          {t("workbench.backup.list.reason-save")}
        </Button>
        <Button
          small
          onClick={() => {
            setOpen(false);
          }}
        >
          {t("workbench.backup.list.reason-cancel")}
        </Button>
      </span>
    </form>
  );
}

/**
 * After "Download": the emergency sheet, size and checksum to check the copy later. The file is
 * enough to restore; only the key must be kept apart.
 */
function Downloaded({
  entry,
  texts,
  close,
}: {
  readonly entry: BackupEntry;
  readonly texts: Texts;
  readonly close: () => void;
}) {
  const t = texts.t;
  const lang = texts.language;
  const start = startOf(entry);
  return (
    <div className="ba-backup__downloaded" role="status">
      <p>
        <strong>{t("workbench.backup.download.sheet")}</strong>{" "}
        {t("workbench.backup.download.text", { time: start ? when(start, lang) : entry.name })}
      </p>
      <Facts
        framed={false}
        rows={[
          {
            label: t("workbench.backup.download.file"),
            value: <code>{entry.metadata?.file ?? entry.name}</code>,
          },
          {
            label: t("workbench.backup.list.size"),
            value: t("workbench.backup.download.size", {
              size: size(entry.bytes, lang),
              exact: entry.bytes.toLocaleString(lang),
            }),
          },
          {
            label: t("workbench.backup.download.sha256"),
            value: entry.metadata?.sha256 ? (
              <code className="ba-backup__hash">{entry.metadata.sha256}</code>
            ) : (
              t("workbench.backup.download.missing")
            ),
          },
        ]}
      />
      <p>{t("workbench.backup.download.one-file")}</p>
      <Button small onClick={close}>
        {t("workbench.backup.download.close")}
      </Button>
    </div>
  );
}
