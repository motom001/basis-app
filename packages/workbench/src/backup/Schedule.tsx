import { useState } from "react";
import { Button, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { BackupSection } from "./BackupSection.js";
import type { BackupApi } from "./api.js";
import { projection, size, weekday, type BackupAnswer, type BackupPlan } from "./backup.js";
import type { BackupState } from "./BackupPage.js";
import { OnOff, type BackupOnOffView } from "./OnOff.js";
import { useSchedule, type BackupSaving } from "./SaveSlot.js";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const whole = (value: string) => Math.max(0, Math.trunc(Number(value) || 0));

/**
 * Schedule and retention. From Ablago (motom001/dms), path web/src/werkbank/sicherung/Zeitplan.tsx:
 * on or off (switching on only once the emergency sheet was downloaded, #71), daily or weekly at a
 * time, how many daily, weekly and monthly backups stay, "keep only the newest locally" (only with
 * an off-site copy that last succeeded), the minimum free space, and the space this needs, counted
 * while the person types.
 */
export function Schedule({
  answer,
  texts,
  api,
  state,
  emergencySheetHref,
  saving,
  onOff,
}: {
  readonly answer: BackupAnswer;
  readonly texts: Texts;
  readonly api: BackupApi;
  readonly state: BackupState;
  readonly emergencySheetHref?: string;
  readonly saving?: BackupSaving | undefined;
  readonly onOff?: BackupOnOffView | undefined;
}) {
  const t = texts.t;
  const [plan, setPlan] = useState<BackupPlan>(answer.plan);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const sheet = answer.status.emergencySheet;
  const possible = answer.status.keepOnlyNewest.possible;
  const onlyNewest = plan.keepOnlyNewest && possible;
  const draft = useSchedule(
    answer.plan,
    plan,
    () => {
      setPlan(answer.plan);
      setMessage(null);
    },
    texts,
    saving,
  );
  // The size of one backup as the storage below counts it, so both name the same space (#532).
  const { projection: stored, sourcesBytes } = answer.storage;
  const each = stored.count > 0 ? stored.bytes / stored.count : sourcesBytes;
  const need = projection(plan, onlyNewest, each);
  const r = plan.retention;
  const setRetention = (key: keyof BackupPlan["retention"], value: string) => {
    setPlan({ ...plan, retention: { ...r, [key]: whole(value) } });
  };

  const save = async () => {
    setMessage(null);
    setSending(true);
    try {
      await api.savePlan(plan);
      setMessage({ tone: "good", text: t("workbench.backup.saved") });
      await state.reload();
    } catch (error) {
      setMessage({ tone: "bad", text: (error as Error).message });
    } finally {
      setSending(false);
    }
  };

  return (
    <BackupSection id="plan" title={t("workbench.backup.plan.title")}>
      <form
        className="ba-backup__form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={draft.onKeyDown}
      >
        <OnOff
          view={onOff}
          language={texts.language}
          label={t("workbench.backup.plan.active")}
          on={plan.active}
          disabled={!plan.active && !sheet}
          onChange={(active) => {
            setPlan({ ...plan, active });
          }}
        />
        {!sheet && !plan.active && (
          <p className="ba-backup__quiet">
            {t("workbench.backup.plan.sheet-first")}{" "}
            {emergencySheetHref && (
              <a href={emergencySheetHref}>{t("workbench.backup.plan.sheet-go")}</a>
            )}
          </p>
        )}
        <div className="ba-backup__grid">
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.frequency")}</span>
            <select
              value={plan.frequency}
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
          )}
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.time")}</span>
            <input
              type="time"
              value={plan.time}
              onChange={(e) => {
                setPlan({ ...plan, time: e.currentTarget.value });
              }}
            />
          </label>
        </div>
        <p className="ba-backup__quiet">{t("workbench.backup.plan.retention-lead")}</p>
        <label className="ba-backup__check">
          <input
            type="checkbox"
            checked={plan.keepOnlyNewest}
            // A box already set can always be cleared.
            disabled={!possible && !plan.keepOnlyNewest}
            onChange={(e) => {
              setPlan({ ...plan, keepOnlyNewest: e.currentTarget.checked });
            }}
          />
          {t("workbench.backup.plan.keep-newest")}
        </label>
        <p className="ba-backup__quiet">
          {t("workbench.backup.plan.keep-newest-help")}
          {!possible && (
            <>
              {" "}
              {t("workbench.backup.plan.keep-newest-locked")}{" "}
              <a href="#backup-offsite">{t("workbench.backup.plan.keep-newest-go")}</a>
            </>
          )}
        </p>
        {plan.keepOnlyNewest && !possible && (
          <Notice tone="warn">{t("workbench.backup.plan.keep-newest-not-effective")}</Notice>
        )}
        <div className="ba-backup__grid">
          {plan.frequency === "daily" && (
            <label className="ba-backup__field">
              <span>{t("workbench.backup.plan.daily-count")}</span>
              <input
                type="number"
                min={0}
                max={366}
                value={r.daily}
                disabled={onlyNewest}
                onChange={(e) => {
                  setRetention("daily", e.currentTarget.value);
                }}
              />
            </label>
          )}
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.weekly-count")}</span>
            <input
              type="number"
              min={0}
              max={260}
              value={r.weekly}
              disabled={onlyNewest}
              onChange={(e) => {
                setRetention("weekly", e.currentTarget.value);
              }}
            />
          </label>
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.monthly-count")}</span>
            <input
              type="number"
              min={0}
              max={240}
              value={r.monthly}
              disabled={onlyNewest}
              onChange={(e) => {
                setRetention("monthly", e.currentTarget.value);
              }}
            />
          </label>
          <label className="ba-backup__field">
            <span>{t("workbench.backup.plan.minimum")}</span>
            <input
              type="number"
              min={0}
              value={plan.minimumFreeGB}
              onChange={(e) => {
                setPlan({ ...plan, minimumFreeGB: whole(e.currentTarget.value) });
              }}
            />
            <small>{t("workbench.backup.plan.minimum-help")}</small>
          </label>
        </div>
        <p className="ba-backup__quiet" aria-live="polite">
          {t("workbench.backup.plan.need", {
            count: need.count,
            size: size(need.bytes, texts.language),
          })}
        </p>
        {saving ? (
          saving.bar({ id: "plan", draft, busy: sending, ...(message ? { message } : {}) })
        ) : (
          <>
            <div>
              <Button kind="primary" type="submit" busy={sending} disabled={!draft.changed}>
                {t("workbench.backup.plan.save")}
              </Button>
            </div>
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
          </>
        )}
      </form>
    </BackupSection>
  );
}
