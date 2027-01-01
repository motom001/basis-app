import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Facts,
  LiveSwitch,
  LogFilter,
  LogLine,
  LogLines,
  LogSelect,
  ListHead,
  Notice,
  SearchField,
  SectionTitle,
  Tag,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import { BlockCall } from "./BlockCall.js";
import type { Texts } from "../texts/texts.js";
import {
  bytes,
  callerKey,
  failedKind,
  failedWhy,
  workedSince,
  isCallResult,
  filterCalls,
  type CallEntry,
  type CallerKind,
  type CallRawBody,
  type CallRawRequest,
  type CallResult,
  type CallsView,
  type CallStepLine,
  whoKey,
} from "./calls.js";

/**
 * Workbench → Calls (#322), like the network panel of a browser: the calls of tools in the middle, newest first, with
 * chips for the outcome and choices for caller and package; the page on the right shows one call with who made it,
 * how, its input, its steps (the package's requests to its device and the run) and, for a change, preview and result.
 */
const TONE = {
  ok: "good",
  confirmed: "good",
  previewed: "info",
  refused: "warn",
  failed: "bad",
} as const;
/** Refused and failed calls get a bar on the left, like warnings and errors in the log (#406). */
const EDGE = { refused: "warn", failed: "bad" } as const;
const KINDS: ReadonlySet<string> = new Set(["person", "assistant", "key", "service", "other"]);
const RESULTS: readonly CallResult[] = ["ok", "previewed", "refused", "failed"];

/** A raw part as text: a string as it is, anything else as indented JSON. */
const rawText = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x, null, 2));

const time = (at: string, language: string) =>
  new Date(at).toLocaleString(language, { dateStyle: "short", timeStyle: "medium" });

const edgeOf = (result: CallResult) =>
  result === "refused" || result === "failed" ? EDGE[result] : undefined;

function ResultTag({ call, texts }: { readonly call: CallEntry; readonly texts: Texts }) {
  return (
    <Tag tone={TONE[call.result]} small>
      {texts.t(`workbench.calls.result.${call.result}`)}
    </Tag>
  );
}

export function CallList({
  view,
  texts,
  current,
  hrefOf,
  who: asked,
  result: askedResult,
}: {
  readonly view: CallsView;
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (entry?: string) => string;
  /** `?who=` of the page's address (`callsOfHref`): sets the filter to this caller. Without it, the choice stays. */
  readonly who?: string;
  /** `?result=` of the page's address (`callsWithResultHref`): sets the filter to this outcome, the same way. */
  readonly result?: string;
}) {
  const t = texts.t;
  const [ownSearch, setOwnSearch] = useState("");
  const search = view.setSearch ? (view.search ?? "") : ownSearch;
  const setSearch = view.setSearch ?? setOwnSearch;
  const found = view.found ?? null;
  const [ownResult, setOwnResult] = useState<CallResult | null>(null);
  const result = view.setResult ? (view.result ?? null) : ownResult;
  const setResult = view.setResult ?? setOwnResult;
  useEffect(() => {
    if (isCallResult(askedResult)) setResult(askedResult);
  }, [askedResult, setResult]);
  const [ownWho, setOwnWho] = useState("");
  const who = view.setWho ? (view.who ?? "") : ownWho;
  const setWho = view.setWho ?? setOwnWho;
  useEffect(() => {
    if (asked) setWho(asked);
  }, [asked, setWho]);
  const [pkg, setPkg] = useState("");
  const all = view.calls;
  const callers = useMemo(() => {
    const out = new Map<string, string>();
    const label = (w: CallEntry["who"]) => `${w.name} (${t(`workbench.calls.kind.${w.kind}`)})`;
    // A caller chosen by id (a link) stands in the list once, instead of the choice by name.
    let one: string | null = null;
    for (const c of [...(all ?? []), ...(found?.calls ?? [])]) {
      out.set(whoKey(c), label(c.who));
      if (c.who.id !== null && callerKey(c.who.kind, c.who.id) === who) one = whoKey(c);
    }
    if (one !== null && one !== who) {
      out.set(who, out.get(one)!);
      out.delete(one);
    } else if (who && !out.has(who)) {
      // No call of it is loaded (yet), so its name is not known.
      const kind = who.split(":")[0]!;
      out.set(who, KINDS.has(kind) ? t(`workbench.calls.kind.${kind as CallerKind}`) : who);
    }
    return [...out.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all, found, who, t]);
  const packages = useMemo(
    () => [...new Set([...(all ?? []), ...(found?.calls ?? [])].map((c) => c.package))].sort(),
    [all, found],
  );
  const shown = useMemo(
    () =>
      // The hits of the server; until they are there, those among the loaded calls.
      filterCalls(found?.calls ?? all ?? [], {
        ...(found ? {} : { search }),
        result,
        who: who || null,
        package: pkg || null,
      }),
    [all, found, search, result, who, pkg],
  );
  const searching =
    (!!view.setSearch && search.trim() !== "") ||
    (!!view.setWho && who !== "") ||
    (!!view.setResult && result !== null);
  return (
    <div className="ba-calls-list">
      <ListHead
        title={t("workbench.calls.title")}
        action={
          <span className="ba-calls-head">
            <Button small busy={view.loading} onClick={() => void view.reload()}>
              {t("workbench.calls.reload")}
            </Button>
          </span>
        }
      />
      {view.failed && <Notice tone="bad">{t("workbench.calls.failed")}</Notice>}
      {!all && !view.failed && <p className="ba-calls__quiet">{t("workbench.calls.loading")}</p>}
      {all && all.length === 0 && <p className="ba-calls__quiet">{t("workbench.calls.none")}</p>}
      {all && all.length > 0 && (
        <div className="ba-calls-find">
          <div className="ba-pk-chips" role="group" aria-label={t("workbench.calls.filter")}>
            <button
              type="button"
              className="ba-pk-chip"
              aria-pressed={result === null}
              onClick={() => setResult(null)}
            >
              {t("workbench.calls.filter.all")}
            </button>
            {RESULTS.map((r) => (
              <button
                key={r}
                type="button"
                className="ba-pk-chip"
                aria-pressed={result === r}
                onClick={() => setResult(result === r ? null : r)}
              >
                {t(`workbench.calls.result.${r}`)}
              </button>
            ))}
          </div>
          <LogFilter>
            <LogSelect label={t("workbench.calls.who")} value={who} onChange={setWho}>
              <option value="">{t("workbench.calls.everyone")}</option>
              {callers.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </LogSelect>
            <LogSelect label={t("workbench.calls.package")} value={pkg} onChange={setPkg}>
              <option value="">{t("workbench.calls.every-package")}</option>
              {packages.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </LogSelect>
            <SearchField
              label={t("workbench.calls.search")}
              clearText={t("workbench.search.clear")}
              value={search}
              onChange={setSearch}
            />
            {view.setLive && (
              <LiveSwitch
                label={t("workbench.calls.live")}
                on={view.live ?? false}
                onChange={view.setLive}
              />
            )}
          </LogFilter>
          <p className="ba-calls__quiet">
            {t("workbench.calls.count", {
              shown: shown.length,
              count: found?.searched?.count ?? all.length,
            })}
          </p>
        </div>
      )}
      {shown.length > 0 && (
        <LogLines label={t("workbench.calls.title")}>
          {shown.map((c) => (
            <LogLine
              key={c.seq}
              at={c.at}
              language={texts.language}
              tag={<ResultTag call={c} texts={texts} />}
              tone={edgeOf(c.result)}
              {...(c.ms !== null ? { source: `${c.ms} ms` } : {})}
              title={c.tool}
              sub={c.who.name}
              current={String(c.seq) === current}
              href={hrefOf(String(c.seq))}
            />
          ))}
        </LogLines>
      )}
      {all && all.length > 0 && shown.length === 0 && (
        <p className="ba-calls__quiet">
          {t(
            searching && !found && !view.failed
              ? "workbench.calls.searching"
              : "workbench.calls.none-found",
          )}
        </p>
      )}
      {searching && found?.more && found.searched && (
        <>
          <p className="ba-calls__quiet">
            {t("workbench.calls.searched-to", { time: time(found.searched.at, texts.language) })}
          </p>
          <Button small busy={view.loading} onClick={() => void view.older()}>
            {t("workbench.calls.search-older")}
          </Button>
        </>
      )}
      {!searching && view.more && (
        <Button small busy={view.loading} onClick={() => void view.older()}>
          {t("workbench.calls.older")}
        </Button>
      )}
    </div>
  );
}

function Step({ step, texts }: { readonly step: CallStepLine; readonly texts: Texts }) {
  const t = texts.t;
  const [open, setOpen] = useState(false);
  if (step.kind === "run")
    return (
      <tr>
        <td>{t("workbench.calls.step.run")}</td>
        <td colSpan={2}>
          {step.ok
            ? t("workbench.calls.step.run-ok")
            : (step.error ?? t("workbench.calls.result.failed"))}
        </td>
        <td>{t("workbench.calls.step.time", { ms: step.ms.toLocaleString(texts.language) })}</td>
        <td>
          {step.memoryMB !== undefined
            ? t("workbench.calls.step.memory", {
                size: bytes(Math.round(step.memoryMB * 1048576), texts.language),
              })
            : ""}
        </td>
      </tr>
    );
  const raw = step.raw ?? [];
  return (
    <>
      <NetRow
        step={step}
        texts={texts}
        open={open}
        onOpen={raw.length ? () => setOpen(!open) : null}
      />
      {open && raw.length > 0 && (
        <tr className="ba-calls-raw-row">
          <td colSpan={5}>
            {raw.map((r, i) => (
              <RawRequestView
                key={i}
                raw={r}
                texts={texts}
                {...(raw.length > 1 || step.count > raw.length
                  ? { of: { n: i + 1, count: step.count } }
                  : {})}
              />
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

function NetRow({
  step,
  texts,
  open,
  onOpen,
}: {
  readonly step: Extract<CallStepLine, { kind: "net" }>;
  readonly texts: Texts;
  readonly open: boolean;
  readonly onOpen: (() => void) | null;
}) {
  const t = texts.t;
  const what = <code>{`${step.method} ${step.host}`}</code>;
  return (
    <tr>
      <td>
        {onOpen ? (
          <button
            type="button"
            className="ba-calls-raw-toggle"
            aria-expanded={open}
            title={t(open ? "workbench.calls.step.raw-close" : "workbench.calls.step.raw-open")}
            onClick={onOpen}
          >
            <span aria-hidden="true">{open ? "▾" : "▸"}</span> {what}
          </button>
        ) : (
          what
        )}
      </td>
      <td>
        {step.refused ? (
          <Tag tone="bad" small>
            {t("workbench.calls.step.refused")}
          </Tag>
        ) : (
          <Tag tone={step.status !== null && step.status < 400 ? "good" : "bad"} small>
            {step.status === null ? t("workbench.calls.step.no-answer") : String(step.status)}
          </Tag>
        )}
      </td>
      <td>{step.count > 1 ? `${step.count}×` : ""}</td>
      <td>
        {step.sent === 0 && step.method === "GET"
          ? t("workbench.calls.step.no-body")
          : bytes(step.sent, texts.language)}{" "}
        ↑
      </td>
      <td>{bytes(step.received, texts.language)} ↓</td>
    </tr>
  );
}

/** A body: its text, or what it was when it is not kept as text (#411). */
function RawBody({
  body,
  texts,
}: {
  readonly body: CallRawBody | undefined;
  readonly texts: Texts;
}) {
  const t = texts.t;
  if (!body || (body.bytes === 0 && !body.text && !body.stream))
    return <p className="ba-calls__quiet">{t("workbench.calls.raw-request.no-body")}</p>;
  if (body.stream)
    return (
      <p className="ba-calls__quiet">
        {t("workbench.calls.raw-request.stream", { size: bytes(body.bytes, texts.language) })}
      </p>
    );
  if (body.text === undefined)
    return (
      <p className="ba-calls__quiet">
        {t("workbench.calls.raw-request.binary", { size: bytes(body.bytes, texts.language) })}
      </p>
    );
  return (
    <>
      <pre className="ba-calls-text ba-calls-raw__body">{body.text}</pre>
      {body.cut && (
        <p className="ba-calls__quiet">
          {t("workbench.calls.raw-request.cut", { size: bytes(body.bytes, texts.language) })}
        </p>
      )}
    </>
  );
}

const headerLines = (h: Readonly<Record<string, string>>) =>
  Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

/** One request of a package and the device's answer, side by side (#411). */
function RawRequestView({
  raw,
  texts,
  of,
}: {
  readonly raw: CallRawRequest;
  readonly texts: Texts;
  readonly of?: { readonly n: number; readonly count: number };
}) {
  const t = texts.t;
  const a = raw.answer;
  return (
    <div className="ba-calls-raw">
      {of && <p className="ba-calls-raw__of">{t("workbench.calls.raw-request.of", of)}</p>}
      <div className="ba-calls-raw__half">
        <h5>{t("workbench.calls.raw-request.request")}</h5>
        <pre className="ba-calls-text">
          <b>{raw.request.method}</b> {raw.request.url}
        </pre>
        {Object.keys(raw.request.headers).length > 0 && (
          <pre className="ba-calls-text">{headerLines(raw.request.headers)}</pre>
        )}
        <RawBody body={raw.request.body} texts={texts} />
      </div>
      <div className="ba-calls-raw__half">
        <h5>{t("workbench.calls.raw-request.answer")}</h5>
        {a ? (
          <>
            <pre className="ba-calls-text">
              <b>{a.status}</b>
              {raw.ms !== undefined
                ? ` · ${t("workbench.calls.raw-request.ms", { ms: raw.ms.toLocaleString(texts.language) })}`
                : ""}
              {a.body ? ` · ${bytes(a.body.bytes, texts.language)}` : ""}
            </pre>
            {Object.keys(a.headers).length > 0 && (
              <pre className="ba-calls-text">{headerLines(a.headers)}</pre>
            )}
            <RawBody body={a.body} texts={texts} />
          </>
        ) : (
          <Notice tone="bad">{raw.error ?? t("workbench.calls.step.no-answer")}</Notice>
        )}
        {a && raw.error && <Notice tone="bad">{raw.error}</Notice>}
      </div>
    </div>
  );
}

export function CallPage({
  view,
  texts,
  entry,
  narrow,
  rightsHref,
  logHref,
  connectionHref,
  fetcher,
  freshHref,
  hrefOf,
  rightsApi,
}: {
  readonly view: CallsView;
  readonly texts: Texts;
  readonly entry?: string;
  readonly narrow?: boolean;
  /** Where the rights are; linked from a refused call and after a block. */
  readonly rightsHref?: string;
  /** Where the settings of the call log are; linked where an answer was not kept. */
  readonly logHref?: string;
  /** Where a connection is tested and set up; linked from a failed call. Null or undefined: no link. */
  readonly connectionHref?: (pkg: string, connection: string | null) => string | null | undefined;
  readonly fetcher?: typeof fetch;
  readonly freshHref?: string;
  readonly hrefOf?: (entry?: string) => string;
  /**
   * Block from a call (#323): where the rights are changed (`PUT {rightsApi}`).
   * Without it, no block buttons.
   */
  readonly rightsApi?: string;
}) {
  const t = texts.t;
  const isEntry = (c: CallEntry) => String(c.seq) === entry;
  const call = entry ? (view.calls?.find(isEntry) ?? view.found?.calls.find(isEntry)) : undefined;
  if (!call)
    return (
      <div className="ba-calls-page">
        <PageHead title={t("workbench.calls.title")} texts={texts} narrow={narrow ?? false}>
          {t("workbench.calls.lead")}
        </PageHead>
        {entry && view.calls && <Notice tone="warn">{t("workbench.calls.gone")}</Notice>}
      </div>
    );
  const how =
    call.api === "mcp"
      ? t("workbench.calls.how.mcp", { app: call.app ?? "?" })
      : call.api === "rest"
        ? t("workbench.calls.how.rest")
        : null;
  const input = Object.entries(call.input);
  const why = failedWhy(call);
  const kind = failedKind(call);
  // A connection that works again says nothing about a question the device could not answer.
  const since = kind === "missing" || kind === "input" ? null : workedSince(call, view.calls ?? []);
  const connection = connectionHref?.(call.package, call.connection);
  return (
    <div className="ba-calls-page">
      <PageHead
        title={call.tool}
        over={t("workbench.calls.over")}
        texts={texts}
        narrow={narrow ?? false}
      >
        <ResultTag call={call} texts={texts} />
      </PageHead>
      <Facts
        rows={[
          { label: t("workbench.calls.when"), value: time(call.at, texts.language) },
          {
            label: t("workbench.calls.who"),
            value: `${call.who.name} (${t(`workbench.calls.kind.${call.who.kind}`)})`,
          },
          { label: t("workbench.calls.how"), value: how },
          {
            label: t("workbench.calls.viewed-as"),
            value: call.viewedAs,
          },
          { label: t("workbench.calls.package"), value: call.package },
          {
            label: t("workbench.calls.connection"),
            value: call.connection ? `@${call.connection}` : null,
          },
          { label: t("workbench.calls.ms"), value: call.ms !== null ? `${call.ms} ms` : null },
        ]}
      />
      {call.result === "refused" && (
        <Notice tone="warn">
          {t(
            call.reason === "token"
              ? "workbench.calls.refused.token"
              : "workbench.calls.refused.rights",
          )}
          {rightsHref && call.reason !== "token" && (
            <>
              {" "}
              <a href={rightsHref}>{t("workbench.calls.rights")}</a>
            </>
          )}
        </Notice>
      )}
      {call.result === "failed" && (
        <Notice tone="bad">
          {why
            ? t("workbench.calls.error", { error: why })
            : t(`workbench.calls.why.${call.gone ?? "none"}`)}
        </Notice>
      )}
      {call.result === "failed" && (
        <section aria-labelledby="ba-calls-todo">
          <SectionTitle id="ba-calls-todo">{t("workbench.calls.todo")}</SectionTitle>
          <p>
            {since
              ? t("workbench.calls.todo.since", { time: time(since.at, texts.language) })
              : t(`workbench.calls.todo.${kind}`)}
            {connection && !since && (
              <>
                {" "}
                <a href={connection}>{t("workbench.calls.todo.connection")}</a>
              </>
            )}
          </p>
        </section>
      )}

      <section aria-labelledby="ba-calls-input">
        <SectionTitle id="ba-calls-input">{t("workbench.calls.input")}</SectionTitle>
        {call.raw?.input !== undefined && (
          <>
            <h4>{t("workbench.calls.raw")}</h4>
            <pre className="ba-calls-text">{rawText(call.raw.input)}</pre>
            {call.raw.cut?.includes("input") && (
              <p className="ba-calls__quiet">{t("workbench.calls.raw.cut")}</p>
            )}
          </>
        )}
        {call.raw?.input !== undefined ? null : input.length ? (
          <Facts
            rows={input.map(([k, v]) => ({
              label: k,
              value: typeof v === "string" ? v : JSON.stringify(v),
            }))}
          />
        ) : (
          <p className="ba-calls__quiet">{t("workbench.calls.input.none")}</p>
        )}
      </section>

      <section aria-labelledby="ba-calls-steps">
        <SectionTitle id="ba-calls-steps">{t("workbench.calls.steps")}</SectionTitle>
        {call.steps.length ? (
          <div className="ba-calls-table">
            <table>
              <thead>
                <tr>
                  <th>{t("workbench.calls.steps.what")}</th>
                  <th>{t("workbench.calls.steps.status")}</th>
                  <th>{t("workbench.calls.steps.count")}</th>
                  <th colSpan={2}>{t("workbench.calls.steps.size")}</th>
                </tr>
              </thead>
              <tbody>
                {call.steps.map((s, i) => (
                  <Step key={i} step={s} texts={texts} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ba-calls__quiet">
            {t(call.gone ? `workbench.calls.gone.${call.gone}` : "workbench.calls.steps.none")}
          </p>
        )}
        {call.steps.some((s) => s.kind === "run") && (
          <p className="ba-calls__quiet">{t("workbench.calls.steps.run")}</p>
        )}
        {call.steps.some((s) => s.kind === "net") && (
          <p className="ba-calls__quiet">{t("workbench.calls.steps.body")}</p>
        )}
        <p className="ba-calls__quiet">
          {t(
            call.steps.some((s) => s.kind === "net" && s.raw?.length)
              ? "workbench.calls.steps.raw-kept"
              : "workbench.calls.steps.private",
          )}
        </p>
      </section>

      <section aria-labelledby="ba-calls-answer">
        <SectionTitle id="ba-calls-answer">{t("workbench.calls.answer")}</SectionTitle>
        {call.preview && (
          <>
            <h4>{t("workbench.calls.preview")}</h4>
            <pre className="ba-calls-text">{call.preview}</pre>
          </>
        )}
        {call.answer ? (
          <>
            {call.preview && <h4>{t("workbench.calls.result")}</h4>}
            <pre className="ba-calls-text">{call.answer}</pre>
          </>
        ) : call.raw?.answer !== undefined ? null : (
          <p className="ba-calls__quiet">
            {t(call.gone ? `workbench.calls.gone.${call.gone}` : "workbench.calls.answer.none")}
            {logHref && (
              <>
                {" "}
                <a href={logHref}>{t("workbench.calls.settings.title")}</a>
              </>
            )}
          </p>
        )}
        {call.raw?.answer !== undefined && (
          <>
            <h4>{t("workbench.calls.raw")}</h4>
            <pre className="ba-calls-text">{rawText(call.raw.answer)}</pre>
            {call.raw.cut?.includes("answer") && (
              <p className="ba-calls__quiet">{t("workbench.calls.raw.cut")}</p>
            )}
          </>
        )}
      </section>

      {rightsApi !== undefined && (
        <BlockCall
          key={call.seq}
          call={call}
          texts={texts}
          rightsApi={rightsApi}
          {...(fetcher !== undefined && { fetcher })}
          {...(rightsHref !== undefined && { rightsHref })}
          {...(freshHref !== undefined && { freshHref })}
          {...(hrefOf && { here: hrefOf(String(call.seq)) })}
        />
      )}
    </div>
  );
}
