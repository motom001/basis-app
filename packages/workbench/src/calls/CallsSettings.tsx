import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ConfirmLink,
  Button,
  Checks,
  CheckField,
  Field,
  FieldGroup,
  MULTI_PICKER_TEXTS_DE,
  MULTI_PICKER_TEXTS_EN,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  Section,
  Tag,
  useDraft,
  useSections,
} from "@basis-app/ui";
import type { AreaDefinition } from "../areas.js";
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
 * Workbench → Settings → Call log: what is kept of each call. On top the state now, with the debug mode that keeps
 * everything for a while and then falls back by itself; below it what is kept (steps, raw input, raw answer), where
 * (only in memory or on the disk), how long and how much, and for which callers and packages.
 */

/** The area of this page; the app adds it to its areas. Raw requests hold data of the devices, so it is sensitive. */
export const CALL_LOG_AREA: AreaDefinition = {
  path: "call-log",
  icon: "scroll-text",
  group: "settings",
  sensitive: true,
};

/** Times to keep, in hours. */
const KEEP = [1, 6, 24, 3 * 24, 7 * 24, 30 * 24, 90 * 24] as const;
/** Lengths of the debug mode, in minutes. */
const DEBUG = [15, 30, 60] as const;
/** What the sizes may be, in MB and KB (`RequestLog` of `@basis-app/server` holds to the same). */
const SIZE_MAX = 1024;

const SECTIONS = ["now", "keep", "where", "only"] as const;
type SectionId = (typeof SECTIONS)[number];
type Said = { readonly tone: "good" | "bad"; readonly key: string };

const keepLabel = (hours: number, texts: Texts) =>
  hours < 24
    ? texts.t("workbench.calls.settings.hours", { count: hours })
    : texts.t("workbench.calls.settings.days", { count: hours / 24 });
const sizeFits = (n: number) => Number.isInteger(n) && n >= 1 && n <= SIZE_MAX;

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
  const german = texts.language.startsWith("de");
  const base = `${api.replace(/\/$/u, "")}/calls`;
  const [answer, setAnswer] = useState<CallsSettingsAnswer | null>(null);
  // Only what was changed, so that the debug mode, which counts at once, never loses or saves it.
  const [edits, setEdits] = useState<Partial<CallsSettings>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"now" | "form" | null>(null);
  const [said, setSaid] = useState<(Said & { readonly at: "now" | "form" }) | null>(null);
  const [fresh, setFresh] = useState<"now" | "form" | null>(null);
  const sections = useSections<SectionId>(SECTIONS, ["now", "keep"], {
    idOf: (key) => `ba-call-log-${key}`,
  });

  const load = useCallback(async () => {
    try {
      const r = await fetcher(`${base}/settings`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setAnswer((await r.json()) as CallsSettingsAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [base, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Saves at once; true when it worked. */
  const send = async (at: "now" | "form", patch: Partial<CallsSettings>, key: string) => {
    setBusy(at);
    setSaid(null);
    setFresh(null);
    try {
      const r = await fetcher(`${base}/settings`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await r.json().catch(() => ({}))) as { code?: string };
      if (r.status === 403 && body.code === "not-fresh") {
        setFresh(at);
        return;
      }
      if (!r.ok) throw new Error(body.code ?? String(r.status));
      await load();
      if (at === "form") setEdits({});
      setSaid({ at, tone: "good", key });
    } catch {
      setSaid({ at, tone: "bad", key: "workbench.calls.settings.save-failed" });
    } finally {
      setBusy(null);
    }
  };

  const empty = async () => {
    setBusy("now");
    setSaid(null);
    try {
      const r = await fetcher(`${base}/details`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      setSaid({ at: "now", tone: "good", key: "workbench.calls.settings.emptied" });
      await load();
      await view.reload();
    } catch {
      setSaid({ at: "now", tone: "bad", key: "workbench.calls.settings.save-failed" });
    } finally {
      setBusy(null);
    }
  };

  const saved = answer?.settings ?? null;
  const current = saved && { ...saved, ...edits };
  const draft = useDraft(saved, current, {
    reset: () => {
      setEdits({});
      setSaid(null);
      setFresh(null);
    },
    texts: german ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN,
  });

  // Callers and packages to choose from: those seen in the loaded calls, and those chosen already.
  const chosenCallers = current?.callers;
  const chosenPackages = current?.packages;
  const callers = useMemo(() => {
    const out = new Map<string, CallEntry["who"]>();
    for (const c of view.calls ?? []) if (c.who.id) out.set(c.who.id, c.who);
    for (const id of chosenCallers ?? [])
      if (!out.has(id)) out.set(id, { kind: "other", name: id, id });
    return [...out.entries()]
      .sort(([, a], [, b]) => a.name.localeCompare(b.name))
      .map(([id, w]) => ({ id, label: `${w.name} (${t(`workbench.calls.kind.${w.kind}`)})` }));
  }, [view.calls, chosenCallers, t]);
  const packages = useMemo(
    () =>
      [...new Set([...(view.calls ?? []).map((c) => c.package), ...(chosenPackages ?? [])])]
        .sort()
        .map((id) => ({ id, label: id })),
    [view.calls, chosenPackages],
  );

  const head = (
    <PageHead
      title={t("workbench.calls.settings.title")}
      over={t("workbench.group.settings")}
      texts={texts}
      narrow={narrow ?? false}
    >
      {t("workbench.calls.settings.lead")}
    </PageHead>
  );
  if (!current || !answer)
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

  const set = (patch: Partial<CallsSettings>) => {
    setEdits({ ...edits, ...patch });
    setSaid(null);
  };
  const { debugUntil } = answer.settings;
  const debugging = debugUntil !== null && debugUntil > now();
  const pickerTexts = german ? MULTI_PICKER_TEXTS_DE : MULTI_PICKER_TEXTS_EN;
  const mbWrong = !sizeFits(current.maxMB);
  const kbWrong = !sizeFits(current.entryKB);

  const check = (key: "reads" | "steps" | "input" | "requests" | "answer") => (
    <CheckField
      label={t(`workbench.calls.settings.${key}`)}
      hint={t(`workbench.calls.settings.${key}.hint`)}
      {...(key === "requests" && { className: "ba-calls-log__under" })}
    >
      <input
        type="checkbox"
        // The raw requests ride on the steps.
        checked={key === "requests" ? current.requests && current.steps : current[key]}
        disabled={key === "requests" && !current.steps}
        onChange={(e) => set({ [key]: e.currentTarget.checked })}
      />
    </CheckField>
  );
  const size = (key: "maxMB" | "entryKB", label: string, wrong: boolean) => (
    <Field
      label={t(label)}
      error={wrong && t("workbench.calls.settings.size-wrong", { max: SIZE_MAX })}
    >
      <input
        type="number"
        min={1}
        max={SIZE_MAX}
        // An emptied field stays empty instead of showing 0.
        value={current[key] || ""}
        onChange={(e) => set({ [key]: Number(e.currentTarget.value) })}
      />
    </Field>
  );
  const freshNotice = (at: "now" | "form") =>
    fresh === at && (
      <Notice tone="warn">
        {t("workbench.calls.settings.fresh")}{" "}
        <ConfirmLink
          href={`${freshHref}?next=${encodeURIComponent(here ?? "/")}`}
          onConfirmed={() => setFresh(null)}
        >
          {t("workbench.calls.settings.fresh-link")}
        </ConfirmLink>
      </Notice>
    );

  const megabytes = (n: number) => `${n.toLocaleString(texts.language)} MB`;
  const kept = t("workbench.calls.settings.usage", {
    count: answer.usage.count,
    size: bytes(answer.usage.bytes, texts.language),
    max: megabytes(answer.settings.maxMB),
  });
  const debugState = debugging
    ? t("workbench.calls.settings.debug-until", {
        time: new Date(debugUntil).toLocaleTimeString(texts.language, { timeStyle: "short" }),
      })
    : t("workbench.calls.settings.debug-off");
  const keeps = (["reads", "steps", "requests", "input", "answer"] as const).filter((k) =>
    k === "requests" ? current.requests && current.steps : current[k],
  );
  /** What a folded section says about itself. */
  const summary: Record<SectionId, string> = {
    now: `${t("workbench.calls.settings.debug")}: ${debugState} ${kept}`,
    keep: keeps.length
      ? keeps.map((k) => t(`workbench.calls.settings.${k}`)).join(" · ")
      : t("workbench.calls.settings.keep.none"),
    where: [
      t(`workbench.calls.settings.${current.storage}`),
      keepLabel(current.keepHours, texts),
      t("workbench.calls.settings.at-most", { size: megabytes(current.maxMB) }),
    ].join(" · "),
    only:
      current.callers.length + current.packages.length === 0
        ? t("workbench.calls.settings.only.all")
        : [...callers, ...packages]
            .filter((x) => current.callers.includes(x.id) || current.packages.includes(x.id))
            .map((x) => x.label)
            .join(" · "),
  };
  const section = (id: SectionId) => ({
    id,
    state: sections,
    title: t(`workbench.calls.settings.${id}`),
    summary: summary[id],
  });

  return (
    <div className="ba-calls-page ba-calls-log">
      {head}
      <div>
        <Section {...section("now")}>
          <div className="ba-calls-log__body">
            {said?.at === "now" && <Notice tone={said.tone}>{t(said.key)}</Notice>}
            {freshNotice("now")}
            <div className="ba-calls-log__row">
              <div>
                <h3>
                  {t("workbench.calls.settings.debug")}{" "}
                  {debugging && (
                    <Tag tone="warn" small>
                      {t("workbench.calls.settings.debug-on")}
                    </Tag>
                  )}
                </h3>
                <p>{debugging ? debugState : t("workbench.calls.settings.debug.hint")}</p>
              </div>
              {debugging ? (
                <Button
                  small
                  busy={busy === "now"}
                  onClick={() =>
                    void send("now", { debugUntil: null }, "workbench.calls.settings.debug-ended")
                  }
                >
                  {t("workbench.calls.settings.debug-end")}
                </Button>
              ) : (
                <div
                  className="ba-calls-log__buttons"
                  role="group"
                  aria-labelledby="ba-call-log-debug-for"
                >
                  <span id="ba-call-log-debug-for" className="ba-calls__quiet">
                    {t("workbench.calls.settings.debug-start")}
                  </span>
                  {DEBUG.map((m) => (
                    <Button
                      key={m}
                      small
                      busy={busy === "now"}
                      onClick={() =>
                        void send(
                          "now",
                          { debugUntil: now() + m * 60_000 },
                          "workbench.calls.settings.debug-started",
                        )
                      }
                    >
                      {t("workbench.calls.settings.debug-for", { count: m })}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <div className="ba-calls-log__row">
              <div>
                <h3>{t("workbench.calls.settings.used")}</h3>
                <p>{kept}</p>
              </div>
              <Button
                small
                busy={busy === "now"}
                disabled={answer.usage.count === 0}
                onClick={() => void empty()}
              >
                {t("workbench.calls.settings.empty")}
              </Button>
            </div>
          </div>
        </Section>

        <form
          noValidate
          onKeyDown={draft.onKeyDown}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !draft.changed || mbWrong || kbWrong) return;
            void send("form", edits, "workbench.calls.settings.saved");
          }}
        >
          <Section {...section("keep")}>
            <div className="ba-calls-log__body">
              <FieldGroup label={t("workbench.calls.settings.keep.which")}>
                {check("reads")}
              </FieldGroup>
              <FieldGroup
                className="ba-calls-log__lines"
                label={t("workbench.calls.settings.keep.each")}
                hint={t("workbench.calls.settings.masked")}
              >
                {check("steps")}
                {check("requests")}
                {check("input")}
                {check("answer")}
              </FieldGroup>
            </div>
          </Section>

          <Section {...section("where")} marked={mbWrong || kbWrong}>
            <div className="ba-calls-log__body">
              <FieldGroup
                className="ba-calls-log__lines"
                label={t("workbench.calls.settings.storage")}
              >
                {(["memory", "disk"] as const).map((where) => (
                  <CheckField
                    key={where}
                    label={t(`workbench.calls.settings.${where}`)}
                    hint={t(`workbench.calls.settings.${where}.hint`)}
                  >
                    <input
                      type="radio"
                      name="ba-calls-storage"
                      checked={current.storage === where}
                      onChange={() => set({ storage: where })}
                    />
                  </CheckField>
                ))}
              </FieldGroup>
              <div className="ba-calls-fields">
                <Field label={t("workbench.calls.settings.keep-for")}>
                  <select
                    value={current.keepHours}
                    onChange={(e) => set({ keepHours: Number(e.currentTarget.value) })}
                  >
                    {[...new Set([...KEEP, current.keepHours])]
                      .sort((a, b) => a - b)
                      .map((h) => (
                        <option key={h} value={h}>
                          {keepLabel(h, texts)}
                        </option>
                      ))}
                  </select>
                </Field>
                {size("maxMB", "workbench.calls.settings.max-mb", mbWrong)}
                {size("entryKB", "workbench.calls.settings.entry-kb", kbWrong)}
              </div>
            </div>
          </Section>

          <Section {...section("only")} description={t("workbench.calls.settings.only.hint")}>
            <div className="ba-calls-log__body">
              {callers.length === 0 && packages.length === 0 && (
                <p className="ba-calls__quiet">{t("workbench.calls.settings.only.none")}</p>
              )}
              {callers.length > 0 && (
                <Checks
                  label={t("workbench.calls.who")}
                  items={callers}
                  value={current.callers}
                  onChange={(value) => set({ callers: value })}
                  texts={pickerTexts}
                />
              )}
              {packages.length > 0 && (
                <Checks
                  label={t("workbench.calls.package")}
                  items={packages}
                  value={current.packages}
                  onChange={(value) => set({ packages: value })}
                  texts={pickerTexts}
                />
              )}
            </div>
          </Section>

          {freshNotice("form")}
          <SaveBar
            draft={draft}
            busy={busy === "form"}
            invalid={mbWrong || kbWrong}
            texts={german ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
            {...(said?.at === "form" && { message: { tone: said.tone, text: t(said.key) } })}
          />
        </form>
      </div>
    </div>
  );
}
