import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Notice } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import {
  BackupSection,
  BackupSectionViewProvider,
  type BackupSectionView,
} from "./BackupSection.js";
import { backupApi, type BackupApi } from "./api.js";
import {
  backupLine,
  backupNotices,
  REASON_MAX,
  said,
  size,
  weekday,
  when,
  type BackupAnswer,
  type BackupMetadata,
} from "./backup.js";
import { BackupList, type BackupListSlots } from "./BackupList.js";
import type { BackupOnOffView } from "./OnOff.js";
import type { BackupSaving } from "./SaveSlot.js";
import { Schedule } from "./Schedule.js";
import { TestRestore } from "./TestRestore.js";
import { Location, Offsite, Storage, type FactRows } from "./Storage.js";
import { Restore } from "./Restore.js";
import { offsiteApi } from "./offsite.js";
import { OffsiteSection, useOffsite } from "./OffsiteSection.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Keep data safe → Backup (#200). From Ablago (motom001/dms), paths
 * web/src/werkbank/Sicherung.tsx, sicherung/SicherungPanel.tsx, sicherung/zustand.ts and
 * Wiederherstellung.tsx: the state in one line and the notices, back up now with progress and
 * "What for?", the list with download, check and delete, the test restore with its traffic light,
 * schedule and retention, storage space and location, the off-site copy (#201: built in with
 * `offsiteApi`, or any part in the `offsite` slot) and the restore on the running system, with the
 * key from the emergency sheet when the backup needs another one (#202). Talks to the routes of `@basis-app/server`'s backup part.
 *
 * While a backup, check or test runs the page asks every second for its progress, then reloads.
 */
export interface BackupPageProps {
  readonly texts: Texts;
  /** Start of the backup routes; default "/api/backup". */
  readonly api?: string;
  /**
   * Calls the backup in the app's own way instead of the routes at `api` (#530), e.g. when the
   * app's routes have other names. Keep it the same object between renders.
   */
  readonly routes?: BackupApi;
  /** Draws each section, e.g. folding ones with a jump bar in `top` (#530). */
  readonly section?: BackupSectionView;
  /**
   * The state of the backup, held by the app (#530), e.g. because its overview shows it too; then
   * the page neither loads nor asks for progress itself. Needs `routes`.
   */
  readonly state?: BackupState;
  /** Instead of the head of the page with title, help and what a backup holds. */
  readonly head?: ReactNode;
  /** Instead of the built-in notices, for an app that has its own (#530). */
  readonly notices?: ReactNode;
  /** Between the notices and the first section, e.g. a jump bar. */
  readonly top?: ReactNode;
  /** More parts of the line with the state, before and after the built-in ones (#530). */
  readonly stateBefore?: readonly ReactNode[];
  readonly stateAfter?: readonly ReactNode[];
  /** The app's own save bar for both schedules (#530). */
  readonly saving?: BackupSaving;
  /** The app's own switch for both schedules (#530). */
  readonly onOff?: BackupOnOffView;
  /** What the app adds to the list of backups (#530). */
  readonly list?: BackupListSlots;
  /** Instead of the size of the data today, e.g. per part with the app's own names. */
  readonly storageFacts?: FactRows;
  /** More facts about the folder of the backups. */
  readonly locationFacts?: FactRows;
  /** Instead of the built-in restore, for an app that has its own (#530). */
  readonly restore?: ReactNode;
  /** The ending of a backup file that can be uploaded; default ".backup". */
  readonly fileEnding?: string;
  /** Link to the page in the manual (#53). */
  readonly help?: string;
  readonly narrow?: boolean;
  /** Tests and demos pass their own; default `fetch`. */
  readonly fetcher?: typeof fetch;
  /** Where the emergency sheet is downloaded (#71); without it no link. */
  readonly emergencySheetHref?: string;
  /** Another off-site part plugs in here; without it and without `offsiteApi` a short note. */
  readonly offsite?: ReactNode;
  /**
   * Start of the off-site routes (`offsiteRoutes` of `@basis-app/server`, usually
   * "/api/backup/offsite", #201): with it the page shows the target, the state of every copy and
   * the backups found off site.
   */
  readonly offsiteApi?: string;
  /** The page to confirm a fresh sign-in; `?next=` is added. Default "/signin/fresh". */
  readonly freshHref?: string;
  /** Where the fresh sign-in leads back to; default the current address. */
  readonly here?: () => string;
  /** Asks before deleting and restoring; default `window.confirm`. */
  readonly ask?: (question: string) => boolean | Promise<boolean>;
  /** Follows a download link once it may be followed; default a plain click on it. */
  readonly follow?: (link: HTMLAnchorElement) => void;
  /** Progress is asked for every … ms while something runs. Default 1000. */
  readonly every?: number;
}

export type Ask = (question: string) => boolean | Promise<boolean>;

export interface BackupState {
  readonly answer: BackupAnswer | null;
  readonly failed: boolean;
  readonly reload: () => Promise<void>;
  readonly setAnswer: (update: (a: BackupAnswer) => BackupAnswer) => void;
}

/**
 * Loads the backup and follows a running backup, check or test second by second. `null`: the app
 * holds the state itself, nothing is loaded.
 */
export function useBackup(api: BackupApi | null, every = 1000): BackupState {
  const [answer, setAnswer] = useState<BackupAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!api) return;
    try {
      setAnswer(await api.load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const running = answer?.run?.status === "running";
  useEffect(() => {
    if (!api || !running || !every) return;
    const timer = setInterval(() => {
      api.run().then(
        (run) => {
          setAnswer((a) => (a ? { ...a, run } : a));
          if (run?.status !== "running") void reload();
        },
        () => {},
      );
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [running, every, api, reload]);
  const restoring = answer?.restore?.status === "running";
  useEffect(() => {
    if (!api || !restoring || !every) return;
    const timer = setInterval(() => {
      api.test().then(
        (restore) => {
          setAnswer((a) => (a ? { ...a, restore } : a));
          if (restore?.status !== "running") void reload();
        },
        () => {},
      );
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [restoring, every, api, reload]);
  return {
    answer,
    failed,
    reload,
    setAnswer: (update) => {
      setAnswer((a) => (a ? update(a) : a));
    },
  };
}

export function BackupPage({
  texts,
  api = "/api/backup",
  routes: ownRoutes,
  section,
  state: ownState,
  head,
  notices,
  top,
  stateBefore,
  stateAfter,
  saving,
  onOff,
  list,
  storageFacts,
  locationFacts,
  restore,
  fileEnding = ".backup",
  help,
  narrow = false,
  fetcher = browserFetch,
  emergencySheetHref,
  offsite,
  offsiteApi: offsitePrefix,
  freshHref = "/signin/fresh",
  here = () => `${location.pathname}${location.search}${location.hash}`,
  ask = (question) => window.confirm(question),
  follow,
  every = 1000,
}: BackupPageProps) {
  // The fetcher of a caller may change on every render; the routes stay the same.
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const routes = useMemo(
    () => ownRoutes ?? backupApi(api, (input, init) => latest.current(input, init), texts.language),
    [api, ownRoutes, texts.language],
  );
  const loaded = useBackup(ownState ? null : routes, every);
  const state = ownState ?? loaded;
  const offsiteRoutes = useMemo(
    () =>
      offsitePrefix
        ? offsiteApi(offsitePrefix, (input, init) => latest.current(input, init), texts.language)
        : null,
    [offsitePrefix, texts.language],
  );
  const away = useOffsite(offsiteRoutes, every, state);
  const fresh = () => `${freshHref}?next=${encodeURIComponent(here())}`;
  const t = texts.t;
  const { answer, failed } = state;
  const copies =
    away.answer && (away.answer.status.configured || Object.keys(away.answer.copies).length > 0)
      ? away.answer.copies
      : undefined;

  return (
    <div className="ba-wb-page ba-backup">
      {head === undefined ? (
        <PageHead
          title={t("workbench.backup.title")}
          {...(help ? { help } : {})}
          narrow={narrow}
          texts={texts}
        >
          <p>{t("workbench.backup.lead")}</p>
        </PageHead>
      ) : (
        head
      )}
      {failed && <Notice tone="bad">{t("workbench.backup.failed")}</Notice>}
      {!answer && !failed && <p className="ba-backup__quiet">{t("workbench.backup.loading")}</p>}
      {failed && !answer && restore !== undefined && (
        <BackupSection id="restore" title={t("workbench.backup.restore.title")}>
          {restore}
        </BackupSection>
      )}
      {answer && (
        <BackupSectionViewProvider value={section ?? null}>
          {notices ?? (
            <Notices
              answer={answer}
              texts={texts}
              {...(emergencySheetHref ? { emergencySheetHref } : {})}
            />
          )}
          {top}
          <BackupNow
            answer={answer}
            texts={texts}
            api={routes}
            state={state}
            fileEnding={fileEnding}
            before={stateBefore}
            after={stateAfter}
          />
          <BackupList
            answer={answer}
            texts={texts}
            api={routes}
            state={state}
            ask={ask}
            fresh={fresh}
            follow={follow}
            slots={list}
            copies={copies}
            copyAgain={
              offsiteRoutes
                ? async (name) => {
                    await offsiteRoutes.copy(name);
                    await away.reload();
                  }
                : undefined
            }
          />
          <TestRestore
            answer={answer}
            texts={texts}
            api={routes}
            state={state}
            saving={saving}
            onOff={onOff}
          />
          <Schedule
            key={JSON.stringify(answer.plan)}
            answer={answer}
            texts={texts}
            api={routes}
            state={state}
            saving={saving}
            onOff={onOff}
            {...(emergencySheetHref ? { emergencySheetHref } : {})}
          />
          <Storage answer={answer} texts={texts} facts={storageFacts} />
          <Location answer={answer} texts={texts} facts={locationFacts} />
          <Offsite texts={texts}>
            {offsite ??
              (offsiteRoutes && (
                <OffsiteSection
                  texts={texts}
                  api={offsiteRoutes}
                  state={away}
                  backup={state}
                  ask={ask}
                  fresh={fresh}
                  locked={answer.run?.status === "running" || answer.restore?.status === "running"}
                />
              ))}
          </Offsite>
          {restore === undefined ? (
            <Restore
              answer={answer}
              texts={texts}
              api={routes}
              state={state}
              ask={ask}
              fresh={fresh}
            />
          ) : (
            <BackupSection id="restore" title={t("workbench.backup.restore.title")}>
              {restore}
            </BackupSection>
          )}
        </BackupSectionViewProvider>
      )}
    </div>
  );
}

/** The notices about the backup, as on the overview. */
function Notices({
  answer,
  texts,
  emergencySheetHref,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly emergencySheetHref?: string;
}) {
  const notices = backupNotices(
    answer.status,
    answer.storage,
    emergencySheetHref ? { emergencySheetHref } : {},
  );
  if (notices.length === 0) return null;
  return (
    <div className="ba-backup__notices">
      {notices.map((n) => (
        <Notice key={n.key} tone={n.level}>
          {texts.t(n.text.key, n.text.values)}
          {n.key === "backup.emergency-sheet" && emergencySheetHref && (
            <>
              {" "}
              <a href={emergencySheetHref}>
                {texts.t("workbench.backup.notice.emergency-sheet.go")}
              </a>
            </>
          )}
        </Notice>
      ))}
    </div>
  );
}

/** The state in one line: last backup, how many, next by schedule, free space. */
function StateLine({
  answer,
  texts,
  before = [],
  after = [],
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly before?: readonly ReactNode[] | undefined;
  readonly after?: readonly ReactNode[] | undefined;
}) {
  const t = texts.t;
  const lang = texts.language;
  const { status, storage, plan, list } = answer;
  const parts: ReactNode[] = [
    ...before,
    <>
      {t("workbench.backup.status.last", {
        time: status.last ? when(status.last.end, lang) : t("workbench.backup.status.none"),
      })}
      {(status.failure || status.tooOld) && (
        <span className="ba-backup__bad">
          {" "}
          {t(status.failure ? "workbench.backup.status.failed" : "workbench.backup.status.old")}
        </span>
      )}
    </>,
    t("workbench.backup.status.count", {
      count: list.length,
      size: size(storage.backupsBytes, lang),
    }),
    plan.active
      ? plan.frequency === "daily"
        ? t("workbench.backup.status.next-daily", { time: plan.time })
        : t("workbench.backup.status.next-weekly", {
            day: weekday(plan.weekday, texts),
            time: plan.time,
          })
      : t("workbench.backup.status.off"),
    <>
      {storage.free === null
        ? t("workbench.backup.status.free-unknown")
        : t("workbench.backup.status.free", { size: size(storage.free, lang) })}
      {storage.low && <span className="ba-backup__bad"> {t("workbench.backup.status.tight")}</span>}
    </>,
    ...after,
  ];
  return (
    <p className="ba-backup__state">
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {part}
        </span>
      ))}
    </p>
  );
}

/**
 * "Back up now": the state in one line, progress or the button with "What for?", the result under
 * the button; the message after the end names the backup that was just made.
 */
function BackupNow({
  answer,
  texts,
  api,
  state,
  fileEnding,
  before,
  after,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly fileEnding: string;
  readonly before: readonly ReactNode[] | undefined;
  readonly after: readonly ReactNode[] | undefined;
}) {
  const t = texts.t;
  const lang = texts.language;
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const run = answer.run;
  const running = run?.status === "running";
  const result =
    run?.kind === "backup" && run.status === "done"
      ? (run.result as BackupMetadata | undefined)
      : undefined;

  const start = async () => {
    setProblem(null);
    setSending(true);
    try {
      const started = await api.now(reason.trim() || undefined);
      setReason("");
      state.setAnswer((a) => ({ ...a, run: started }));
      if (started.status !== "running") await state.reload();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setSending(false);
    }
  };

  // A downloaded backup put back into the folder (#204), e.g. on a new machine.
  const send = api.upload;
  const upload =
    send &&
    (async (file: File) => {
      setProblem(null);
      setUploaded(null);
      setUploading(true);
      try {
        const entry = await send(file, file.name);
        setUploaded(entry.name);
        await state.reload();
      } catch (error) {
        setProblem((error as Error).message);
      } finally {
        setUploading(false);
        if (picker.current) picker.current.value = "";
      }
    });

  return (
    <BackupSection id="now" title={t("workbench.backup.now.title")}>
      <StateLine answer={answer} texts={texts} before={before} after={after} />
      {running && run ? (
        <div className="ba-backup__progress" role="status">
          <p>
            <strong>{said(run.title)}</strong> – {said(run.step)}
          </p>
          <progress max={Math.max(run.total, run.bytes, 1)} value={run.bytes} />
          <p className="ba-backup__quiet">
            {t("workbench.backup.now.progress", {
              size: size(run.bytes, lang),
              of: run.total ? t("workbench.backup.now.of", { size: size(run.total, lang) }) : "",
              time: when(run.started, lang),
            })}
          </p>
        </div>
      ) : (
        <form
          className="ba-backup__form"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <p className="ba-backup__quiet">{t("workbench.backup.now.lead")}</p>
          <label className="ba-backup__field">
            <span>{t("workbench.backup.now.reason")}</span>
            <input
              name="reason"
              value={reason}
              maxLength={REASON_MAX}
              onChange={(e) => {
                setReason(e.currentTarget.value);
              }}
            />
            <small>{t("workbench.backup.now.reason-help")}</small>
          </label>
          <div>
            <Button
              kind="primary"
              type="submit"
              busy={sending}
              disabled={!answer.status.key}
              title={answer.status.key ? undefined : t("workbench.backup.now.no-key")}
            >
              {t("workbench.backup.now.start")}
            </Button>{" "}
            {upload && (
              <>
                {" "}
                <Button
                  busy={uploading}
                  title={t("workbench.backup.upload.help")}
                  onClick={() => picker.current?.click()}
                >
                  {t("workbench.backup.upload.start")}
                </Button>
                <input
                  ref={picker}
                  type="file"
                  accept={fileEnding}
                  hidden
                  aria-label={t("workbench.backup.upload.start")}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file) void upload(file);
                  }}
                />
              </>
            )}
          </div>
          {uploaded && (
            <Notice tone="good">{t("workbench.backup.upload.done", { name: uploaded })}</Notice>
          )}
          {run?.kind === "backup" && run.status === "failed" && (
            <Notice tone="bad">
              {t("workbench.backup.now.failed", { title: said(run.title), error: said(run.error) })}
            </Notice>
          )}
          {run?.kind === "backup" && run.status === "done" && (
            <Notice tone="good">
              {result?.start
                ? t("workbench.backup.now.done-with", {
                    title: said(run.title),
                    time: run.ended ? when(run.ended, lang) : "",
                    backup: backupLine(result, texts),
                  })
                : t("workbench.backup.now.done", {
                    title: said(run.title),
                    time: run.ended ? when(run.ended, lang) : "",
                  })}
            </Notice>
          )}
        </form>
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
    </BackupSection>
  );
}
