import { useCallback, useEffect, useState } from "react";
import { Button, Facts, Notice, Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { said, size, when } from "./backup.js";
import type { Ask, BackupState } from "./BackupPage.js";
import {
  offsiteNotices,
  type CopyState,
  type OffsiteAnswer,
  type OffsiteApi,
  type OffsiteTarget,
  type OffsiteTargetInput,
  type OffsiteTest,
  type RemoteBackup,
} from "./offsite.js";
import { asError, Refusal } from "./Refusal.js";

/**
 * The off-site copy on the backup page (#201). From Ablago (motom001/dms), paths
 * web/src/werkbank/SicherungEntfernt.tsx and sicherung/Abschnitte.tsx (Extern): the target
 * (WebDAV address, folder, user, password, checking, retention at the target), "Test connection"
 * with the stored settings, the state of the last copy and the notices, and the backups found at
 * the target with "Fetch back". Saving or removing the target needs a fresh sign-in. The state of
 * each backup's copy stands in the list of backups.
 */
export interface OffsiteState {
  readonly answer: OffsiteAnswer | null;
  readonly failed: boolean;
  readonly reload: () => Promise<void>;
}

/** Loads the off-site state and follows a running fetch back second by second. */
export function useOffsite(
  api: OffsiteApi | null,
  every: number,
  backup: Pick<BackupState, "reload">,
): OffsiteState {
  const [answer, setAnswer] = useState<OffsiteAnswer | null>(null);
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
  const fetching = answer?.status.fetch?.status === "running";
  const backupReload = backup.reload;
  useEffect(() => {
    if (!api || !fetching || !every) return;
    const timer = setInterval(() => {
      api.fetchRun().then(
        (run) => {
          setAnswer((a) => (a ? { ...a, status: { ...a.status, fetch: run } } : a));
          if (run?.status !== "running") void Promise.all([reload(), backupReload()]);
        },
        () => {},
      );
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [api, fetching, every, reload, backupReload]);
  return { answer, failed, reload };
}

/** The state of one backup's copy, as a tag in the list of backups. */
export function CopyTag({
  copy,
  texts,
  busy,
  copyAgain,
}: {
  readonly copy: CopyState | undefined;
  readonly texts: Texts;
  readonly busy: boolean;
  readonly copyAgain?: () => void;
}) {
  const t = texts.t;
  const lang = texts.language;
  if (!copy) return <span className="ba-backup__quiet">–</span>;
  if (copy.status === "copied")
    return (
      <Tag
        tone="good"
        small
        title={t("workbench.backup.offsite.copy.copied-help", {
          time: when(copy.at, lang),
          how: t(`workbench.backup.offsite.verify.${copy.verified ?? "size"}-done`),
        })}
      >
        {t("workbench.backup.offsite.copy.copied")}
      </Tag>
    );
  if (copy.status === "in-transit") {
    const share =
      copy.total && copy.bytes !== undefined
        ? ` ${String(Math.floor((copy.bytes / Math.max(copy.total, 1)) * 100))} %`
        : "";
    const help = [
      copy.reason ? said(copy.reason) : null,
      copy.nextTry
        ? t("workbench.backup.offsite.copy.next-try", { time: when(copy.nextTry, lang) })
        : null,
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <Tag tone={copy.reason ? "warn" : "info"} small {...(help ? { title: help } : {})}>
        {t("workbench.backup.offsite.copy.in-transit")}
        {share}
      </Tag>
    );
  }
  return (
    <span className="ba-backup__kind">
      <Tag tone="bad" small {...(copy.reason ? { title: said(copy.reason) } : {})}>
        {t("workbench.backup.offsite.copy.failed")}
      </Tag>
      {copyAgain && (
        <span>
          <Button kind="link" small disabled={busy} onClick={copyAgain}>
            {t("workbench.backup.offsite.copy.again")}
          </Button>
        </span>
      )}
    </span>
  );
}

const EMPTY: OffsiteTargetInput = {
  url: "",
  folder: "",
  user: "",
  password: "",
  enabled: true,
  deleteOld: false,
  retention: { daily: 7, weekly: 4, monthly: 3 },
  verify: "size",
};

const formOf = (target: OffsiteTarget | null): OffsiteTargetInput =>
  target
    ? {
        url: target.url,
        folder: target.folder,
        user: target.user,
        password: "",
        enabled: target.enabled,
        deleteOld: target.deleteOld,
        retention: target.retention,
        verify: target.verify,
      }
    : EMPTY;

export function OffsiteSection({
  texts,
  api,
  state,
  backup,
  ask,
  fresh,
  locked,
}: {
  readonly texts: Texts;
  readonly api: OffsiteApi;
  readonly state: OffsiteState;
  readonly backup: BackupState;
  readonly ask: Ask;
  readonly fresh: () => string;
  /** A backup, check or restore runs. */
  readonly locked: boolean;
}) {
  const t = texts.t;
  const { answer } = state;
  // Kept here: saving reloads the target, and the form starts afresh with it.
  const [saved, setSaved] = useState(false);
  if (state.failed && !answer)
    return <Notice tone="bad">{t("workbench.backup.offsite.failed")}</Notice>;
  if (!answer) return <p className="ba-backup__quiet">{t("workbench.backup.loading")}</p>;
  const notices = offsiteNotices(answer.status);
  return (
    <>
      <p className="ba-backup__quiet">{t("workbench.backup.offsite.lead")}</p>
      {notices.length > 0 && (
        <div className="ba-backup__notices">
          {notices.map((n) => (
            <Notice key={n.key} tone={n.level}>
              {texts.t(n.text.key, n.text.values)}
            </Notice>
          ))}
        </div>
      )}
      {answer.status.configured && <OffsiteFacts answer={answer} texts={texts} />}
      <TargetForm
        key={JSON.stringify(answer.target)}
        answer={answer}
        texts={texts}
        api={api}
        state={state}
        ask={ask}
        fresh={fresh}
        saved={saved}
        setSaved={setSaved}
      />
      {answer.status.configured && (
        <Remote
          texts={texts}
          api={api}
          state={state}
          backup={backup}
          fresh={fresh}
          locked={locked}
        />
      )}
    </>
  );
}

/** Target, last copy and last test in a few lines. */
function OffsiteFacts({
  answer,
  texts,
}: {
  readonly answer: OffsiteAnswer;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const lang = texts.language;
  const { status } = answer;
  const test = status.lastTest;
  return (
    <Facts
      framed={false}
      rows={[
        {
          label: t("workbench.backup.offsite.target"),
          value: <code>{status.target ?? answer.target?.url ?? "–"}</code>,
        },
        {
          label: t("workbench.backup.offsite.after-each"),
          value: status.enabled ? t("workbench.backup.yes") : t("workbench.backup.offsite.off"),
        },
        {
          label: t("workbench.backup.offsite.last"),
          value: status.last
            ? t("workbench.backup.offsite.last-value", {
                backup: when(status.last.start, lang),
                time: when(status.last.at, lang),
                how: t(`workbench.backup.offsite.verify.${status.last.verified ?? "size"}-done`),
              })
            : t("workbench.backup.offsite.last-none"),
        },
        {
          label: t("workbench.backup.offsite.last-test"),
          value: test ? (
            <>
              <Tag tone={test.ok ? "good" : "bad"} small>
                {test.ok
                  ? t("workbench.backup.offsite.test-ok")
                  : t("workbench.backup.offsite.test-failed")}
              </Tag>{" "}
              {when(test.at, lang)} · {said(test.message)}
            </>
          ) : (
            t("workbench.backup.offsite.test-never")
          ),
        },
      ]}
    />
  );
}

/** The target: address, folder, user, password, switches; save, test, remove. */
function TargetForm({
  answer,
  texts,
  api,
  state,
  ask,
  fresh,
  saved,
  setSaved,
}: {
  readonly answer: OffsiteAnswer;
  readonly texts: Texts;
  readonly api: OffsiteApi;
  readonly state: OffsiteState;
  readonly ask: Ask;
  readonly fresh: () => string;
  readonly saved: boolean;
  readonly setSaved: (saved: boolean) => void;
}) {
  const t = texts.t;
  const target = answer.target;
  const [form, setForm] = useState<OffsiteTargetInput>(() => formOf(target));
  const [problem, setProblem] = useState<Error | null>(null);
  const [working, setWorking] = useState<"save" | "test" | "remove" | null>(null);
  const [tested, setTested] = useState<OffsiteTest | null>(null);
  const changed = JSON.stringify(form) !== JSON.stringify(formOf(target));
  const set = (part: Partial<OffsiteTargetInput>) => {
    setSaved(false);
    setForm((f) => ({ ...f, ...part }));
  };
  const retention = (level: keyof OffsiteTargetInput["retention"], value: string) => {
    set({ retention: { ...form.retention, [level]: Math.max(0, Math.round(Number(value) || 0)) } });
  };

  async function act(what: "save" | "test" | "remove", work: () => Promise<void>) {
    setProblem(null);
    setTested(null);
    setSaved(false);
    setWorking(what);
    try {
      await work();
    } catch (error) {
      setProblem(asError(error));
    } finally {
      setWorking(null);
    }
  }

  const save = () =>
    act("save", async () => {
      const { password, ...rest } = form;
      await api.save(password ? { ...rest, password } : rest);
      setSaved(true);
      await state.reload();
    });

  return (
    <form
      className="ba-backup__form"
      aria-labelledby="backup-offsite-target"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3 id="backup-offsite-target">{t("workbench.backup.offsite.form.title")}</h3>
      <div className="ba-backup__grid">
        <label className="ba-backup__field ba-backup__wide">
          <span>{t("workbench.backup.offsite.form.url")}</span>
          <input
            name="url"
            type="url"
            value={form.url}
            placeholder="https://cloud.example.org/remote.php/dav/files/sam/"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              set({ url: e.currentTarget.value });
            }}
          />
          <small>{t("workbench.backup.offsite.form.url-help")}</small>
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.offsite.form.folder")}</span>
          <input
            name="folder"
            value={form.folder}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              set({ folder: e.currentTarget.value });
            }}
          />
          <small>{t("workbench.backup.offsite.form.folder-help")}</small>
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.offsite.form.user")}</span>
          <input
            name="user"
            value={form.user}
            autoComplete="off"
            onChange={(e) => {
              set({ user: e.currentTarget.value });
            }}
          />
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.offsite.form.password")}</span>
          <input
            name="password"
            type="password"
            value={form.password ?? ""}
            autoComplete="new-password"
            placeholder={target?.passwordSet ? "••••••••" : ""}
            onChange={(e) => {
              set({ password: e.currentTarget.value });
            }}
          />
          <small>
            {target?.passwordSet
              ? t("workbench.backup.offsite.form.password-kept")
              : t("workbench.backup.offsite.form.password-help")}
          </small>
        </label>
        <label className="ba-backup__field">
          <span>{t("workbench.backup.offsite.form.verify")}</span>
          <select
            name="verify"
            value={form.verify}
            onChange={(e) => {
              set({ verify: e.currentTarget.value as OffsiteTargetInput["verify"] });
            }}
          >
            <option value="size">{t("workbench.backup.offsite.verify.size")}</option>
            <option value="checksum">{t("workbench.backup.offsite.verify.checksum")}</option>
          </select>
        </label>
      </div>
      <label className="ba-backup__check">
        <input
          type="checkbox"
          checked={form.enabled}
          onChange={(e) => {
            set({ enabled: e.currentTarget.checked });
          }}
        />
        {t("workbench.backup.offsite.form.enabled")}
      </label>
      <label className="ba-backup__check">
        <input
          type="checkbox"
          checked={form.deleteOld}
          onChange={(e) => {
            set({ deleteOld: e.currentTarget.checked });
          }}
        />
        {t("workbench.backup.offsite.form.delete-old")}
      </label>
      <p className="ba-backup__quiet">{t("workbench.backup.offsite.form.delete-old-help")}</p>
      {form.deleteOld && (
        <div className="ba-backup__grid">
          {(["daily", "weekly", "monthly"] as const).map((level) => (
            <label key={level} className="ba-backup__field">
              <span>{t(`workbench.backup.offsite.form.keep-${level}`)}</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={form.retention[level]}
                onChange={(e) => {
                  retention(level, e.currentTarget.value);
                }}
              />
            </label>
          ))}
        </div>
      )}
      <p className="ba-backup__quiet">{t("workbench.backup.offsite.form.fresh-help")}</p>
      <div className="ba-backup__actions">
        <Button
          kind="primary"
          type="submit"
          busy={working === "save"}
          disabled={!changed || working !== null}
        >
          {t("workbench.backup.offsite.form.save")}
        </Button>
        <Button
          busy={working === "test"}
          busyText={t("workbench.backup.offsite.form.testing")}
          disabled={!target || working !== null}
          title={changed ? t("workbench.backup.offsite.form.test-saved") : undefined}
          onClick={() =>
            void act("test", async () => {
              setTested(await api.test());
              await state.reload();
            })
          }
        >
          {t("workbench.backup.offsite.form.test")}
        </Button>
        {target && (
          <Button
            kind="danger"
            busy={working === "remove"}
            disabled={working !== null}
            onClick={() =>
              void (async () => {
                const yes = t("workbench.backup.offsite.form.remove");
                const question = t("workbench.backup.offsite.form.remove-ask");
                if (!(await ask(question, { yes, danger: true }))) return;
                await act("remove", async () => {
                  await api.remove();
                  await state.reload();
                });
              })()
            }
          >
            {t("workbench.backup.offsite.form.remove")}
          </Button>
        )}
      </div>
      {changed && target && (
        <p className="ba-backup__quiet">{t("workbench.backup.offsite.form.test-saved")}</p>
      )}
      {saved && <Notice tone="good">{t("workbench.backup.saved")}</Notice>}
      {tested && <Notice tone={tested.ok ? "good" : "bad"}>{said(tested.message)}</Notice>}
      <Refusal error={problem} texts={texts} fresh={fresh} />
    </form>
  );
}

/** The backups found at the target, with "Fetch back" for those not here. */
function Remote({
  texts,
  api,
  state,
  backup,
  fresh,
  locked,
}: {
  readonly texts: Texts;
  readonly api: OffsiteApi;
  readonly state: OffsiteState;
  readonly backup: BackupState;
  readonly fresh: () => string;
  readonly locked: boolean;
}) {
  const t = texts.t;
  const lang = texts.language;
  const [list, setList] = useState<readonly RemoteBackup[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<Error | null>(null);
  const run = state.answer?.status.fetch ?? null;
  const fetching = run?.status === "running";

  const look = useCallback(async () => {
    setLoading(true);
    setProblem(null);
    try {
      setList(await api.remote());
    } catch (error) {
      setProblem(asError(error));
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void look();
  }, [look]);
  // When a fetch back ends, the list says "here too" for it.
  const ended = run?.ended;
  useEffect(() => {
    if (ended) void look();
  }, [ended, look]);

  const fetchBack = async (name: string) => {
    setProblem(null);
    try {
      await api.fetchBack(name);
      await Promise.all([state.reload(), backup.reload()]);
    } catch (error) {
      setProblem(asError(error));
    }
  };

  return (
    <div className="ba-backup__form" aria-labelledby="backup-offsite-remote" role="group">
      <h3 id="backup-offsite-remote">{t("workbench.backup.offsite.remote.title")}</h3>
      <p className="ba-backup__quiet">{t("workbench.backup.offsite.remote.lead")}</p>
      {run && (
        <div className="ba-backup__progress" role="status">
          {run.status === "running" && (
            <>
              <p>
                <strong>{t("workbench.backup.offsite.fetch.running", { name: run.name })}</strong>
              </p>
              <progress max={Math.max(run.total, 1)} value={run.bytes} />
              <p className="ba-backup__quiet">
                {t("workbench.backup.offsite.fetch.progress", {
                  size: size(run.bytes, lang),
                  total: size(run.total, lang),
                })}
              </p>
            </>
          )}
          {run.status === "done" && (
            <Notice tone="good">
              {t("workbench.backup.offsite.fetch.done", { name: run.name })}
            </Notice>
          )}
          {run.status === "failed" && (
            <Notice tone="bad">
              {t("workbench.backup.offsite.fetch.failed", {
                name: run.name,
                error: said(run.error),
              })}
            </Notice>
          )}
        </div>
      )}
      {list === null ? (
        loading && <p className="ba-backup__quiet">{t("workbench.backup.loading")}</p>
      ) : list.length === 0 ? (
        <p className="ba-backup__quiet">{t("workbench.backup.offsite.remote.empty")}</p>
      ) : (
        <div className="ba-backup__scroll">
          <table className="ba-backup__table">
            <thead>
              <tr>
                <th scope="col">{t("workbench.backup.list.time")}</th>
                <th scope="col" className="ba-backup__right">
                  {t("workbench.backup.list.size")}
                </th>
                <th scope="col">{t("workbench.backup.offsite.remote.where")}</th>
                <th scope="col">
                  <span className="ba-sr">{t("workbench.backup.list.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.name}>
                  <td title={x.name}>{x.metadata ? when(x.metadata.start, lang) : x.name}</td>
                  <td className="ba-backup__right">{x.size === null ? "–" : size(x.size, lang)}</td>
                  <td>
                    {x.local ? (
                      <Tag tone="good" small>
                        {t("workbench.backup.offsite.remote.both")}
                      </Tag>
                    ) : (
                      <Tag tone="warn" small>
                        {t("workbench.backup.offsite.remote.only")}
                      </Tag>
                    )}
                  </td>
                  <td>
                    {x.local ? null : x.metadata ? (
                      <Button
                        small
                        disabled={fetching || locked}
                        busy={fetching && run.name === x.name}
                        busyText={t("workbench.backup.offsite.fetch.busy")}
                        onClick={() => void fetchBack(x.name)}
                      >
                        {t("workbench.backup.offsite.remote.fetch")}
                      </Button>
                    ) : (
                      <span className="ba-backup__quiet">
                        {t("workbench.backup.offsite.remote.no-metadata", {
                          file: `${x.name}.backup`,
                        })}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <Button small busy={loading} disabled={loading} onClick={() => void look()}>
          {t("workbench.backup.offsite.remote.again")}
        </Button>
      </div>
      <Refusal error={problem} texts={texts} fresh={fresh} />
    </div>
  );
}
