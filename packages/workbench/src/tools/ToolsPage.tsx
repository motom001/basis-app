import { useEffect, useId, useMemo, useState } from "react";
import {
  Button,
  EntryList,
  Facts,
  ListEntry,
  ListHead,
  Markdown,
  Notice,
  SearchField,
  SectionTitle,
  Tag,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "../web/fetch.js";
import {
  callUrl,
  curlOf,
  levelOf,
  type ToolField,
  type ToolOperation,
  type ToolsView,
  valuesOf,
  viewName,
} from "./tools.js";

/**
 * Workbench → Tools (ADR 0005 of basis-app): every tool of every package and connection, to look through and call.
 * The list in the middle groups them by package and finds them by name, title or description; the page on the right
 * shows what a tool does, its address in the REST API, the input and the level, and calls it for real with the
 * person's own sign-in, a change only after its preview was confirmed.
 *
 * An admin may choose "View as" another person or an approved AI assistant such as Claude: the list then holds what
 * they see (a person with an API key, an AI assistant over MCP), with their levels. Read tools can be called through
 * their eyes; the log names the admin and the view. Changes run only as oneself.
 */
const TONE = { read: "good", confirm: "warn", write: "bad" } as const;
type Level = keyof typeof TONE;
const LEVELS: readonly Level[] = ["read", "confirm", "write"];

function LevelTag({ op, texts }: { readonly op: ToolOperation; readonly texts: Texts }) {
  const level = levelOf(op);
  return (
    <Tag tone={TONE[level]} small>
      {texts.t(`workbench.tools.level.${level}`)}
    </Tag>
  );
}

export function ToolList({
  view,
  texts,
  current,
  hrefOf,
  me,
}: {
  readonly view: ToolsView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
  /** The person signed in, left out of "View as". */
  readonly me?: string;
}) {
  const t = texts.t;
  const id = useId();
  const [query, setQuery] = useState("");
  // Chips as on Connections (#317): one package, and one level.
  const [onlySystem, setOnlySystem] = useState<string | null>(null);
  const [onlyLevel, setOnlyLevel] = useState<Level | null>(null);
  const words = query.trim().toLowerCase();
  const all = view.operations;
  const shown = useMemo(
    () =>
      (all ?? []).filter(
        (op) =>
          (!onlySystem || op.system === onlySystem) &&
          (!onlyLevel || levelOf(op) === onlyLevel) &&
          (!words ||
            [op.id, op.title, op.description, op.systemTitle, op.instance?.name ?? ""].some((x) =>
              x.toLowerCase().includes(words),
            )),
      ),
    [all, words, onlySystem, onlyLevel],
  );
  const allSystems = useMemo(() => {
    const out = new Map<string, { title: string; count: number }>();
    for (const op of all ?? [])
      out.set(op.system, { title: op.systemTitle, count: (out.get(op.system)?.count ?? 0) + 1 });
    return [...out.entries()];
  }, [all]);
  const levels = useMemo(
    () => LEVELS.filter((l) => (all ?? []).some((op) => levelOf(op) === l)),
    [all],
  );
  const systems = useMemo(() => {
    const out = new Map<string, ToolOperation[]>();
    for (const op of shown) out.set(op.system, [...(out.get(op.system) ?? []), op]);
    return [...out.values()];
  }, [shown]);
  const others = (view.viewers?.people ?? []).filter((p) => p.id !== me);
  const assistants = view.viewers?.assistants ?? [];
  return (
    <div className="ba-tools-list">
      <ListHead
        title={t("workbench.tools.title")}
        action={
          <a
            className="ba-button ba-button--small"
            href={`${view.api}/openapi.json${view.as ? `?as=${encodeURIComponent(view.as)}` : ""}`}
            target="_blank"
            rel="noreferrer"
          >
            {t("workbench.tools.openapi")}
          </a>
        }
      />

      {view.failed && <Notice tone="bad">{t("workbench.tools.failed")}</Notice>}
      {!all && !view.failed && <p className="ba-tools__quiet">{t("workbench.tools.loading")}</p>}
      {all && all.length === 0 && (
        <p className="ba-tools__quiet">
          {view.as ? t("workbench.tools.none-as") : t("workbench.tools.none")}
        </p>
      )}
      {all && all.length > 0 && (
        <div className="ba-tools-find">
          <SearchField
            label={t("workbench.tools.search")}
            clearText={t("workbench.search.clear")}
            value={query}
            onChange={setQuery}
          />
          {(allSystems.length > 1 || levels.length > 1) && (
            <div className="ba-pk-chips" role="group" aria-label={t("workbench.tools.filter")}>
              <button
                type="button"
                className="ba-pk-chip"
                aria-pressed={onlySystem === null && onlyLevel === null}
                onClick={() => {
                  setOnlySystem(null);
                  setOnlyLevel(null);
                }}
              >
                {t("workbench.tools.filter.all")}
              </button>
              {levels.length > 1 &&
                levels.map((l) => (
                  <button
                    key={l}
                    type="button"
                    className="ba-pk-chip"
                    aria-pressed={onlyLevel === l}
                    onClick={() => setOnlyLevel(onlyLevel === l ? null : l)}
                  >
                    {t(`workbench.tools.level.${l}`)}
                  </button>
                ))}
              {allSystems.length > 1 &&
                allSystems.map(([system, { title, count }]) => (
                  <button
                    key={system}
                    type="button"
                    className="ba-pk-chip"
                    aria-pressed={onlySystem === system}
                    onClick={() => setOnlySystem(onlySystem === system ? null : system)}
                  >
                    {title} <span className="ba-pk-tabs__count">{count}</span>
                  </button>
                ))}
            </div>
          )}
          <p className="ba-tools__quiet">
            {t("workbench.tools.count", { shown: shown.length, count: all.length })}
          </p>
        </div>
      )}
      {(others.length > 0 || assistants.length > 0) && (
        <label className="ba-tools-as" htmlFor={`${id}-as`}>
          <span>{t("workbench.tools.as")}</span>
          <select
            id={`${id}-as`}
            value={view.as ?? ""}
            onChange={(e) => view.setAs(e.currentTarget.value || null)}
          >
            <option value="">{t("workbench.tools.as.me")}</option>
            {assistants.length > 0 && (
              <optgroup label={t("workbench.tools.as.assistants")}>
                {assistants.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.person ? `${a.app} (${a.person})` : a.app}
                  </option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label={t("workbench.tools.as.people")}>
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {all && all.length > 0 && shown.length === 0 && (
        <p className="ba-tools__quiet">{t("workbench.tools.none-found")}</p>
      )}
      {systems.map((ops) => (
        <section key={ops[0]!.system} aria-label={ops[0]!.systemTitle}>
          <SectionTitle>{ops[0]!.systemTitle}</SectionTitle>
          <EntryList label={ops[0]!.systemTitle}>
            {ops.map((op) => (
              <ListEntry
                key={op.id}
                title={op.title}
                {...(op.instance ? { id: op.instance.name } : {})}
                tag={<LevelTag op={op} texts={texts} />}
                sub={op.path}
                current={op.id === current}
                href={hrefOf(op.id)}
              />
            ))}
          </EntryList>
        </section>
      ))}
    </div>
  );
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly url: string;
  readonly method: string;
}

function Field({
  field,
  value,
  onChange,
  id,
  texts,
}: {
  readonly field: ToolField;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly id: string;
  readonly texts: Texts;
}) {
  const t = texts.t;
  const { schema } = field;
  const type = schema.type;
  const help = field.description ? `${id}-help` : undefined;
  const common = { id, ...(help ? { "aria-describedby": help } : {}) };
  let input;
  if (Array.isArray(schema.enum))
    input = (
      <select {...common} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        <option value="">{field.required ? t("workbench.tools.choose") : "–"}</option>
        {schema.enum.map((v) => (
          <option key={String(v)} value={String(v)}>
            {String(v)}
          </option>
        ))}
      </select>
    );
  else if (type === "boolean")
    input = (
      <select {...common} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        <option value="">–</option>
        <option value="true">{t("workbench.tools.yes")}</option>
        <option value="false">{t("workbench.tools.no")}</option>
      </select>
    );
  else if (type === "string" || type === "integer" || type === "number")
    input = (
      <input
        {...common}
        type={type === "string" ? "text" : "number"}
        {...(type === "integer" ? { step: 1 } : {})}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    );
  else
    input = (
      <textarea
        {...common}
        rows={3}
        placeholder={type === "array" ? "[ ]" : "{ }"}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    );
  return (
    <div className="ba-tools-field">
      <label htmlFor={id}>
        <code>{field.name}</code>
        {field.required && (
          <span className="ba-tools__quiet"> · {t("workbench.tools.required")}</span>
        )}
        {type && <span className="ba-tools__quiet"> · {String(type)}</span>}
      </label>
      {input}
      {field.description && (
        <p id={help} className="ba-tools__quiet">
          {field.description}
        </p>
      )}
    </div>
  );
}

/**
 * The input of one tool, "Call", the preview to confirm and the answer. Give it a `key` per tool, so that what was
 * typed and answered belongs to one. `brief` leaves out what only programs need: the request and the terminal.
 */
function ToolCall({
  view,
  texts,
  op,
  fetcher,
  brief = false,
  onCalled,
}: {
  readonly view: ToolsView;
  readonly texts: Texts;
  readonly op: ToolOperation;
  readonly fetcher: typeof fetch;
  readonly brief?: boolean;
  readonly onCalled?: () => void;
}) {
  const t = texts.t;
  const id = useId();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const origin = typeof location === "undefined" ? "" : location.origin;
  const asName = view.as ? viewName(view.viewers, view.as) : null;
  let values: Record<string, unknown> | null = null;
  try {
    values = valuesOf(op.fields, typed);
  } catch {
    values = null;
  }
  const url = callUrl(view.api, op, values ?? {});

  const send = async (confirmation?: string) => {
    let body: Record<string, unknown>;
    try {
      body = valuesOf(op.fields, typed);
    } catch {
      setProblem(t("workbench.tools.call.json"));
      return;
    }
    setProblem(null);
    setBusy(true);
    const target = callUrl(view.api, op, body);
    const method = op.method.toUpperCase();
    try {
      const response = await fetcher(target, {
        method,
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          "accept-language": texts.language,
          ...(op.method === "post" ? { "content-type": "application/json" } : {}),
          ...(confirmation ? { confirmation } : {}),
          ...(view.as ? { "view-as": view.as } : {}),
        },
        ...(op.method === "post" ? { body: JSON.stringify(body) } : {}),
      });
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        // Not JSON: shown as it came.
      }
      setAnswer({ status: response.status, body: parsed, url: target, method });
      if (response.status !== 202) onCalled?.();
    } catch {
      setProblem(t("workbench.tools.call.failed"));
    } finally {
      setBusy(false);
    }
  };

  const preview =
    answer?.status === 202 && answer.body && typeof answer.body === "object"
      ? (answer.body as { preview?: string; confirmation?: string })
      : null;
  const result =
    answer?.status === 200 && answer.body && typeof answer.body === "object"
      ? (answer.body as { text?: string; data?: unknown; failed?: boolean })
      : null;

  return (
    <>
      <form
        className="ba-tools-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {op.fields.length === 0 && (
          <p className="ba-tools__quiet">{t("workbench.tools.call.no-input")}</p>
        )}
        {op.fields.map((f) => (
          <Field
            key={f.name}
            id={`${id}-f-${f.name}`}
            field={f}
            value={typed[f.name] ?? ""}
            onChange={(v) => setTyped((s) => ({ ...s, [f.name]: v }))}
            texts={texts}
          />
        ))}
        {!brief && (
          <pre className="ba-tools-code" aria-label={t("workbench.tools.call.request")}>
            {op.method.toUpperCase()} {url}
            {op.method === "post" && values ? `\n\n${JSON.stringify(values, null, 2)}` : ""}
          </pre>
        )}
        {asName && op.method !== "get" && (
          <Notice tone="info">{t("workbench.tools.call.as-write")}</Notice>
        )}
        <div className="ba-tools-buttons">
          <Button
            kind="primary"
            type="submit"
            busy={busy}
            disabled={asName !== null && op.method !== "get"}
          >
            {op.method === "get"
              ? t("workbench.tools.call.send-read")
              : t("workbench.tools.call.send-write")}
          </Button>
        </div>
      </form>
      {problem && <Notice tone="bad">{problem}</Notice>}
      {preview && (
        <div className="ba-tools-preview">
          <Notice tone="warn">
            {t(
              answer?.method === "GET"
                ? "workbench.tools.call.preview-read"
                : "workbench.tools.call.preview",
            )}
          </Notice>
          <pre className="ba-tools-code">{preview.preview}</pre>
          <Button kind="primary" busy={busy} onClick={() => void send(preview.confirmation)}>
            {t("workbench.tools.call.confirm")}
          </Button>
        </div>
      )}
      {answer && (
        <div className="ba-tools-answer" aria-live="polite">
          {(!brief || answer.status >= 300) && (
            <p>
              <Tag tone={answer.status < 300 ? "good" : "bad"} small>
                {String(answer.status)}
              </Tag>{" "}
              {!brief && (
                <span className="ba-tools__quiet">
                  {answer.method} {answer.url}
                </span>
              )}
            </p>
          )}
          {result?.failed && <Notice tone="bad">{t("workbench.tools.call.says-failed")}</Notice>}
          {result?.text && <pre className="ba-tools-code ba-tools-code--text">{result.text}</pre>}
          <details open={!result}>
            <summary>{t("workbench.tools.call.answer")}</summary>
            <pre className="ba-tools-code">{JSON.stringify(answer.body, null, 2)}</pre>
          </details>
        </div>
      )}
      {!brief && (
        <details className="ba-tools-curl">
          <summary>{t("workbench.tools.call.curl")}</summary>
          <pre className="ba-tools-code">{curlOf(origin, view.api, op, values ?? {})}</pre>
        </details>
      )}
    </>
  );
}

/**
 * The section "Test" on the page of a connection: one of its tools, what it does, and the call with its answer,
 * without leaving the page. Tools that only read come first.
 */
export function ConnectionTools({
  view,
  texts,
  system,
  instance,
  state,
  onCalled,
}: {
  readonly view: ToolsView;
  readonly texts: Texts;
  /** The package, and the connection where it allows several. */
  readonly system: string;
  readonly instance?: string;
  /** Changes when the connection does: its tools then load again. */
  readonly state?: string;
  readonly onCalled?: () => void;
}) {
  const t = texts.t;
  const id = useId();
  const [picked, setPicked] = useState("");
  const { reload } = view;
  useEffect(() => void reload(), [reload, state]);
  const all = (view.operations ?? []).filter(
    (op) => op.system === system && (!instance || op.instance?.id === instance),
  );
  const groups = [
    { name: t("workbench.tools.reads"), ops: all.filter((op) => op.method === "get") },
    { name: t("workbench.tools.changes"), ops: all.filter((op) => op.method !== "get") },
  ].filter((g) => g.ops.length > 0);
  const op = all.find((o) => o.id === picked);
  // An app may put the name of the package before each title: on the page of its connection it says nothing.
  const titleOf = (o: ToolOperation) => {
    const own = `${o.systemTitle}: `;
    return o.title.startsWith(own) ? o.title.slice(own.length) : o.title;
  };
  if (view.failed) return <Notice tone="bad">{t("workbench.tools.failed")}</Notice>;
  if (!view.operations) return <p className="ba-tools__quiet">{t("workbench.tools.loading")}</p>;
  if (all.length === 0)
    return <p className="ba-tools__quiet">{t("workbench.tools.none-connection")}</p>;
  return (
    <div className="ba-tools-try">
      <div className="ba-tools-field">
        <label htmlFor={`${id}-tool`}>{t("workbench.tools.pick")}</label>
        <select id={`${id}-tool`} value={op?.id ?? ""} onChange={(e) => setPicked(e.target.value)}>
          <option value="">{t("workbench.tools.choose")}</option>
          {groups.map((g) => (
            <optgroup key={g.name} label={g.name}>
              {g.ops.map((o) => (
                <option key={o.id} value={o.id}>
                  {titleOf(o)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {op && (
        <>
          <p>
            <LevelTag op={op} texts={texts} />
          </p>
          <Markdown source={op.description} />
          <ToolCall
            key={op.id}
            view={view}
            texts={texts}
            op={op}
            fetcher={view.fetcher ?? browserFetch}
            brief
            {...(onCalled ? { onCalled } : {})}
          />
        </>
      )}
    </div>
  );
}

export function ToolPage({
  view,
  texts,
  entry,
  keysHref,
  help,
  narrow = false,
  fetcher = browserFetch,
}: {
  readonly view: ToolsView;
  readonly texts: Texts;
  readonly entry?: string;
  /** Where a person makes an API key ("My account" → API keys). */
  readonly keysHref?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  readonly fetcher?: typeof fetch;
}) {
  const t = texts.t;
  const id = useId();
  const op = view.operations?.find((o) => o.id === entry);
  const origin = typeof location === "undefined" ? "" : location.origin;
  const asName = view.as ? viewName(view.viewers, view.as) : null;

  if (!entry || !op)
    return (
      <div className="ba-wb-page ba-tools">
        <PageHead
          title={t("workbench.tools.title")}
          {...(help ? { help } : {})}
          narrow={narrow}
          texts={texts}
        >
          <p>{t("workbench.tools.lead")}</p>
        </PageHead>
        {entry && view.operations && (
          <Notice tone="warn">{t("workbench.tools.gone", { name: entry })}</Notice>
        )}
        <section aria-labelledby={`${id}-api`}>
          <SectionTitle id={`${id}-api`}>{t("workbench.tools.api")}</SectionTitle>
          <p>{t("workbench.tools.api-lead")}</p>
          <Facts
            rows={[
              {
                label: t("workbench.tools.api.address"),
                value: <code>{`${origin}${view.api}`}</code>,
              },
              {
                label: t("workbench.tools.api.description"),
                value: (
                  <a href={`${view.api}/openapi.json`} target="_blank" rel="noreferrer">
                    <code>{`${view.api}/openapi.json`}</code>
                  </a>
                ),
              },
              {
                label: t("workbench.tools.api.sign-in"),
                value: keysHref ? (
                  <>
                    {t("workbench.tools.api.key")}{" "}
                    <a href={keysHref}>{t("workbench.tools.api.key-link")}</a>
                  </>
                ) : (
                  t("workbench.tools.api.key")
                ),
              },
            ]}
          />
          <p className="ba-tools__quiet">{t("workbench.tools.api-rights")}</p>
        </section>
      </div>
    );

  const level = levelOf(op);
  return (
    <div className="ba-wb-page ba-tools">
      <PageHead
        title={op.title}
        over={op.systemTitle}
        {...(help ? { help } : {})}
        narrow={narrow}
        texts={texts}
      >
        <p>
          <LevelTag op={op} texts={texts} />{" "}
          {op.instance && (
            <span className="ba-tools__quiet">
              {t("workbench.tools.connection", { name: op.instance.name })}
            </span>
          )}
        </p>
      </PageHead>
      {asName && <Notice tone="info">{t("workbench.tools.as-notice", { name: asName })}</Notice>}
      <section aria-labelledby={`${id}-what`}>
        <SectionTitle id={`${id}-what`}>{t("workbench.tools.what")}</SectionTitle>
        <Markdown source={op.description} />
        <Facts
          rows={[
            {
              label: t("workbench.tools.call.address"),
              value: (
                <code>
                  {op.method.toUpperCase()} {view.api}
                  {op.path}
                </code>
              ),
            },
            { label: t("workbench.tools.name"), value: <code>{op.id}</code> },
            {
              label: asName
                ? t("workbench.tools.level-of", { name: asName })
                : t("workbench.tools.level"),
              value: t(
                level === "confirm" && op.method === "get"
                  ? "workbench.tools.level.confirm-read.long"
                  : `workbench.tools.level.${level}.long`,
              ),
            },
          ]}
        />
      </section>

      <section aria-labelledby={`${id}-call`}>
        <SectionTitle id={`${id}-call`}>{t("workbench.tools.call")}</SectionTitle>
        <p>
          {op.method === "get" ? t("workbench.tools.call.read") : t("workbench.tools.call.write")}
        </p>
        <ToolCall
          key={`${op.id} ${view.as ?? ""}`}
          view={view}
          texts={texts}
          op={op}
          fetcher={fetcher}
        />
      </section>
    </div>
  );
}
