import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Button,
  FillLevel,
  Notice,
  SectionTitle,
  Table,
  Tag,
  Trend,
  Trends,
  type FillMark,
  type TrendTexts,
} from "@basis-app/ui";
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
 * network with the last hour) of the container and of the whole server, its processes, storage per folder
 * with thresholds, what runs in the background, and slow store queries when the store can measure them. On the phone load and storage come first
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
          <ServerPart state={state} texts={texts} />
          <ProcessesPart state={state} texts={texts} />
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

const percentText = (value: number, language: string) =>
  `${value.toLocaleString(language, { maximumFractionDigits: 1 })} %`;

/** One value of every sample as a curve, with the words of the Workbench. */
function Measure({
  name,
  state,
  pick,
  format,
  to,
  texts,
  children,
}: {
  readonly name: string;
  readonly state: HealthAnswer;
  readonly pick: (sample: Sample) => number | null;
  readonly format: (value: number) => string;
  readonly to?: number;
  readonly texts: Texts;
  readonly children?: ReactNode;
}) {
  const { history, now } = state.load;
  const words: TrendTexts = {
    now: texts.t("workbench.health.trend.now"),
    point: "{at}: {value}",
    missing: texts.t("workbench.health.not-available"),
    tooFew: texts.t("workbench.health.trend.few"),
    summary: texts.t("workbench.health.trend.summary"),
  };
  return (
    <Trend
      title={name}
      points={history.map((sample) => ({
        at: new Date(sample.time).toLocaleTimeString(texts.language, { timeStyle: "short" }),
        value: pick(sample),
      }))}
      now={pick(now)}
      format={format}
      to={to}
      texts={words}
    >
      {children}
    </Trend>
  );
}

function LoadPart({ state, texts }: { readonly state: HealthAnswer; readonly texts: Texts }) {
  const { load } = state;
  const t = texts.t;
  const lang = texts.language;
  const percent = (v: number) => percentText(v, lang);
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
      <Trends>
        <Measure
          name={t("workbench.health.cpu.title")}
          state={state}
          pick={(s) => s.cpu}
          format={percent}
          to={100}
          texts={texts}
        >
          <p>
            {t(
              load.coresLimited ? "workbench.health.cpu.cores" : "workbench.health.cpu.cores-free",
              { count: load.cores },
            )}
          </p>
        </Measure>
        <Measure
          name={t("workbench.health.memory.title")}
          state={state}
          pick={(s) => s.memory}
          format={percent}
          to={100}
          texts={texts}
        >
          {load.memory.used !== null && load.memory.limit !== null && (
            <p>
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
        </Measure>
        <Measure
          name={t("workbench.health.network.title")}
          state={state}
          pick={(s) => (s.rx === null || s.tx === null ? null : s.rx + s.tx)}
          format={rate}
          texts={texts}
        >
          {load.now.rx !== null && load.now.tx !== null && (
            <p>
              {t("workbench.health.network.value", {
                rx: rate(load.now.rx),
                tx: rate(load.now.tx),
              })}
            </p>
          )}
        </Measure>
      </Trends>
    </section>
  );
}

function ServerPart({ state, texts }: { readonly state: HealthAnswer; readonly texts: Texts }) {
  const { load } = state;
  const t = texts.t;
  const lang = texts.language;
  const percent = (v: number) => percentText(v, lang);
  return (
    <section aria-labelledby="health-server">
      <SectionTitle id="health-server">{t("workbench.health.server.title")}</SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.server.lead")}</p>
      <Trends>
        <Measure
          name={t("workbench.health.cpu.title")}
          state={state}
          pick={(s) => s.serverCpu}
          format={percent}
          to={100}
          texts={texts}
        >
          <p>
            {t("workbench.health.cpu.average", {
              one: load.loadAverage[0].toLocaleString(lang),
              five: load.loadAverage[1].toLocaleString(lang),
              fifteen: load.loadAverage[2].toLocaleString(lang),
              cores: load.hostCores,
            })}
          </p>
        </Measure>
        <Measure
          name={t("workbench.health.memory.title")}
          state={state}
          pick={(s) => s.serverMemory}
          format={percent}
          to={100}
          texts={texts}
        >
          {load.serverMemory && (
            <p>
              {t("workbench.health.server.memory", {
                used: bytes(load.serverMemory.used, lang),
                total: bytes(load.serverMemory.total, lang),
              })}
            </p>
          )}
        </Measure>
      </Trends>
    </section>
  );
}

function ProcessesPart({ state, texts }: { readonly state: HealthAnswer; readonly texts: Texts }) {
  const t = texts.t;
  const lang = texts.language;
  const list = state.processes;
  return (
    <section aria-labelledby="health-processes">
      <SectionTitle id="health-processes">{t("workbench.health.processes.title")}</SectionTitle>
      <p className="ba-health__quiet">{t("workbench.health.processes.lead")}</p>
      <Table
        label={t("workbench.health.processes.title")}
        columns={[
          { key: "name", title: t("workbench.health.processes.name") },
          { key: "pid", title: t("workbench.health.processes.pid"), end: true },
          { key: "memory", title: t("workbench.health.memory.title"), end: true },
          { key: "cpu", title: t("workbench.health.cpu.title"), end: true },
        ]}
        rows={(list?.processes ?? []).map((one) => ({
          key: String(one.pid),
          name: one.role
            ? t(`workbench.health.processes.${one.role}`, { name: one.name })
            : one.name,
          cells: {
            pid: one.pid,
            memory: one.memory === null ? "–" : bytes(one.memory, lang),
            cpu: one.cpu === null ? "–" : percentText(one.cpu, lang),
          },
        }))}
        empty={t("workbench.health.processes.none")}
        foot={
          list && list.more > 0 ? (
            <span className="ba-health__quiet">
              {t("workbench.health.processes.more", { count: list.more })}
            </span>
          ) : undefined
        }
      />
    </section>
  );
}

/** One folder: how full its disk is, with warning and limit. */
function FolderLevel({
  folder,
  same,
  texts,
}: {
  readonly folder: FolderState;
  /** An earlier folder on the same disk: its bar says it already. */
  readonly same: FolderState | undefined;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const lang = texts.language;
  const { total, free, used } = folder;
  const name = texts.has(folder.label) ? t(folder.label) : folder.label;
  const known = total !== null && free !== null && used !== null && total > 0;
  const shown = known && !same;
  const mark = (below: number | null, tone: "warn" | "bad", key: string): FillMark[] =>
    below === null || !known
      ? []
      : [{ at: 1 - below / total, tone, label: t(key, { free: bytes(below, lang) }) }];
  return (
    <FillLevel
      name={name}
      detail={folder.mounted ? t("workbench.health.storage.mounted") : <code>{folder.path}</code>}
      share={shown ? used / total : null}
      shareText={
        known
          ? t("workbench.health.storage.percent-used", {
              percent: Math.round((used / total) * 100),
            })
          : ""
      }
      tone={folder.level ? LEVEL_TONE[folder.level] : undefined}
      state={
        folder.level && (
          <Tag tone={LEVEL_TONE[folder.level]} small>
            {t(`workbench.health.storage.${folder.level}`)}
          </Tag>
        )
      }
      marks={[
        ...mark(folder.warnBytes, "warn", "workbench.health.storage.warns"),
        ...mark(folder.limitBytes, "bad", "workbench.health.storage.stops"),
      ]}
    >
      {!known ? (
        t("workbench.health.storage.not-measurable")
      ) : same ? (
        t("workbench.health.storage.same-disk", {
          folder: texts.has(same.label) ? t(same.label) : same.label,
        })
      ) : (
        <>
          {t("workbench.health.storage.used", { used: bytes(used, lang) })} ·{" "}
          <strong>{t("workbench.health.storage.of", { free: bytes(free, lang) })}</strong>{" "}
          {t("workbench.health.storage.total", { total: bytes(total, lang) })}
        </>
      )}
    </FillLevel>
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
      <div className="ba-health__folders">
        {storage.folders.map((folder) => {
          const same = folder.device ? first.get(folder.device) : undefined;
          return (
            <FolderLevel
              key={folder.id}
              folder={folder}
              same={same?.id === folder.id ? undefined : same}
              texts={texts}
            />
          );
        })}
      </div>
      <p className="ba-health__quiet">
        {t("workbench.health.storage.measured", {
          time: new Date(storage.measured).toLocaleTimeString(texts.language, {
            timeStyle: "short",
          }),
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
      <Table
        label={t("workbench.health.workers.title")}
        columns={[
          { key: "name", title: t("workbench.health.workers.name") },
          { key: "from", title: t("workbench.health.workers.from") },
          ...(["running", "waiting", "limit", "done", "failed", "refused"] as const).map((key) => ({
            key,
            title: t(`workbench.health.workers.${key}`),
            end: true,
          })),
        ]}
        rows={state.workers.map((w) => ({
          key: w.id,
          name: name(w.name),
          cells: {
            from: w.package ?? t("workbench.health.workers.app"),
            running: w.running,
            waiting: w.waiting,
            limit: w.limit ?? t("workbench.health.workers.no-limit"),
            done: w.done,
            failed: w.failed,
            refused: w.refused,
          },
        }))}
        empty={t("workbench.health.workers.none")}
      />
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
      <Table
        label={t("workbench.health.queries.title")}
        columns={[
          { key: "query", title: t("workbench.health.queries.query") },
          { key: "calls", title: t("workbench.health.queries.calls"), end: true },
          { key: "mean", title: t("workbench.health.queries.mean"), end: true },
          { key: "max", title: t("workbench.health.queries.max"), end: true },
        ]}
        rows={queries.map((q) => ({
          key: q.query,
          name: q.query,
          cells: {
            query: <code>{q.query}</code>,
            calls: q.calls,
            mean: ms(q.meanMs),
            max: ms(q.maxMs),
          },
        }))}
        empty={t("workbench.health.queries.none")}
      />
    </section>
  );
}
