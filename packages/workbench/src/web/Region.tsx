/**
 * Workbench → Region: country, state and time zone, the formats with a preview of the draft, and
 * this year's holidays. From Ablago (motom001/dms), paths web/src/werkbank/Region.tsx and
 * RegionFormate.tsx.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Notice,
  SaveBar,
  useDraft,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
} from "@basis-app/ui";
import {
  CURRENCY_POSITIONS,
  DATE_FORMATS,
  DEFAULT_REGION,
  NUMBER_FORMATS,
  PHONE_FORMATS,
  regionFormat,
  TIME_FORMATS,
  WEEK_STARTS,
  type Formats,
  type Region,
  type RegionFormat,
} from "../region.js";
import type { HolidayRules } from "../holidays.js";
import type { RegionAnswer } from "../server/region.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "./fetch.js";

export interface RegionApi {
  load(): Promise<RegionAnswer>;
  save(region: Region): Promise<RegionAnswer>;
}

class RegionRequestError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(problems.join(", "));
  }
}

/** `GET/PUT <api>/region?lang=…`. */
export const regionApi = (api = "/api/workbench", language = "de"): RegionApi => {
  const url = `${api}/region?lang=${encodeURIComponent(language)}`;
  const send = async (init: RequestInit = {}) => {
    const response = await browserFetch(url, {
      credentials: "same-origin",
      ...init,
      headers: { accept: "application/json", "content-type": "application/json" },
    });
    if (!response.ok) {
      const answer = (await response.json().catch(() => ({}))) as { problems?: string[] };
      throw new RegionRequestError(answer.problems ?? []);
    }
    return (await response.json()) as RegionAnswer;
  };
  return {
    load: () => send(),
    save: (region) => send({ method: "PUT", body: JSON.stringify(region) }),
  };
};

export function useRegion(api: RegionApi) {
  const [answer, setAnswer] = useState<RegionAnswer>();
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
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
  return { answer, failed, reload, setAnswer, api };
}
export type RegionState = ReturnType<typeof useRegion>;

/**
 * The region for every page (`GET /api/look/region`) as a formatter in the person's language:
 * `today()`, `date()`, `number()`, `amount()`, holidays.
 */
export function useRegionFormat(
  language: string,
  {
    url = "/api/look/region",
    rules,
  }: { readonly url?: string; readonly rules?: readonly HolidayRules[] } = {},
): RegionFormat {
  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  useEffect(() => {
    let live = true;
    void browserFetch(url, { credentials: "same-origin", headers: { accept: "application/json" } })
      .then(async (r) => (r.ok ? ((await r.json()) as Region) : null))
      .then((r) => {
        if (live && r) setRegion(r);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]);
  return useMemo(() => regionFormat(region, language, rules), [region, language, rules]);
}

/** Monday, 2026-11-23: seven days from there for the weekday names. */
const MONDAY = Date.UTC(2026, 10, 23, 12);
const dayName = (language: string, n: number, style: "short" | "long" = "short") =>
  new Intl.DateTimeFormat(language, { weekday: style, timeZone: "UTC" }).format(
    new Date(MONDAY + (n - 1) * 86_400_000),
  );
const LIKE_LANGUAGE = "";
const DAY_PRESETS: readonly (readonly [string, readonly number[]])[] = [
  ["mon-fri", [1, 2, 3, 4, 5]],
  ["mon-sat", [1, 2, 3, 4, 5, 6]],
  ["mon-sun", [1, 2, 3, 4, 5, 6, 7]],
];

function Choice<T extends string | number>({
  label,
  value,
  values,
  text,
  likeLanguage,
  set,
}: {
  readonly label: string;
  readonly value: T | null;
  readonly values: readonly T[];
  readonly text: (value: T) => string;
  /** The first entry "like the language" (`null`). */
  readonly likeLanguage?: string;
  readonly set: (value: T | null) => void;
}) {
  return (
    <label className="ba-wb-field">
      <span>{label}</span>
      <select
        value={value === null ? LIKE_LANGUAGE : String(value)}
        onChange={(e) => {
          const next = e.currentTarget.value;
          set(next === LIKE_LANGUAGE ? null : (values.find((v) => String(v) === next) ?? null));
        }}
      >
        {likeLanguage !== undefined && <option value={LIKE_LANGUAGE}>{likeLanguage}</option>}
        {values.map((v) => (
          <option key={v} value={String(v)}>
            {text(v)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Sample values in the formats of the draft. */
function preview(region: Region, texts: Texts): readonly (readonly [string, string])[] {
  const f = regionFormat(region, texts.language);
  const moment = new Date("2026-11-24T13:05:00Z");
  return [
    [
      texts.t("workbench.region.formats.date"),
      f.date(moment, { day: "2-digit", month: "2-digit", year: "numeric" }),
    ],
    [
      texts.t("workbench.region.formats.time"),
      f.date(moment, { hour: "2-digit", minute: "2-digit" }),
    ],
    [
      texts.t("workbench.region.formats.long"),
      f.date(moment, { dateStyle: "full", timeStyle: "short" }),
    ],
    [
      texts.t("workbench.region.formats.numbers"),
      f.number(1234567.89, { maximumFractionDigits: 2 }),
    ],
    [texts.t("workbench.region.formats.amount"), f.amount(1234.5)],
    [
      texts.t("workbench.region.formats.week-start"),
      dayName(texts.language, f.weekStart(), "long"),
    ],
  ];
}

export function RegionPage({
  state,
  texts,
}: {
  readonly state: RegionState;
  readonly texts: Texts;
}) {
  const saved = state.answer?.region ?? null;
  const [current, setCurrent] = useState<Region | null>(null);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (saved && !current) setCurrent(saved);
  }, [saved, current]);
  const saveTexts = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(saved, current, {
    off: !current,
    texts: saveTexts,
    reset: () => {
      setCurrent(saved);
      setMessage(undefined);
    },
  });
  if (!state.answer || !current)
    return state.failed ? (
      <Notice tone="bad">{texts.t("workbench.region.failed")}</Notice>
    ) : (
      <p className="ba-wb-quiet">{texts.t("workbench.overview.loading")}</p>
    );
  const answer = state.answer;
  const f = current.formats;
  const setFormats = (part: Partial<Formats>) =>
    setCurrent({ ...current, formats: { ...f, ...part } });
  const days = (list: readonly number[]) =>
    setFormats({ workingDays: [...new Set(list)].sort((a, b) => a - b) });
  const like = texts.t("workbench.region.formats.like-language");
  const year = answer.holidays[0]?.date.slice(0, 4) ?? "";
  const holidayDay = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(texts.language, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      timeZone: "UTC",
    });

  async function save() {
    if (!current) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await state.api.save(current);
      state.setAnswer(next);
      setCurrent(next.region);
      setMessage({ tone: "good", text: texts.t("workbench.region.saved") });
    } catch (error) {
      const problems = error instanceof RegionRequestError ? error.problems : [];
      setMessage({
        tone: "bad",
        text: problems.length
          ? problems.map((p) => texts.t(`workbench.region.problem.${p}`)).join(" ")
          : texts.t("workbench.region.save-failed"),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="ba-wb-design"
      onKeyDown={draft.onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="ba-wb-quiet">{texts.t("workbench.region.lead")}</p>
      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.region.place")}</legend>
        <div className="ba-wb-design__grid">
          <label className="ba-wb-field">
            <span>{texts.t("workbench.region.country")}</span>
            <select
              value={current.country}
              onChange={(e) =>
                setCurrent({ ...current, country: e.currentTarget.value, state: null })
              }
            >
              {Object.entries(answer.countries).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="ba-wb-field">
            <span>{texts.t("workbench.region.state")}</span>
            <select
              value={current.state ?? ""}
              onChange={(e) => setCurrent({ ...current, state: e.currentTarget.value || null })}
            >
              <option value="">{texts.t("workbench.region.state.none")}</option>
              {Object.entries(answer.states).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <small className="ba-wb-quiet">{texts.t("workbench.region.state.hint")}</small>
          </label>
          <label className="ba-wb-field">
            <span>{texts.t("workbench.region.time-zone")}</span>
            <select
              value={current.timeZone}
              onChange={(e) => setCurrent({ ...current, timeZone: e.currentTarget.value })}
            >
              {(answer.timeZones.includes(current.timeZone)
                ? answer.timeZones
                : [current.timeZone, ...answer.timeZones]
              ).map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <small className="ba-wb-quiet">{texts.t("workbench.region.time-zone.hint")}</small>
          </label>
        </div>
      </fieldset>

      <fieldset className="ba-wb-fieldset">
        <legend>{texts.t("workbench.region.formats")}</legend>
        <p className="ba-wb-quiet">{texts.t("workbench.region.formats.lead")}</p>
        <div className="ba-wb-design__grid">
          <Choice
            label={texts.t("workbench.region.formats.date")}
            value={f.date}
            values={DATE_FORMATS}
            likeLanguage={like}
            text={(v) => texts.t(`workbench.region.formats.date.${v}`)}
            set={(date) => setFormats({ date })}
          />
          <Choice
            label={texts.t("workbench.region.formats.time")}
            value={f.time}
            values={TIME_FORMATS}
            likeLanguage={like}
            text={(v) => texts.t(`workbench.region.formats.time.${v}`)}
            set={(time) => setFormats({ time })}
          />
          <Choice
            label={texts.t("workbench.region.formats.numbers")}
            value={f.numbers}
            values={NUMBER_FORMATS}
            likeLanguage={like}
            text={(v) => v}
            set={(numbers) => setFormats({ numbers })}
          />
          <Choice
            label={texts.t("workbench.region.formats.currency-position")}
            value={f.currencyPosition}
            values={CURRENCY_POSITIONS}
            likeLanguage={like}
            text={(v) => texts.t(`workbench.region.formats.currency-position.${v}`)}
            set={(currencyPosition) => setFormats({ currencyPosition })}
          />
          <label className="ba-wb-field">
            <span>{texts.t("workbench.region.formats.currency")}</span>
            <input
              className="ba-wb-mono"
              maxLength={3}
              value={f.currency}
              onChange={(e) => setFormats({ currency: e.currentTarget.value.toUpperCase() })}
            />
            <small className="ba-wb-quiet">
              {texts.t("workbench.region.formats.currency.hint")}
            </small>
          </label>
          <Choice
            label={texts.t("workbench.region.formats.phone")}
            value={f.phone}
            values={PHONE_FORMATS}
            text={(v) => texts.t(`workbench.region.formats.phone.${v}`)}
            set={(phone) => setFormats({ phone: phone ?? f.phone })}
          />
          <label className="ba-wb-field">
            <span>{texts.t("workbench.region.formats.calling-code")}</span>
            <input
              inputMode="numeric"
              maxLength={3}
              value={f.callingCode}
              onChange={(e) =>
                setFormats({ callingCode: e.currentTarget.value.replace(/\D/gu, "") })
              }
            />
            <small className="ba-wb-quiet">
              {texts.t("workbench.region.formats.calling-code.hint")}
            </small>
          </label>
          <Choice
            label={texts.t("workbench.region.formats.week-start")}
            value={f.weekStart}
            values={WEEK_STARTS}
            likeLanguage={like}
            text={(v) => dayName(texts.language, v, "long")}
            set={(weekStart) => setFormats({ weekStart })}
          />
        </div>
        <div className="ba-wb-field">
          <span>{texts.t("workbench.region.formats.working-days")}</span>
          <div className="ba-wb-days">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <label key={n} className="ba-wb-choice">
                <input
                  type="checkbox"
                  checked={f.workingDays.includes(n)}
                  onChange={(e) =>
                    days(
                      e.currentTarget.checked
                        ? [...f.workingDays, n]
                        : f.workingDays.filter((d) => d !== n),
                    )
                  }
                />
                <span title={dayName(texts.language, n, "long")}>{dayName(texts.language, n)}</span>
              </label>
            ))}
            {DAY_PRESETS.map(([key, list]) => (
              <Button key={key} small onClick={() => days(list)}>
                {texts.t(`workbench.region.formats.working-days.${key}`)}
              </Button>
            ))}
          </div>
          <small className="ba-wb-quiet">
            {texts.t("workbench.region.formats.working-days.hint")}
          </small>
        </div>
        <h3 className="ba-wb-region__h">{texts.t("workbench.region.formats.preview")}</h3>
        <dl className="ba-wb-region__preview">
          {preview(current, texts).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </fieldset>

      <section className="ba-wb-fieldset" aria-labelledby="ba-wb-holidays">
        <h2 id="ba-wb-holidays" className="ba-wb-region__h">
          {year
            ? texts.t("workbench.region.holidays.year", { year })
            : texts.t("workbench.region.holidays")}
        </h2>
        {draft.changed && (
          <p className="ba-wb-quiet">{texts.t("workbench.region.holidays.saved-state")}</p>
        )}
        {!answer.region.state ? (
          <p className="ba-wb-quiet">{texts.t("workbench.region.holidays.none")}</p>
        ) : (
          <ul className="ba-wb-region__holidays">
            {answer.holidays.map((h) => (
              <li key={h.date}>
                <span className="ba-wb-quiet">{holidayDay(h.date)}</span> {h.name}
              </li>
            ))}
          </ul>
        )}
        <p className="ba-wb-quiet">{texts.t("workbench.region.holidays.used-for")}</p>
      </section>

      <SaveBar
        draft={draft}
        item={texts.t("workbench.area.region.name")}
        texts={saveTexts}
        busy={busy}
        {...(message ? { message } : {})}
      />
    </form>
  );
}
