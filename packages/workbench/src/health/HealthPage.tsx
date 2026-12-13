import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button, Facts, Notice, SectionTitle, Tag } from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import type {
  FolderState,
  HealthAnswer,
  Sample,
  StorageLevel,
  StorageSettings,
  Threshold,
  Unit,
} from "./health.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Maintenance and troubleshooting → System health (#65). From Ablago (motom001/dms),
 * paths web/src/werkbank/Auslastung.tsx, Speicherplatz.tsx and Datenbank.tsx: load (CPU, memory,
 * network with the last hour), storage per folder with thresholds, what runs in the background,
 * and slow store queries when the store can measure them. On the phone load and storage come first
 * (they do on every width). Reloads every 30 seconds while open.
 */
export interface HealthPageProps {
  readonly texts: Texts;
  /** Start of the Workbench's routes; default "/api/workbench". */
  readonly api?: string;
  /** Link to the page in the manual (#53). */
  readonly help?: string;
  readonly narrow?: boolean;
  /** Tests and demos pass their own; default `fetch`. */
  readonly fetcher?: typeof fetch;
  /** Reload every … ms; 0 = never. Default 30 000. */
  readonly every?: number;
}

const send = (fetcher: typeof fetch, url: string, init?: RequestInit) =>
  fetcher(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });

export function bytes(value: number, language: string): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = value;
  let unit = 0;
  while (v >= 1024 && unit < units.length - 1) {
    v /= 1024;
    unit += 1;
  }
  const digits = unit >= 3 ? 1 : 0;
  return `${v.toLocaleString(language, { maximumFractionDigits: digits })} ${units[unit] ?? "B"}`;
}

const LEVEL_TONE: Record<StorageLevel, "good" | "warn" | "bad"> = {
  ok: "good",
  warning: "warn",
  limit: "bad",
};

export function HealthPage({
  texts,
  api = "/api/workbench",
  help,
  narrow = false,
  fetcher = browserFetch,
  every = 30_000,
}: HealthPageProps) {
  const [state, setState] = useState<HealthAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await send(fetcher, `${api}/health`);
      if (!response.ok) throw new Error(String(response.status));
      setState((await response.json()) as HealthAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
    if (!every) return;
    const timer = setInterval(() => void load(), every);
    return () => {
      clearInterval(timer);
    };
  }, [load, every]);
  const t = texts.t;

  return (
    <div className="ba-wb-page ba-health">
      <PageHead
        title={t("workbench.health.title")}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>{t("workbench.health.lead")}</p>
      </PageHead>
      {failed && <Notice tone="bad">{t("workbench.health.failed")}</Notice>}
      {!state && !failed && <p className="ba-health__quiet">{t("workbench.health.loading")}</p>}
      {state && (
        <>
          <LoadPart state={state} texts={texts} />
          <StoragePart
            state={state}
            texts={texts}
            fetcher={fetcher}
            api={api}
            changed={(storage) => {
              setState({ ...state, storage });
            }}
          />
          <WorkersPart state={state} texts={texts} />
          {state.queries && <QueriesPart queries={state.queries} texts={texts} />}
          <p>
            <Button small onClick={() => void load()}>
              {t("workbench.health.reload")}
            </Button>
          </p>
        </>
      )}
    </div>
  );
}

function Missing({ texts }: { readonly texts: Texts }) {
  return (
    <span className="ba-health__quiet" title={texts.t("workbench.health.not-available.help")}>
      {texts.t("workbench.health.not-available")}
    </span>
  );
}

/** A small curve of the last hour; nothing below two samples. */
function Curve({
  points,
  pick,
  title,
  format,
  texts,
  ceiling,
}: {
  readonly points: readonly Sample[];
  readonly pick: (sample: Sample) => number | null;
  readonly title: string;
  readonly format: (value: number) => string;
  readonly texts: Texts;
  /** Fixed top (100 for percent); otherwise the highest value. */
  readonly ceiling?: number;
}) {
  const values = points.map(pick);
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2)
    return (
      <p className="ba-health__quiet ba-health__nocurve">
        {texts.t("workbench.health.load.no-curve")}
      </p>
    );
  const max = Math.max(...known);
  const top = ceiling ?? (max || 1);
  const width = 240;
  const height = 40;
  const step = width / Math.max(1, values.length - 1);
  const line = values
    .map((v, i) =>
      v === null ? null : `${(i * step).toFixed(1)},${(height - (v / top) * height).toFixed(1)}`,
    )
    .filter((p): p is string => p !== null)
    .join(" ");
  return (
    <svg
      className="ba-health__curve"
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={texts.t("workbench.health.load.curve", {
        title,
        count: values.length,
        max: format(max),
      })}
    >
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function LoadPart({ state, texts }: { readonly state: HealthAnswer; readonly texts: Texts }) {
  const { load } = state;
  const t = texts.t;
  const lang = texts.language;
  const percent = (v: number) => `${v.toLocaleString(lang, { maximumFractionDigits: 1 })} %`;
  const rate = (v: number) => t("workbench.health.network.per-second", { value: bytes(v, lang) });
  return (
    <section aria-labelledby="health-load">
      <SectionTitle id="health-load">{t("workbench.health.load.title")}</SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.load.lead")}</p>
      {load.warnings.map((w) => (
        <Notice tone="warn" key={w}>
          {t(`workbench.health.warning.${w}`)} {t("workbench.health.warning.text")}
        </Notice>
      ))}
      <div className="ba-health__grid">
        <div className="ba-health__tile">
          <h3>
            {t("workbench.health.cpu.title")}{" "}
            {load.now.cpu === null ? (
              <Missing texts={texts} />
            ) : (
              <strong>{percent(load.now.cpu)}</strong>
            )}
          </h3>
          <Curve
            points={load.history}
            pick={(s) => s.cpu}
            ceiling={100}
            title={t("workbench.health.cpu.title")}
            format={percent}
            texts={texts}
          />
          <p className="ba-health__quiet">
            {t(
              load.coresLimited ? "workbench.health.cpu.cores" : "workbench.health.cpu.cores-free",
              {
                count: load.cores,
              },
            )}
          </p>
          <p className="ba-health__quiet">
            {t("workbench.health.cpu.average", {
              one: load.loadAverage[0].toLocaleString(lang),
              five: load.loadAverage[1].toLocaleString(lang),
              fifteen: load.loadAverage[2].toLocaleString(lang),
              cores: load.hostCores,
            })}
          </p>
        </div>
        <div className="ba-health__tile">
          <h3>
            {t("workbench.health.memory.title")}{" "}
            {load.now.memory === null ? (
              <Missing texts={texts} />
            ) : (
              <strong>{percent(load.now.memory)}</strong>
            )}
          </h3>
          <Curve
            points={load.history}
            pick={(s) => s.memory}
            ceiling={100}
            title={t("workbench.health.memory.title")}
            format={percent}
            texts={texts}
          />
          {load.memory.used !== null && load.memory.limit !== null && (
            <p className="ba-health__quiet">
              {t(
                load.memory.unlimited
                  ? "workbench.health.memory.unlimited"
                  : "workbench.health.memory.used",
                {
                  used: bytes(load.memory.used, lang),
                  limit: bytes(load.memory.limit, lang),
                },
              )}
            </p>
          )}
          <Facts
            framed={false}
            rows={[
              {
                label: t("workbench.health.memory.app"),
                value:
                  load.shares.app === null ? (
                    <Missing texts={texts} />
                  ) : (
                    bytes(load.shares.app, lang)
                  ),
              },
              {
                label: t("workbench.health.memory.packages"),
                value:
                  load.shares.packages === null
                    ? t("workbench.health.memory.packages-off")
                    : bytes(load.shares.packages, lang),
              },
            ]}
          />
        </div>
        <div className="ba-health__tile">
          <h3>{t("workbench.health.network.title")}</h3>
          {load.now.rx === null || load.now.tx === null ? (
            <p>
              <Missing texts={texts} />
            </p>
          ) : (
            <p>
              {t("workbench.health.network.value", {
                rx: rate(load.now.rx),
                tx: rate(load.now.tx),
              })}
            </p>
          )}
          <Curve
            points={load.history}
            pick={(s) => (s.rx === null || s.tx === null ? null : s.rx + s.tx)}
            title={t("workbench.health.network.title")}
            format={rate}
            texts={texts}
          />
        </div>
      </div>
    </section>
  );
}

function Bar({ folder, texts }: { readonly folder: FolderState; readonly texts: Texts }) {
  if (folder.total === null || folder.free === null || folder.used === null)
    return <p className="ba-health__quiet">{texts.t("workbench.health.storage.not-measurable")}</p>;
  const share = Math.min(100, (folder.used / folder.total) * 100);
  const mark = (b: number | null) =>
    b === null ? null : `${String(100 - (b / folder.total!) * 100)}%`;
  const warn = mark(folder.warnBytes);
  const limit = mark(folder.limitBytes);
  return (
    <div
      className="ba-health__bar"
      data-level={folder.level ?? undefined}
      role="img"
      aria-label={texts.t("workbench.health.storage.percent-used", { percent: Math.round(share) })}
    >
      <span style={{ width: `${String(share)}%` }} />
      {warn && <i className="ba-health__mark ba-health__mark--warn" style={{ left: warn }} />}
      {limit && <i className="ba-health__mark ba-health__mark--limit" style={{ left: limit }} />}
    </div>
  );
}

function ThresholdField({
  label,
  value,
  onChange,
  texts,
  name,
}: {
  readonly label: string;
  readonly value: Threshold;
  readonly onChange: (value: Threshold) => void;
  readonly texts: Texts;
  readonly name: string;
}) {
  return (
    <fieldset className="ba-health__threshold">
      <legend>{label}</legend>
      <input
        type="number"
        min={0}
        step={0.1}
        name={`${name}-value`}
        aria-label={label}
        value={value.value}
        onChange={(e) => {
          onChange({ ...value, value: Number(e.currentTarget.value) });
        }}
      />
      <select
        name={`${name}-unit`}
        aria-label={`${label}: ${texts.t("workbench.health.storage.unit")}`}
        value={value.unit}
        onChange={(e) => {
          onChange({ ...value, unit: e.currentTarget.value as Unit });
        }}
      >
        <option value="percent">{texts.t("workbench.health.storage.unit.percent")}</option>
        <option value="gb">{texts.t("workbench.health.storage.unit.gb")}</option>
      </select>
    </fieldset>
  );
}

function StoragePart({
  state,
  texts,
  fetcher,
  api,
  changed,
}: {
  readonly state: HealthAnswer;
  readonly texts: Texts;
  readonly fetcher: typeof fetch;
  readonly api: string;
  readonly changed: (storage: HealthAnswer["storage"]) => void;
}) {
  const { storage } = state;
  const t = texts.t;
  const lang = texts.language;
  const [draft, setDraft] = useState<StorageSettings>(storage.settings);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const first = new Map<string, FolderState>();
  for (const f of storage.folders) if (f.device && !first.has(f.device)) first.set(f.device, f);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const response = await send(fetcher, `${api}/health/storage`, {
      method: "PUT",
      body: JSON.stringify(draft),
    });
    const body = (await response.json()) as { error?: string } & HealthAnswer["storage"];
    if (!response.ok) {
      setMessage({ tone: "bad", text: t(body.error ?? "workbench.health.failed") });
      return;
    }
    changed(body);
    setMessage({ tone: "good", text: t("workbench.health.storage.saved") });
  };

  return (
    <section aria-labelledby="health-storage">
      <SectionTitle id="health-storage">
        {t("workbench.health.storage.title")}{" "}
        <Tag tone={LEVEL_TONE[storage.level]} dot>
          {t(`workbench.health.storage.${storage.level}`)}
        </Tag>
      </SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.storage.lead")}</p>
      <ul className="ba-health__folders">
        {storage.folders.map((folder) => {
          const same = folder.device ? first.get(folder.device) : undefined;
          return (
            <li key={folder.id}>
              <div className="ba-health__folder-head">
                <strong>{t(folder.label)}</strong> <code>{folder.path}</code>{" "}
                {folder.level && (
                  <Tag tone={LEVEL_TONE[folder.level]} small>
                    {t(`workbench.health.storage.${folder.level}`)}
                  </Tag>
                )}
              </div>
              {same && same.id !== folder.id ? (
                <p className="ba-health__quiet">
                  {t("workbench.health.storage.same-disk", { folder: t(same.label) })}
                </p>
              ) : (
                <>
                  <Bar folder={folder} texts={texts} />
                  {folder.free !== null && folder.total !== null && (
                    <p className="ba-health__quiet">
                      {t("workbench.health.storage.free", {
                        free: bytes(folder.free, lang),
                        total: bytes(folder.total, lang),
                      })}
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="ba-health__quiet">
        {t("workbench.health.storage.measured", {
          time: new Date(storage.measured).toLocaleTimeString(lang, { timeStyle: "short" }),
        })}
      </p>
      <form className="ba-health__thresholds" onSubmit={(e) => void save(e)}>
        <h3>{t("workbench.health.storage.thresholds")}</h3>
        <p className="ba-health__quiet">{t("workbench.health.storage.thresholds-lead")}</p>
        <ThresholdField
          name="warning"
          label={t("workbench.health.storage.warning-threshold")}
          value={draft.warning}
          texts={texts}
          onChange={(warning) => {
            setDraft({ ...draft, warning });
          }}
        />
        <ThresholdField
          name="limit"
          label={t("workbench.health.storage.limit-threshold")}
          value={draft.limit}
          texts={texts}
          onChange={(limit) => {
            setDraft({ ...draft, limit });
          }}
        />
        <Button small kind="primary" type="submit">
          {t("workbench.health.storage.save")}
        </Button>
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
      </form>
    </section>
  );
}

function WorkersPart({ state, texts }: { readonly state: HealthAnswer; readonly texts: Texts }) {
  const t = texts.t;
  const name = (key: string) => (texts.has(key) ? t(key) : key);
  return (
    <section aria-labelledby="health-workers">
      <SectionTitle id="health-workers">{t("workbench.health.workers.title")}</SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.workers.lead")}</p>
      {state.workers.length === 0 ? (
        <p>{t("workbench.health.workers.none")}</p>
      ) : (
        <div className="ba-health__scroll">
          <table className="ba-health__table">
            <thead>
              <tr>
                <th scope="col">{t("workbench.health.workers.name")}</th>
                <th scope="col">{t("workbench.health.workers.from")}</th>
                <th scope="col">{t("workbench.health.workers.running")}</th>
                <th scope="col">{t("workbench.health.workers.waiting")}</th>
                <th scope="col">{t("workbench.health.workers.limit")}</th>
                <th scope="col">{t("workbench.health.workers.done")}</th>
                <th scope="col">{t("workbench.health.workers.failed")}</th>
                <th scope="col">{t("workbench.health.workers.refused")}</th>
              </tr>
            </thead>
            <tbody>
              {state.workers.map((w) => (
                <tr key={w.id}>
                  <th scope="row">{name(w.name)}</th>
                  <td>{w.package ?? t("workbench.health.workers.app")}</td>
                  <td>{w.running}</td>
                  <td>{w.waiting}</td>
                  <td>{w.limit ?? t("workbench.health.workers.no-limit")}</td>
                  <td>{w.done}</td>
                  <td>{w.failed}</td>
                  <td>{w.refused}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function QueriesPart({
  queries,
  texts,
}: {
  readonly queries: HealthAnswer["queries"] & object;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const ms = (v: number) => `${v.toLocaleString(texts.language, { maximumFractionDigits: 1 })} ms`;
  return (
    <section aria-labelledby="health-queries">
      <SectionTitle id="health-queries">{t("workbench.health.queries.title")}</SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.queries.lead")}</p>
      {queries.length === 0 ? (
        <p>{t("workbench.health.queries.none")}</p>
      ) : (
        <div className="ba-health__scroll">
          <table className="ba-health__table">
            <thead>
              <tr>
                <th scope="col">{t("workbench.health.queries.query")}</th>
                <th scope="col">{t("workbench.health.queries.calls")}</th>
                <th scope="col">{t("workbench.health.queries.mean")}</th>
                <th scope="col">{t("workbench.health.queries.max")}</th>
              </tr>
            </thead>
            <tbody>
              {queries.map((q) => (
                <tr key={q.query}>
                  <td>
                    <code>{q.query}</code>
                  </td>
                  <td>{q.calls}</td>
                  <td>{ms(q.meanMs)}</td>
                  <td>{ms(q.maxMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
