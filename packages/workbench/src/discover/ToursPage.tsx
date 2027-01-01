import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  ButtonRow,
  EntryList,
  ListEntry,
  Notice,
  Tag,
  SearchField,
  ListHead,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { askFirst } from "../web/ask.js";
import {
  OWN,
  localise,
  type LineError,
  type TourCheck,
  type ToursAnswer,
  type WorkbenchTour,
} from "./discover.js";
import { AnchorHelp, LineErrors } from "./AnchorHelp.js";
import { pickAnchor, pickedAnchor, tryTour } from "./tools.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Tours (#60). After Ablago (motom001/dms), path web/src/werkbank/Rundgaenge.tsx. In
 * the middle every tour (of the app, of packages and own ones) with origin, start, audience, steps
 * and on/off; on the right the chosen one: own ones as a YAML file to edit (anchor help, "Pick in
 * the app", "Check" with line and cause, "Try" in a new window), the others to look at with "Copy
 * as own". The switch holds for everyone at once. Saving only without errors, and never over a
 * colleague's edit.
 */
const CHANGED = "basis-app:tours-changed";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
};
/** The id of the page for a new tour. */
export const NEW_TOUR = "new";
const COPY = "basis-app:tour-copy";

export interface ToursShared {
  readonly texts: Texts;
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}

export const call = (fetcher: typeof fetch, url: string, method = "GET", body?: unknown) =>
  fetcher(url, {
    method,
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

export const originText = (
  x: { readonly origin: string; readonly packageName?: string },
  texts: Texts,
) =>
  x.origin === "app"
    ? texts.t("workbench.discover.origin.app")
    : x.origin === OWN
      ? texts.t("workbench.discover.origin.own")
      : texts.t("workbench.discover.origin.package", { name: x.packageName ?? x.origin.slice(8) });

/** The list of tours, shared by list and page. */
export function useTours({
  api = "/api/workbench",
  fetcher = browserFetch,
}: Omit<ToursShared, "texts">) {
  const [answer, setAnswer] = useState<ToursAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await call(fetcher, `${api}/tours`);
      if (!response.ok) throw new Error(String(response.status));
      setAnswer((await response.json()) as ToursAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    return () => {
      window.removeEventListener(CHANGED, again);
    };
  }, [load]);
  return { answer, failed, load };
}

export interface TourListProps extends ToursShared {
  readonly current?: string;
  /** Where a tour's page is, usually `areas.href("tours", key)`. */
  readonly hrefOf: (key: string) => string;
}

export function TourList({ texts, api, fetcher, current, hrefOf }: TourListProps) {
  const t = texts.t;
  const lang = texts.language;
  const { answer, failed } = useTours({ ...(api ? { api } : {}), ...(fetcher ? { fetcher } : {}) });
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const list = (answer?.tours ?? []).filter(
    (x) =>
      !words ||
      [localise(x.title, lang), localise(x.description, lang), x.key, originText(x, texts)].some(
        (s) => s.toLowerCase().includes(words),
      ),
  );
  return (
    <div className="ba-discover-list">
      <ListHead
        title={t("workbench.discover.tours.title")}
        lead={t("workbench.discover.tours.lead")}
        action={
          <a className="ba-button ba-button--create ba-button--small" href={hrefOf(NEW_TOUR)}>
            <span className="ba-button__label">{t("workbench.discover.tours.new")}</span>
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
        <EntryList label={t("workbench.discover.tours.title")}>
          {list.map((x) => (
            <ListEntry
              key={x.key}
              href={hrefOf(x.key)}
              current={x.key === current}
              title={localise(x.title, lang) || x.key}
              tag={
                x.errors ? (
                  <Tag tone="bad" small>
                    {t("workbench.discover.broken")}
                  </Tag>
                ) : !x.on ? (
                  <Tag tone="muted" small>
                    {t("workbench.discover.off")}
                  </Tag>
                ) : undefined
              }
              sub={[
                originText(x, texts),
                t(`workbench.discover.start.${x.start}`),
                t(`workbench.discover.for.${x.for}`),
                t("workbench.discover.steps", { count: x.steps }),
              ].join(" · ")}
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

export interface TourDetailProps extends ToursShared {
  /** Full key, or `NEW_TOUR`. */
  readonly id: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Opens a page of the Workbench (after saving, copying or removing). */
  readonly go: (key: string | null) => void;
  /** Where "Try" and "Pick in the app" start; default "/". */
  readonly start?: string;
}

const TEMPLATE = `key: my_tour
title:
  en: My tour
  de: Mein Rundgang
description:
  en: What this tour shows.
  de: Was dieser Rundgang zeigt.
steps:
  - key: first
    title:
      en: First step
      de: Erster Schritt
    text:
      en: What is here.
      de: Was hier ist.
`;

export function TourDetail({
  texts,
  api = "/api/workbench",
  fetcher = browserFetch,
  id,
  help,
  narrow = false,
  go,
  start = "/",
}: TourDetailProps) {
  const t = texts.t;
  const lang = texts.language;
  const { answer, failed } = useTours({ api, fetcher });
  const tour = answer?.tours.find((x) => x.key === id);
  if (failed) return <Notice tone="bad">{t("workbench.discover.failed")}</Notice>;
  if (!answer) return <p className="ba-discover__quiet">{t("workbench.discover.loading")}</p>;
  if (id !== NEW_TOUR && !tour)
    return <Notice tone="warn">{t("workbench.discover.not-found")}</Notice>;
  const title = tour ? localise(tour.title, lang) || tour.key : t("workbench.discover.tours.new");
  return (
    <div className="ba-wb-page ba-discover-page">
      <PageHead
        title={title}
        over={t("workbench.discover.tours.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        {tour && <p className="ba-discover__quiet">{localise(tour.description, lang)}</p>}
      </PageHead>
      {tour && <OnOff texts={texts} kind="tours" api={api} fetcher={fetcher} item={tour} />}
      {tour?.errors && (
        <Notice tone="bad">
          <p>{t("workbench.discover.broken.lead")}</p>
          <LineErrors texts={texts} errors={tour.errors.map((text) => ({ line: null, text }))} />
        </Notice>
      )}
      {!tour || tour.origin === OWN ? (
        <OwnTour
          key={id}
          texts={texts}
          api={api}
          fetcher={fetcher}
          tour={tour ?? null}
          anchors={answer.anchors}
          go={go}
          start={start}
        />
      ) : (
        <OtherTour texts={texts} api={api} fetcher={fetcher} tour={tour} go={go} start={start} />
      )}
    </div>
  );
}

/** On or off for everyone, at once. */
export function OnOff({
  texts,
  kind,
  api,
  fetcher,
  item,
}: {
  texts: Texts;
  kind: "tours" | "tips";
  api: string;
  fetcher: typeof fetch;
  item: { readonly key: string; readonly on: boolean };
}) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="ba-discover__switch">
      <input
        type="checkbox"
        checked={item.on}
        disabled={busy}
        onChange={(e) => {
          const on = e.currentTarget.checked;
          setBusy(true);
          void call(fetcher, `${api}/${kind}/on`, "PUT", { key: item.key, on })
            .then(changed)
            .finally(() => {
              setBusy(false);
            });
        }}
      />{" "}
      {texts.t(`workbench.discover.${kind}.on`)}
    </label>
  );
}

/** Check the file; for "Try" with the tour as this person would see it. */
async function check(
  fetcher: typeof fetch,
  api: string,
  yaml: string,
  origin?: string,
): Promise<TourCheck> {
  const response = await call(fetcher, `${api}/tours/check`, "POST", {
    yaml,
    ...(origin ? { origin } : {}),
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as TourCheck;
}

function OtherTour({
  texts,
  api,
  fetcher,
  tour,
  go,
  start,
}: {
  texts: Texts;
  api: string;
  fetcher: typeof fetch;
  tour: WorkbenchTour;
  go: (key: string | null) => void;
  start: string;
}) {
  const t = texts.t;
  const [note, setNote] = useState<string | null>(null);
  return (
    <>
      <p className="ba-discover__quiet">
        {originText(tour, texts)} · {t(`workbench.discover.start.${tour.start}`)} ·{" "}
        {t(`workbench.discover.for.${tour.for}`)}
      </p>
      <h3 className="ba-discover__h3">{t("workbench.discover.file")}</h3>
      <p className="ba-discover__quiet">{t("workbench.discover.file.read-only")}</p>
      <pre className="ba-discover__file">{tour.yaml}</pre>
      <ButtonRow>
        {!tour.errors && (
          <Button
            title={t("workbench.discover.try.title")}
            onClick={() => {
              void check(fetcher, api, tour.yaml, tour.origin).then((c) => {
                if (!c.tour) setNote(t("workbench.discover.try.nothing"));
                else if (!tryTour(c.tour, start)) setNote(t("workbench.discover.blocked"));
              });
            }}
          >
            {t("workbench.discover.try")}
          </Button>
        )}
        {tour.yaml && (
          <Button
            onClick={() => {
              try {
                sessionStorage.setItem(COPY, tour.yaml.replace(/^(start|page): .*\n/gmu, ""));
              } catch {
                // the new page starts from the template
              }
              go(NEW_TOUR);
            }}
          >
            {t("workbench.discover.copy")}
          </Button>
        )}
      </ButtonRow>
      {note && <Notice tone="warn">{note}</Notice>}
    </>
  );
}

function OwnTour({
  texts,
  api,
  fetcher,
  tour,
  anchors,
  go,
  start,
}: {
  texts: Texts;
  api: string;
  fetcher: typeof fetch;
  tour: WorkbenchTour | null;
  anchors: ToursAnswer["anchors"];
  go: (key: string | null) => void;
  start: string;
}) {
  const t = texts.t;
  const [yaml, setYaml] = useState(() => {
    if (tour) return tour.yaml;
    try {
      const copy = sessionStorage.getItem(COPY);
      sessionStorage.removeItem(COPY);
      if (copy) return copy;
    } catch {
      // no copy
    }
    return TEMPLATE;
  });
  const [errors, setErrors] = useState<readonly LineError[]>([]);
  const [note, setNote] = useState<{ tone: "good" | "warn" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = yaml !== (tour?.yaml ?? "");

  const insert = (anchor: string) => {
    const el = area.current;
    const at = el?.selectionStart ?? yaml.length;
    const till = el?.selectionEnd ?? at;
    setYaml(yaml.slice(0, at) + anchor + yaml.slice(till));
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(at + anchor.length, at + anchor.length);
    }, 0);
  };
  const runCheck = async () => {
    const c = await check(fetcher, api, yaml);
    setErrors(c.errors);
    setNote(c.errors.length ? null : { tone: "good", text: t("workbench.discover.checked") });
    return c;
  };
  const save = async () => {
    setBusy(true);
    try {
      const response = tour
        ? await call(
            fetcher,
            `${api}/tours/own/${encodeURIComponent(tour.key.slice(OWN.length + 1))}`,
            "PUT",
            {
              yaml,
              changed: tour.changed,
            },
          )
        : await call(fetcher, `${api}/tours`, "POST", { yaml });
      const x = (await response.json().catch(() => ({}))) as {
        key?: string;
        errors?: LineError[];
        error?: string;
        by?: string | null;
        max?: number;
      };
      if (response.ok) {
        setErrors([]);
        setNote({ tone: "good", text: t("workbench.discover.saved") });
        changed();
        if (x.key && x.key !== tour?.key) go(x.key);
        return;
      }
      if (x.errors) setErrors(x.errors);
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
  const remove = async () => {
    if (!tour) return;
    const yes = t("workbench.discover.remove");
    if (!(await askFirst(t("workbench.discover.remove.ask"), { yes, danger: true }))) return;
    const response = await call(
      fetcher,
      `${api}/tours/own/${encodeURIComponent(tour.key.slice(OWN.length + 1))}`,
      "DELETE",
    );
    if (response.ok) {
      changed();
      go(null);
    }
  };

  return (
    <div className="ba-discover-edit">
      <div className="ba-discover-edit__main">
        <label className="ba-discover__label" htmlFor="ba-tour-file">
          {t("workbench.discover.file")}
        </label>
        <p className="ba-discover__quiet">{t("workbench.discover.file.lead")}</p>
        <textarea
          id="ba-tour-file"
          ref={area}
          className="ba-discover__editor"
          spellCheck={false}
          rows={22}
          value={yaml}
          onChange={(e) => {
            setYaml(e.currentTarget.value);
          }}
        />
        <LineErrors texts={texts} errors={errors} />
        {note && <Notice tone={note.tone}>{note.text}</Notice>}
        <ButtonRow>
          <Button
            kind="primary"
            busy={busy}
            disabled={!dirty && !!tour}
            onClick={() => void save()}
          >
            {t("workbench.discover.save")}
          </Button>
          <Button onClick={() => void runCheck()}>{t("workbench.discover.check")}</Button>
          <Button
            title={t("workbench.discover.try.title")}
            onClick={() => {
              void runCheck().then((c) => {
                if (c.tour && !tryTour(c.tour, start))
                  setNote({ tone: "warn", text: t("workbench.discover.blocked") });
              });
            }}
          >
            {t("workbench.discover.try")}
          </Button>
          <Button
            title={t("workbench.discover.pick.title")}
            onClick={() => {
              if (!pickAnchor(start)) {
                setNote({ tone: "warn", text: t("workbench.discover.blocked") });
                return;
              }
              void pickedAnchor().then((a) => {
                if (a) insert(a);
              });
            }}
          >
            {t("workbench.discover.pick")}
          </Button>
          {tour && (
            <Button kind="danger" onClick={() => void remove()}>
              {t("workbench.discover.remove")}
            </Button>
          )}
        </ButtonRow>
        {tour?.by && (
          <p className="ba-discover__quiet">
            {t("workbench.discover.saved-by", {
              by: tour.by,
              time: tour.changed ? new Date(tour.changed).toLocaleString(texts.language) : "",
            })}
          </p>
        )}
      </div>
      <AnchorHelp texts={texts} anchors={anchors} insert={insert} />
    </div>
  );
}
