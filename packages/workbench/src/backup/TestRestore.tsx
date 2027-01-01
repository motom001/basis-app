import { useState } from "react";
import { Button, Facts, Notice, Tag } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupSection } from "./BackupSection.js";
import type { BackupApi } from "./api.js";
import {
  LIGHT_TONE,
  said,
  weekday,
  when,
  type BackupAnswer,
  type RestoreStep,
  type TestPlan,
} from "./backup.js";
import type { BackupState } from "./BackupPage.js";
import { OnOff, type BackupOnOffView } from "./OnOff.js";
import { useSchedule, type BackupSaving } from "./SaveSlot.js";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const MARK: Record<RestoreStep["status"], string> = {
  open: "○",
  running: "…",
  ok: "✓",
  failed: "!",
  note: "i",
  skipped: "–",
};

/** The steps of a test or a restore, each with its state and what it found. */
export function Steps({
  steps,
  texts,
}: {
  readonly steps: readonly RestoreStep[];
  readonly texts: Texts;
}) {
  const t = texts.t;
  return (
    <ol className="ba-backup__steps">
      {steps.map((s) => (
        <li key={s.name} data-status={s.status}>
          <span className="ba-backup__mark" aria-hidden="true">
            {MARK[s.status]}
          </span>
          <span>
            <strong>{t(`workbench.backup.step.${s.name}`)}</strong>
            {s.info && <span className="ba-backup__quiet"> – {said(s.info)}</span>}
            <span className="ba-sr"> ({t(`workbench.backup.step.status.${s.status}`)})</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Test restore. From Ablago (motom001/dms), path web/src/werkbank/sicherung/Probe.tsx: the
 * traffic light (green: successful within 8 days, yellow: older or never, red: failed), the last
 * test, the weekly schedule and "Test-restore now" with its steps while it runs.
 */
export function TestRestore({
  answer,
  texts,
  api,
  state,
  saving,
  onOff,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly saving?: BackupSaving | undefined;
  readonly onOff?: BackupOnOffView | undefined;
}) {
  const t = texts.t;
  const lang = texts.language;
  const test = answer.status.test;
  const [plan, setPlan] = useState<TestPlan>(answer.testPlan);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const run = answer.restore?.kind === "test" ? answer.restore : null;
  const running = run?.status === "running";
  const busy = answer.run?.status === "running" || answer.restore?.status === "running";
  const draft = useSchedule(
    answer.testPlan,
    plan,
    () => {
      setPlan(answer.testPlan);
      setMessage(null);
    },
    texts,
    saving,
  );

  const act = async (what: () => Promise<unknown>, good?: string) => {
    setMessage(null);
    try {
      await what();
      if (good) setMessage({ tone: "good", text: good });
    } catch (error) {
      setMessage({ tone: "bad", text: (error as Error).message });
    }
  };

  return (
    <BackupSection
      id="test"
      title={t("workbench.backup.test.title")}
      mark={
        test.light && (
          <Tag tone={LIGHT_TONE[test.light]} dot>
            {t(`workbench.backup.light.${test.light}`)}
          </Tag>
        )
      }
    >
      <form
        className="ba-backup__form"
        onSubmit={(e) => {
          e.preventDefault();
          setSending(true);
          void act(async () => {
            await api.saveTestPlan(plan);
            await state.reload();
          }, t("workbench.backup.saved")).finally(() => {
            setSending(false);
          });
        }}
        onKeyDown={draft.onKeyDown}
      >
        <p className="ba-backup__quiet">{t("workbench.backup.test.lead")}</p>
        <Facts
          framed={false}
          rows={[
            {
              label: t("workbench.backup.test.light"),
              value: test.light ? (
                <Tag tone={LIGHT_TONE[test.light]} dot>
                  {t(`workbench.backup.light.${test.light}`)}
                </Tag>
              ) : (
                <span className="ba-backup__quiet">{t("workbench.backup.light.none")}</span>
              ),
            },
            {
              label: t("workbench.backup.test.last"),
              value: test.last ? (
                <>
                  {when(test.last.at, lang)} · <code>{test.last.name}</code>
                  {!test.last.ok && <span className="ba-backup__bad"> – {test.last.info}</span>}
                </>
              ) : null,
            },
          ]}
        />
        {run && (running || run.status === "failed") && <Steps steps={run.steps} texts={texts} />}
        {run?.status === "failed" && run.error && <Notice tone="bad">{said(run.error)}</Notice>}
        <div className="ba-backup__grid">
          <OnOff
            view={onOff}
            language={texts.language}
            label={t("workbench.backup.test.active")}
            on={plan.active}
            disabled={false}
            onChange={(active) => {
              setPlan({ ...plan, active });
            }}
          />
          <label className="ba-backup__field">
            <span>{t("workbench.backup.test.weekday")}</span>
            <select
              value={plan.weekday}
              onChange={(e) => {
                setPlan({ ...plan, weekday: Number(e.currentTarget.value) });
              }}
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {weekday(d, texts)}
                </option>
              ))}
            </select>
          </label>
          <label className="ba-backup__field">
            <span>{t("workbench.backup.test.time")}</span>
            <input
              type="time"
              value={plan.time}
              onChange={(e) => {
                setPlan({ ...plan, time: e.currentTarget.value });
              }}
            />
          </label>
        </div>
        <div className="ba-backup__actions">
          <Button
            busy={running}
            busyText={t("workbench.backup.test.running")}
            disabled={busy || !answer.list.some((x) => x.metadata)}
            onClick={() =>
              void act(async () => {
                const started = await api.startTest();
                state.setAnswer((a) => ({ ...a, restore: started }));
                if (started.status !== "running") await state.reload();
              })
            }
          >
            {t("workbench.backup.test.start")}
          </Button>
          {!saving && (
            <Button type="submit" busy={sending} disabled={!draft.changed}>
              {t("workbench.backup.test.save")}
            </Button>
          )}
        </div>
        {saving
          ? saving.bar({ id: "test", draft, busy: sending, ...(message ? { message } : {}) })
          : message && <Notice tone={message.tone}>{message.text}</Notice>}
      </form>
    </BackupSection>
  );
}
