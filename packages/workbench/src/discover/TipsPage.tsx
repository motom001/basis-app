import { useCallback, useEffect, useState } from "react";
import {
  Button,
  ButtonRow,
  ListHead,
  EntryList,
  Facts,
  ListEntry,
  Notice,
  Tag,
  SearchField,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { askFirst } from "../web/ask.js";
import {
  OWN,
  localise,
  type Audience,
  type TipData,
  type TipsAnswer,
  type WorkbenchTip,
} from "./discover.js";
import { AnchorHelp, cause } from "./AnchorHelp.js";
import { call, OnOff, originText, type ToursShared } from "./ToursPage.js";
import { tryTip } from "./tools.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Tips (#61). After Ablago (motom001/dms), path web/src/werkbank/TippsWerkbank.tsx. In
 * the middle every tip with origin, area and audience; on the right the chosen one as a form. Own
 * tips are written here; tips of the app and of packages can be adapted: the adaptation is kept
 * apart, survives updates, shows a compare when the original changed, and goes back to the
 * original with one click. The switch holds for everyone at once.
 */
const CHANGED = "basis-app:tips-changed";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
};
export const NEW_TIP = "new";

export function useTips({
  api = "/api/workbench",
  fetcher = browserFetch,
}: Omit<ToursShared, "texts">) {
  const [answer, setAnswer] = useState<TipsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await call(fetcher, `${api}/tips`);
      if (!response.ok) throw new Error(String(response.status));
      setAnswer((await response.json()) as TipsAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    window.addEventListener("basis-app:tours-changed", again);
    return () => {
      window.removeEventListener(CHANGED, again);
      window.removeEventListener("basis-app:tours-changed", again);
    };
  }, [load]);
  return { answer, failed };
}

export interface TipListProps extends ToursShared {
  readonly current?: string;
  readonly hrefOf: (key: string) => string;
  /** Name of a tip's area; default the key. */
  readonly areaName?: (area: string) => string;
}

export function TipList({
  texts,
  api,
  fetcher,
  current,
  hrefOf,
  areaName = (a) => a,
}: TipListProps) {
  const t = texts.t;
  const lang = texts.language;
  const { answer, failed } = useTips({ ...(api ? { api } : {}), ...(fetcher ? { fetcher } : {}) });
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const list = (answer?.tips ?? []).filter(
    (x) =>
      !words ||
      [localise(x.data.text, lang), x.key, x.data.area ?? "", originText(x, texts)].some((s) =>
        s.toLowerCase().includes(words),
      ),
  );
  return (
    <div className="ba-discover-list">
      <ListHead
        title={t("workbench.discover.tips.title")}
        lead={t("workbench.discover.tips.lead")}
        action={
          <a className="ba-button ba-button--create ba-button--small" href={hrefOf(NEW_TIP)}>
            <span className="ba-button__label">{t("workbench.discover.tips.new")}</span>
          </a>
        }
      />
      <SearchField
        className="ba-discover-list__search"
        label={t("workbench.discover.search")}
        clearText={t("workbench.search.clear")}
        value={search}
        onChange={setSearch}
      />
      {failed && <Notice tone="bad">{t("workbench.discover.failed")}</Notice>}
      {!answer && !failed && (
        <p className="ba-discover__quiet">{t("workbench.discover.loading")}</p>
      )}
      {answer && list.length === 0 && (
        <p className="ba-discover__quiet">{t("workbench.discover.none")}</p>
      )}
      {list.length > 0 && (
        <EntryList label={t("workbench.discover.tips.title")}>
          {list.map((x) => (
            <ListEntry
              key={x.key}
              href={hrefOf(x.key)}
              current={x.key === current}
              title={localise(x.data.text, lang) || x.key}
              tag={
                x.errors ? (
                  <Tag tone="bad" small>
                    {t("workbench.discover.broken")}
                  </Tag>
                ) : !x.on ? (
                  <Tag tone="muted" small>
                    {t("workbench.discover.off")}
                  </Tag>
                ) : x.originalBefore ? (
                  <Tag tone="warn" small>
                    {t("workbench.discover.tips.original-changed")}
                  </Tag>
                ) : x.adapted ? (
                  <Tag small>{t("workbench.discover.tips.adapted")}</Tag>
                ) : undefined
              }
              sub={[
                originText(x, texts),
                ...(x.data.area ? [areaName(x.data.area)] : []),
                t(`workbench.discover.for.${x.data.for}`),
              ].join(" · ")}
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

export interface TipDetailProps extends ToursShared {
  readonly id: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly go: (key: string | null) => void;
  /** Where "Try" starts a tour; default "/". */
  readonly start?: string;
}

type Way = "target" | "tour" | "manual";
const wayOf = (d: TipData): Way => (d.tour ? "tour" : d.manual ? "manual" : "target");

export function TipDetail({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  id,
  help,
  narrow = false,
  go,
  start = "/",
}: TipDetailProps) {
  const t = texts.t;
  const { answer, failed } = useTips({ api, fetcher });
  const tip = answer?.tips.find((x) => x.key === id);
  if (failed) return <Notice tone="bad">{t("workbench.discover.failed")}</Notice>;
  if (!answer) return <p className="ba-discover__quiet">{t("workbench.discover.loading")}</p>;
  if (id !== NEW_TIP && !tip)
    return <Notice tone="warn">{t("workbench.discover.not-found")}</Notice>;
  return (
    <div className="ba-wb-page ba-discover-page">
      <PageHead
        title={
          tip
            ? localise(tip.data.text, texts.language) || tip.key
            : t("workbench.discover.tips.new")
        }
        over={t("workbench.discover.tips.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        {tip && <p className="ba-discover__quiet">{originText(tip, texts)}</p>}
      </PageHead>
      {tip && <OnOff texts={texts} kind="tips" api={api} fetcher={fetcher} item={tip} />}
      {tip?.errors && (
        <Notice tone="bad">
          <p>{t("workbench.discover.broken.lead")}</p>
          <ul>
            {tip.errors.map((e, i) => (
              <li key={i}>{cause(e, texts)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {tip?.originalBefore && tip.original && (
        <Compare texts={texts} before={tip.originalBefore} now={tip.original} />
      )}
      <TipForm
        key={id}
        texts={texts}
        api={api}
        fetcher={fetcher}
        tip={tip ?? null}
        answer={answer}
        go={go}
        start={start}
      />
    </div>
  );
}

/** The original changed since the adaptation (an update): how it was then, and how it is now. */
function Compare({ texts, before, now }: { texts: Texts; before: TipData; now: TipData }) {
  const t = texts.t;
  const show = (d: TipData) =>
    [
      localise(d.text, texts.language),
      d.target ?? d.tour ?? d.manual ?? "",
      d.area ?? "",
      t(`workbench.discover.for.${d.for}`),
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <Notice tone="warn">
      <p>{t("workbench.discover.tips.compare.lead")}</p>
      <Facts
        rows={[
          { label: t("workbench.discover.tips.compare.then"), value: show(before) },
          { label: t("workbench.discover.tips.compare.now"), value: show(now) },
        ]}
      />
    </Notice>
  );
}

function TipForm({
  texts,
  api,
  fetcher,
  tip,
  answer,
  go,
  start,
}: {
  texts: Texts;
  api: string;
  fetcher: typeof fetch;
  tip: WorkbenchTip | null;
  answer: TipsAnswer;
  go: (key: string | null) => void;
  start: string;
}) {
  const t = texts.t;
  const first: TipData = tip?.data ?? { text: { en: "", de: "" }, for: "everyone", target: "" };
  const [data, setData] = useState<TipData>(first);
  const [way, setWay] = useState<Way>(wayOf(first));
  const [errors, setErrors] = useState<readonly { field: string | null; text: string }[]>([]);
  const [note, setNote] = useState<{ tone: "good" | "warn" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const other = !!tip && tip.origin !== OWN;
  const languages = [...new Set(["en", "de", ...Object.keys(data.text)])];
  const set = (x: Partial<TipData>) => {
    setData({ ...data, ...x });
  };
  const fieldErrors = (field: string) =>
    errors
      .filter((e) => e.field === field)
      .map((e, i) => (
        <p key={i} className="ba-discover__field-error">
          {cause(e.text, texts)}
        </p>
      ));
  const cleaned = (): TipData => {
    const { target: _t, tour: _r, manual: _m, ...rest } = data;
    const value = data[way];
    return { ...rest, ...(value ? { [way]: value } : {}) };
  };
  const save = async () => {
    setBusy(true);
    try {
      const response = tip
        ? await call(fetcher, `${api}/tips/item`, "PUT", {
            key: tip.key,
            data: cleaned(),
            changed: tip.changed ?? "",
          })
        : await call(fetcher, `${api}/tips`, "POST", { data: cleaned() });
      const x = (await response.json().catch(() => ({}))) as {
        key?: string;
        error?: string;
        errors?: { field: string | null; text: string }[];
        by?: string | null;
        max?: number;
      };
      if (response.ok) {
        setErrors([]);
        setNote({ tone: "good", text: t("workbench.discover.saved") });
        changed();
        if (!tip && x.key) go(x.key);
        return;
      }
      setErrors(x.errors ?? []);
      setNote({
        tone: response.status === 409 ? "warn" : "bad",
        text: t(x.error ?? "workbench.discover.save-failed", { by: x.by ?? "?", max: x.max ?? 0 }),
      });
    } catch {
      setNote({ tone: "bad", text: t("workbench.discover.save-failed") });
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    if (!tip) return;
    const yes = t("workbench.discover.remove");
    if (!other && !(await askFirst(t("workbench.discover.remove.ask"), { yes, danger: true })))
      return;
    const response = await call(
      fetcher,
      `${api}/tips/item?key=${encodeURIComponent(tip.key)}`,
      "DELETE",
    );
    if (response.ok) {
      changed();
      if (!other) go(null);
      else {
        setData(tip.original ?? first);
        setWay(wayOf(tip.original ?? first));
        setNote({ tone: "good", text: t("workbench.discover.tips.reset-done") });
      }
    }
  };
  const page =
    way === "target" ? answer.anchors.find((a) => a.anchor === data.target)?.page : undefined;

  return (
    <div className="ba-discover-edit">
      <div className="ba-discover-edit__main">
        {other && <p className="ba-discover__quiet">{t("workbench.discover.tips.adapt-lead")}</p>}
        <fieldset className="ba-discover__fields">
          <legend>{t("workbench.discover.tips.text")}</legend>
          {languages.map((lang) => (
            <label key={lang} className="ba-discover__label">
              {t("workbench.discover.tips.text-in", { language: lang })}
              <textarea
                rows={2}
                maxLength={160}
                value={data.text[lang] ?? ""}
                onChange={(e) => {
                  set({ text: { ...data.text, [lang]: e.currentTarget.value } });
                }}
              />
            </label>
          ))}
          {fieldErrors("text")}
          <p className="ba-discover__quiet">{t("workbench.discover.tips.text-hint")}</p>
        </fieldset>
        <fieldset className="ba-discover__fields">
          <legend>{t("workbench.discover.tips.way")}</legend>
          {(["target", "tour", "manual"] as const).map((w) => (
            <label key={w} className="ba-discover__radio">
              <input
                type="radio"
                name="ba-tip-way"
                checked={way === w}
                onChange={() => {
                  setWay(w);
                }}
              />{" "}
              {t(`workbench.discover.tips.way.${w}`)}
            </label>
          ))}
          {way === "target" && (
            <label className="ba-discover__label">
              {t("workbench.discover.tips.target")}
              <input
                value={data.target ?? ""}
                onChange={(e) => {
                  set({ target: e.currentTarget.value });
                }}
              />
            </label>
          )}
          {way === "tour" && (
            <label className="ba-discover__label">
              {t("workbench.discover.tips.tour")}
              <select
                value={data.tour ?? ""}
                onChange={(e) => {
                  set({ tour: e.currentTarget.value });
                }}
              >
                <option value="" />
                {answer.tours.map((x) => (
                  <option key={x.key} value={x.key}>
                    {localise(x.title, texts.language)} ({x.key})
                  </option>
                ))}
              </select>
            </label>
          )}
          {way === "manual" && (
            <label className="ba-discover__label">
              {t("workbench.discover.tips.manual")}
              <input
                value={data.manual ?? ""}
                placeholder="/admin/backup/"
                onChange={(e) => {
                  set({ manual: e.currentTarget.value });
                }}
              />
            </label>
          )}
          {fieldErrors(way)}
          {errors
            .filter((e) => e.field === null)
            .map((e, i) => (
              <p key={i} className="ba-discover__field-error">
                {cause(e.text, texts)}
              </p>
            ))}
        </fieldset>
        <fieldset className="ba-discover__fields">
          <legend>{t("workbench.discover.tips.more")}</legend>
          <label className="ba-discover__label">
            {t("workbench.discover.tips.area")}
            <input
              value={data.area ?? ""}
              onChange={(e) => {
                set({ area: e.currentTarget.value });
              }}
            />
          </label>
          {fieldErrors("area")}
          <label className="ba-discover__label">
            {t("workbench.discover.tips.for")}
            <select
              value={data.for}
              onChange={(e) => {
                set({ for: e.currentTarget.value as Audience });
              }}
            >
              <option value="everyone">{t("workbench.discover.for.everyone")}</option>
              <option value="admins">{t("workbench.discover.for.admins")}</option>
            </select>
          </label>
          <p className="ba-discover__quiet">{t("workbench.discover.tips.for-hint")}</p>
        </fieldset>
        {note && <Notice tone={note.tone}>{note.text}</Notice>}
        <ButtonRow>
          <Button kind="primary" busy={busy} onClick={() => void save()}>
            {other ? t("workbench.discover.tips.save-adaptation") : t("workbench.discover.save")}
          </Button>
          {(page || (way === "tour" && data.tour)) && (
            <Button
              title={t("workbench.discover.try.title")}
              onClick={() => {
                const ok =
                  way === "tour" && data.tour
                    ? tryTip({ tour: data.tour }, start)
                    : page && data.target
                      ? tryTip({ page, anchor: data.target }, start)
                      : true;
                if (!ok) setNote({ tone: "warn", text: t("workbench.discover.blocked") });
              }}
            >
              {t("workbench.discover.try")}
            </Button>
          )}
          {tip && other && tip.adapted && (
            <Button onClick={() => void reset()}>{t("workbench.discover.tips.reset")}</Button>
          )}
          {tip && !other && (
            <Button kind="danger" onClick={() => void reset()}>
              {t("workbench.discover.remove")}
            </Button>
          )}
        </ButtonRow>
        {tip?.by && (
          <p className="ba-discover__quiet">
            {t("workbench.discover.saved-by", {
              by: tip.by,
              time: tip.changed ? new Date(tip.changed).toLocaleString(texts.language) : "",
            })}
          </p>
        )}
      </div>
      {way === "target" && (
        <AnchorHelp
          texts={texts}
          anchors={answer.anchors}
          withPageOnly
          insert={(a) => {
            set({ target: a });
          }}
        />
      )}
    </div>
  );
}
