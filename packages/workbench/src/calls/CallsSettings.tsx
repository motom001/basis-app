import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, ButtonRow, Notice, SectionTitle, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import { browserFetch } from "../web/fetch.js";
import type { Texts } from "../texts/texts.js";
import {
  bytes,
  type CallEntry,
  type CallsSettings,
  type CallsSettingsAnswer,
  type CallsView,
} from "./calls.js";

/**
 * Workbench → Calls → Settings (#338): what the request log keeps. The bare line of who called what, then the steps,
 * the raw input and the raw answer; where (only in memory or on the disk), how long and how much; only for some
 * callers or packages; and a debug mode that keeps everything for a while and then falls back by itself.
 */

/** Times to keep, in hours. */
const KEEP = [1, 6, 24, 3 * 24, 7 * 24, 30 * 24, 90 * 24] as const;
/** Lengths of the debug mode, in minutes. */
const DEBUG = [15, 30, 60] as const;

const keepLabel = (hours: number, texts: Texts) =>
  hours < 24
    ? texts.t("workbench.calls.settings.hours", { count: hours })
    : texts.t("workbench.calls.settings.days", { count: hours / 24 });

export function CallsSettingsPage({
  view,
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  narrow,
  freshHref = "/signin/fresh",
  here,
  now = Date.now,
}: {
  readonly view: CallsView;
  readonly texts: Texts;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
  readonly narrow?: boolean;
  /** Where a fresh sign-in starts; `next` is added. */
  readonly freshHref?: string;
  /** This page, to come back to after a fresh sign-in. */
  readonly here?: string;
  readonly now?: () => number;
}) {
  const t = texts.t;
  const base = `${api.replace(/\/$/u, "")}/calls`;
  const [answer, setAnswer] = useState<CallsSettingsAnswer | null>(null);
  const [draft, setDraft] = useState<CallsSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; key: string } | null>(null);
  const [fresh, setFresh] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetcher(`${base}/settings`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      const a = (await r.json()) as CallsSettingsAnswer;
      setAnswer(a);
      setDraft(a.settings);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [base, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async (patch: Partial<CallsSettings>, saved: string) => {
    setBusy(true);
    setMessage(null);
    setFresh(false);
    try {
      const r = await fetcher(`${base}/settings`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await r.json().catch(() => ({}))) as { code?: string };
      if (r.status === 403 && body.code === "not-fresh") {
        setFresh(true);
        return;
      }
      if (!r.ok) throw new Error(body.code ?? String(r.status));
      setMessage({ tone: "good", key: saved });
      await load();
    } catch {
      setMessage({ tone: "bad", key: "workbench.calls.settings.save-failed" });
    } finally {
      setBusy(false);
    }
  };

  const empty = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetcher(`${base}/details`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setMessage({ tone: "good", key: "workbench.calls.settings.emptied" });
      await load();
      await view.reload();
    } catch {
      setMessage({ tone: "bad", key: "workbench.calls.settings.save-failed" });
    } finally {
      setBusy(false);
    }
  };

  // Callers and packages to choose from: those seen in the loaded calls, and those chosen already.
  const callers = useMemo(() => {
    const out = new Map<string, CallEntry["who"]>();
    for (const c of view.calls ?? []) if (c.who.id) out.set(c.who.id, c.who);
    for (const id of draft?.callers ?? [])
      if (!out.has(id)) out.set(id, { kind: "other", name: id, id });
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [view.calls, draft?.callers]);
  const packages = useMemo(
    () =>
      [
        ...new Set([...(view.calls ?? []).map((c) => c.package), ...(draft?.packages ?? [])]),
      ].sort(),
    [view.calls, draft?.packages],
  );

  const head = (
    <PageHead
      title={t("workbench.calls.settings.title")}
      over={t("workbench.calls.title")}
      texts={texts}
      narrow={narrow ?? false}
    >
      {t("workbench.calls.settings.lead")}
    </PageHead>
  );
  if (!draft || !answer)
    return (
      <div className="ba-calls-page">
        {head}
        {failed ? (
          <Notice tone="bad">{t("workbench.calls.settings.failed")}</Notice>
        ) : (
          <p className="ba-calls__quiet">{t("workbench.calls.loading")}</p>
        )}
      </div>
    );

  const set = (patch: Partial<CallsSettings>) => setDraft({ ...draft, ...patch });
  const toggle = (list: readonly string[], item: string, on: boolean) =>
    on ? [...list, item] : list.filter((x) => x !== item);
  const debugging = answer.settings.debugUntil !== null && answer.settings.debugUntil > now();
  const changed = JSON.stringify(draft) !== JSON.stringify(answer.settings);
  const check = (key: "reads" | "steps" | "input" | "requests" | "answer") => (
    <label className="ba-calls-check">
      <input
        type="checkbox"
        role="switch"
        // The raw requests ride on the steps (#411).
        checked={key === "requests" ? draft.requests && draft.steps : draft[key]}
        disabled={key === "requests" && !draft.steps}
        onChange={(e) => set({ [key]: e.currentTarget.checked })}
      />
      <span>
        {t(`workbench.calls.settings.${key}`)}
        <small>{t(`workbench.calls.settings.${key}.hint`)}</small>
      </span>
    </label>
  );

  return (
    <div className="ba-calls-page">
      {head}
      {fresh && (
        <Notice tone="warn">
          {t("workbench.calls.settings.fresh")}{" "}
          <a href={`${freshHref}?next=${encodeURIComponent(here ?? "/")}`}>
            {t("workbench.calls.settings.fresh-link")}
          </a>
        </Notice>
      )}
      {message && <Notice tone={message.tone}>{t(message.key)}</Notice>}

      <section aria-labelledby="ba-calls-debug" className="ba-calls-form">
        <SectionTitle id="ba-calls-debug">{t("workbench.calls.settings.debug")}</SectionTitle>
        {debugging ? (
          <>
            <p>
              <Tag tone="warn" small>
                {t("workbench.calls.settings.debug-on")}
              </Tag>{" "}
              {t("workbench.calls.settings.debug-until", {
                time: new Date(answer.settings.debugUntil!).toLocaleTimeString(texts.language, {
                  timeStyle: "short",
                }),
              })}
            </p>
            <ButtonRow>
              <Button
                small
                busy={busy}
                onClick={() =>
                  void send({ debugUntil: null }, "workbench.calls.settings.debug-ended")
                }
              >
                {t("workbench.calls.settings.debug-end")}
              </Button>
            </ButtonRow>
          </>
        ) : (
          <>
            <p className="ba-calls__quiet">{t("workbench.calls.settings.debug.hint")}</p>
            <ButtonRow>
              {DEBUG.map((m) => (
                <Button
                  key={m}
                  small
                  busy={busy}
                  onClick={() =>
                    void send(
                      { debugUntil: now() + m * 60_000 },
                      "workbench.calls.settings.debug-started",
                    )
                  }
                >
                  {t("workbench.calls.settings.debug-for", { count: m })}
                </Button>
              ))}
            </ButtonRow>
          </>
        )}
      </section>

      <form
        className="ba-calls-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft, "workbench.calls.settings.saved");
        }}
      >
        <section aria-labelledby="ba-calls-keep" className="ba-calls-form">
          <SectionTitle id="ba-calls-keep">{t("workbench.calls.settings.keep")}</SectionTitle>
          {check("reads")}
          {check("steps")}
          {check("input")}
          {check("requests")}
          {check("answer")}
          <p className="ba-calls__quiet">{t("workbench.calls.settings.masked")}</p>
        </section>

        <section aria-labelledby="ba-calls-where" className="ba-calls-form">
          <SectionTitle id="ba-calls-where">{t("workbench.calls.settings.where")}</SectionTitle>
          {(["memory", "disk"] as const).map((where) => (
            <label key={where} className="ba-calls-check">
              <input
                type="radio"
                name="ba-calls-storage"
                checked={draft.storage === where}
                onChange={() => set({ storage: where })}
              />
              <span>
                {t(`workbench.calls.settings.${where}`)}
                <small>{t(`workbench.calls.settings.${where}.hint`)}</small>
              </span>
            </label>
          ))}
          <div className="ba-calls-fields">
            <label className="ba-calls-field">
              <span>{t("workbench.calls.settings.keep-for")}</span>
              <select
                value={draft.keepHours}
                onChange={(e) => set({ keepHours: Number(e.currentTarget.value) })}
              >
                {[...new Set([...KEEP, draft.keepHours])]
                  .sort((a, b) => a - b)
                  .map((h) => (
                    <option key={h} value={h}>
                      {keepLabel(h, texts)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="ba-calls-field">
              <span>{t("workbench.calls.settings.max-mb")}</span>
              <input
                type="number"
                min={1}
                max={1024}
                value={draft.maxMB}
                onChange={(e) => set({ maxMB: Math.round(Number(e.currentTarget.value)) })}
              />
            </label>
            <label className="ba-calls-field">
              <span>{t("workbench.calls.settings.entry-kb")}</span>
              <input
                type="number"
                min={1}
                max={1024}
                value={draft.entryKB}
                onChange={(e) => set({ entryKB: Math.round(Number(e.currentTarget.value)) })}
              />
            </label>
          </div>
        </section>

        <section aria-labelledby="ba-calls-only" className="ba-calls-form">
          <SectionTitle id="ba-calls-only">{t("workbench.calls.settings.only")}</SectionTitle>
          <p className="ba-calls__quiet">{t("workbench.calls.settings.only.hint")}</p>
          {callers.length === 0 && packages.length === 0 && (
            <p className="ba-calls__quiet">{t("workbench.calls.settings.only.none")}</p>
          )}
          {callers.length > 0 && (
            <fieldset className="ba-calls-choices">
              <legend>{t("workbench.calls.who")}</legend>
              {callers.map((w) => (
                <label key={w.id} className="ba-calls-check">
                  <input
                    type="checkbox"
                    checked={draft.callers.includes(w.id!)}
                    onChange={(e) =>
                      set({ callers: toggle(draft.callers, w.id!, e.currentTarget.checked) })
                    }
                  />
                  <span>{`${w.name} (${t(`workbench.calls.kind.${w.kind}`)})`}</span>
                </label>
              ))}
            </fieldset>
          )}
          {packages.length > 0 && (
            <fieldset className="ba-calls-choices">
              <legend>{t("workbench.calls.package")}</legend>
              {packages.map((p) => (
                <label key={p} className="ba-calls-check">
                  <input
                    type="checkbox"
                    checked={draft.packages.includes(p)}
                    onChange={(e) =>
                      set({ packages: toggle(draft.packages, p, e.currentTarget.checked) })
                    }
                  />
                  <span>{p}</span>
                </label>
              ))}
            </fieldset>
          )}
        </section>

        <ButtonRow>
          <Button kind="primary" type="submit" busy={busy} disabled={!changed}>
            {t("workbench.calls.settings.save")}
          </Button>
        </ButtonRow>
      </form>

      <section aria-labelledby="ba-calls-used" className="ba-calls-form">
        <SectionTitle id="ba-calls-used">{t("workbench.calls.settings.used")}</SectionTitle>
        <p>
          {t("workbench.calls.settings.usage", {
            count: answer.usage.count,
            size: bytes(answer.usage.bytes, texts.language),
          })}
        </p>
        <ButtonRow>
          <Button
            small
            busy={busy}
            disabled={answer.usage.count === 0}
            onClick={() => void empty()}
          >
            {t("workbench.calls.settings.empty")}
          </Button>
        </ButtonRow>
      </section>
    </div>
  );
}
