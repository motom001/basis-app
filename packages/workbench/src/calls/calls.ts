/**
 * Workbench → Calls (#322): every call of a tool, like the network panel of a browser. One row per call in the
 * middle (when, who, tool, connection, outcome, time), and on the right what it was: the input as the tool lets the
 * log keep it, the steps (the package's requests to its device, summed per host and status, and the run), and for a
 * change its preview and result. A read keeps no answer (#293). A step keeps a path, headers and bodies only when the
 * request log is set to keep the raw requests to the device (#411), and then masked, so no secret ends up here.
 *
 * The lines come from the log of who did what (`tool.call`); the app passes them in (`createCallsServer`).
 */

/** Who made a call: a person in the Workbench, an AI assistant, an API key, a system account, or something else. */
export type CallerKind = "person" | "assistant" | "key" | "service" | "other";

/** A step of a call, as `ToolStep` of `@basis-app/server` keeps it. */
export type CallStepLine =
  | {
      readonly kind: "net";
      readonly method: string;
      readonly host: string;
      readonly status: number | null;
      readonly count: number;
      readonly sent: number;
      readonly received: number;
      readonly refused?: true;
      /** The requests raw (#411), when the request log keeps them; masked, maybe cut. */
      readonly raw?: readonly CallRawRequest[];
    }
  | {
      readonly kind: "run";
      readonly ms: number;
      readonly memoryMB?: number;
      readonly ok: boolean;
      readonly error?: string;
    };

/** One request of a package to its device and the device's answer (#411), as `RawRequest` of `@basis-app/server`. */
export interface CallRawRequest {
  readonly at?: string;
  readonly ms?: number;
  readonly request: {
    readonly method: string;
    readonly url: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: CallRawBody;
  };
  readonly answer?: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: CallRawBody;
  };
  readonly error?: string;
}

/** A body: its text (masked, maybe cut), or only its size when it is not text. */
export interface CallRawBody {
  readonly bytes: number;
  readonly text?: string;
  readonly cut?: true;
  readonly binary?: true;
  readonly stream?: true;
}

export type CallResult = "ok" | "refused" | "previewed" | "confirmed" | "failed";

/** One call, as `GET <api>/calls` answers it. */
export interface CallEntry {
  readonly seq: number;
  readonly at: string;
  readonly who: { readonly kind: CallerKind; readonly name: string; readonly id: string | null };
  /** The rights name: `wallbox.@garage.status`. */
  readonly tool: string;
  readonly package: string;
  /** The connection (instance) of a package with several, without `@`. */
  readonly connection: string | null;
  readonly result: CallResult;
  /** How it came: `mcp` (an AI assistant), `rest` (the REST API or the Workbench), or unknown. */
  readonly api: string | null;
  /** The app of an AI assistant, as it named itself. */
  readonly app: string | null;
  /** An admin looking "as" another (Tools, "View as"). */
  readonly viewedAs: string | null;
  readonly ms: number | null;
  /** What of the input the tool lets the log keep. */
  readonly input: Readonly<Record<string, unknown>>;
  readonly steps: readonly CallStepLine[];
  readonly preview: string | null;
  /** The result of a change; a read keeps none. */
  readonly answer: string | null;
  readonly error: string | null;
  /** Why it failed, in the words of the package: short and masked. Every failure keeps it. */
  readonly why?: string | null;
  /** Why its details are gone: the app restarted and had them only in memory, or they were older than they are kept. */
  readonly gone?: "restart" | "age" | null;
  /** Why it was refused: `rights` or `token`. */
  readonly reason: string | null;
  /** The raw input and answer, when the request log keeps them (#338); masked, maybe cut. */
  readonly raw: CallRaw | null;
}

/** Raw parts of a call as the request log keeps them (#338). */
export interface CallRaw {
  readonly input?: unknown;
  readonly answer?: unknown;
  /** Parts that were longer than allowed and are cut. */
  readonly cut?: readonly ("input" | "answer")[];
}

/** What the request log keeps (#338), as `RequestLogSettings` of `@basis-app/server`. */
export interface CallsSettings {
  /** A line for every read that went through; changes, refusals and failures always get one. */
  readonly reads: boolean;
  readonly steps: boolean;
  readonly input: boolean;
  /** The requests of the package to its device raw (#411); needs `steps`. */
  readonly requests: boolean;
  readonly answer: boolean;
  readonly storage: "memory" | "disk";
  readonly keepHours: number;
  readonly maxMB: number;
  readonly entryKB: number;
  /** Details only for these callers (`who.id`); empty: all. */
  readonly callers: readonly string[];
  /** Details only for these packages; empty: all. */
  readonly packages: readonly string[];
  /** Until then everything is kept (epoch ms). */
  readonly debugUntil: number | null;
}

/** `GET <api>/calls/settings`. */
export interface CallsSettingsAnswer {
  readonly settings: CallsSettings;
  /** How many details are kept and how big they are. */
  readonly usage: { readonly count: number; readonly bytes: number };
}

export interface CallsAnswer {
  readonly calls: readonly CallEntry[];
  /** Older calls are there beyond these; for a search: older calls are not searched yet. */
  readonly more: boolean;
  /** For a search: how many calls it looked at, and the oldest of them, where the next one goes on. */
  readonly searched?: CallsSearched;
}

export interface CallsSearched {
  readonly count: number;
  readonly seq: number;
  readonly at: string;
}

/** An entry of the log as the app reads it (`AuditLog.read` of `@basis-app/server`, action `tool.call`). */
export interface CallLogLine {
  readonly seq: number;
  readonly at: number | string;
  readonly actor: string | null;
  readonly via: string | null;
  readonly viaId?: string | null;
  readonly target?: string | null;
  readonly result: string;
  readonly details?: Readonly<Record<string, unknown>> | null;
}

const KNOWN = new Set([
  "raw",
  "api",
  "app",
  "viewedAs",
  "ms",
  "steps",
  "preview",
  "result",
  "error",
  "why",
  "gone",
  // The protocol an assistant came through: nothing the caller entered.
  "mcp",
  "reason",
  "instance",
]);
const RESULTS: readonly CallResult[] = ["ok", "refused", "previewed", "confirmed", "failed"];

const text = (x: unknown): string | null => (typeof x === "string" && x ? x : null);

/** `wallbox.@garage.status` → package `wallbox`, connection `garage`. */
export function toolParts(tool: string): { package: string; connection: string | null } {
  const [pkg = tool, second] = tool.split(".");
  return { package: pkg, connection: second?.startsWith("@") ? second.slice(1) : null };
}

const isStep = (x: unknown): x is CallStepLine =>
  !!x &&
  typeof x === "object" &&
  ((x as { kind?: unknown }).kind === "net" || (x as { kind?: unknown }).kind === "run");

const isObj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const headersOf = (x: unknown): Record<string, string> =>
  isObj(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, String(v)])) : {};
const bodyOf = (x: unknown): CallRawBody | undefined =>
  isObj(x) && typeof x.bytes === "number"
    ? {
        bytes: x.bytes,
        ...(typeof x.text === "string" ? { text: x.text } : {}),
        ...(x.cut ? { cut: true as const } : {}),
        ...(x.binary ? { binary: true as const } : {}),
        ...(x.stream ? { stream: true as const } : {}),
      }
    : undefined;

/** The raw requests of a step as the request log keeps them (#411); anything not in that shape is left out. */
function rawRequestsOf(x: unknown): CallRawRequest[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((r): CallRawRequest[] => {
    if (!isObj(r) || !isObj(r.request)) return [];
    const q = r.request;
    const a = isObj(r.answer) && typeof r.answer.status === "number" ? r.answer : null;
    const qBody = bodyOf(q.body);
    const aBody = a ? bodyOf(a.body) : undefined;
    return [
      {
        ...(typeof r.at === "string" ? { at: r.at } : {}),
        ...(typeof r.ms === "number" ? { ms: r.ms } : {}),
        request: {
          method: String(q.method ?? "?"),
          url: String(q.url ?? ""),
          headers: headersOf(q.headers),
          ...(qBody ? { body: qBody } : {}),
        },
        ...(a
          ? {
              answer: {
                status: a.status as number,
                headers: headersOf(a.headers),
                ...(aBody ? { body: aBody } : {}),
              },
            }
          : {}),
        ...(typeof r.error === "string" ? { error: r.error } : {}),
      },
    ];
  });
}

/** A step as the page shows it: a net step's raw requests checked (#411). */
function stepOf(s: CallStepLine): CallStepLine {
  if (s.kind !== "net" || s.raw === undefined) return s;
  const { raw, ...line } = s;
  const list = rawRequestsOf(raw);
  return list.length ? { ...line, raw: list } : line;
}

function rawOf(x: unknown): CallRaw | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (r.input === undefined && r.answer === undefined) return null;
  return {
    ...(r.input !== undefined ? { input: r.input } : {}),
    ...(r.answer !== undefined ? { answer: r.answer } : {}),
    ...(Array.isArray(r.cut)
      ? { cut: r.cut.filter((c): c is "input" | "answer" => c === "input" || c === "answer") }
      : {}),
  };
}

/** A line of the log as a call; `who` names the caller. */
export function callOf(
  line: CallLogLine,
  who: { kind: CallerKind; name: string; id: string | null },
): CallEntry {
  const d = line.details ?? {};
  const tool = line.target ?? "?";
  const input = Object.fromEntries(Object.entries(d).filter(([k]) => !KNOWN.has(k)));
  return {
    seq: line.seq,
    at: new Date(line.at).toISOString(),
    who,
    tool,
    ...toolParts(tool),
    result: RESULTS.includes(line.result as CallResult) ? (line.result as CallResult) : "failed",
    api: text(d.api),
    app: text(d.app),
    viewedAs: text(d.viewedAs),
    ms: typeof d.ms === "number" ? d.ms : null,
    input,
    steps: Array.isArray(d.steps) ? d.steps.filter(isStep).map(stepOf) : [],
    preview: text(d.preview),
    answer: text(d.result),
    error: text(d.error),
    why: text(d.why),
    gone: d.gone === "restart" || d.gone === "age" ? d.gone : null,
    reason: text(d.reason),
    raw: rawOf(d.raw),
  };
}

/**
 * Why a failed call failed, in the words of the package: the reason its line keeps, the error of a run that broke
 * off, or the first line of a kept answer. Null when none is there; the bare name of an error says nothing.
 */
export function failedWhy(call: CallEntry): string | null {
  if (call.result !== "failed") return null;
  if (call.why) return call.why;
  for (const s of call.steps) if (s.kind === "run" && s.error) return s.error;
  const raw = call.raw?.answer;
  const said = call.answer ?? text(isObj(raw) ? raw.text : raw);
  return said?.trim().split("\n")[0] || null;
}

/** What kind of failure it was, as far as steps and reason tell; each has its own advice on the page. */
export type FailedKind =
  "unreachable" | "signin" | "missing" | "input" | "busy" | "device" | "blocked" | "unknown";

function kindOfStatus(status: number): FailedKind | null {
  if (status === 401 || status === 403) return "signin";
  if (status === 404 || status === 410) return "missing";
  if (status === 400 || status === 422) return "input";
  if (status === 429) return "busy";
  return status >= 500 && status < 600 ? "device" : null;
}

export function failedKind(call: CallEntry): FailedKind {
  // The last request that went wrong: what came before it did not stop the package.
  const net = call.steps.flatMap((s) =>
    s.kind === "net" && (s.refused || s.status === null || s.status >= 400) ? [s] : [],
  );
  const last = net.at(-1);
  if (last) {
    if (last.refused) return "blocked";
    if (last.status === null) return "unreachable";
    const kind = kindOfStatus(last.status);
    if (kind) return kind;
  }
  const why = failedWhy(call) ?? "";
  const status = /(?:\(|\b(?:HTTP|status|answered|error|code)(?: with)?:? )([45]\d\d)\b/iu.exec(
    why,
  );
  const named = status ? kindOfStatus(Number(status[1])) : null;
  if (named) return named;
  if (
    /time limit|timed? ?out|did not answer|no answer|not reach|unreachable|ECONN|EHOSTUNREACH|ENOTFOUND/iu.test(
      why,
    )
  )
    return "unreachable";
  if (/password|unauthori[sz]ed|sign[- ]?in|log[- ]?in|forbidden|credentials/iu.test(why))
    return "signin";
  if (/not found|does not exist|^no \S+(?: \S+)? (?:with|named|called)\b|^unknown /iu.test(why))
    return "missing";
  return "unknown";
}

/** The first call after this one that went through on the same connection, among the loaded ones. */
export function workedSince(call: CallEntry, calls: readonly CallEntry[]): CallEntry | null {
  let first: CallEntry | null = null;
  for (const c of calls)
    if (
      c.seq > call.seq &&
      (c.result === "ok" || c.result === "confirmed") &&
      c.package === call.package &&
      c.connection === call.connection &&
      (!first || c.seq < first.seq)
    )
      first = c;
  return first;
}

/** The kind of caller from how the call came (`via` of the log). */
export function callerKindOf(via: string | null): CallerKind {
  switch (via) {
    case "session":
      return "person";
    case "connection":
      return "assistant";
    case "api":
      return "key";
    case "service":
      return "service";
    default:
      return "other";
  }
}

/** Filters of the list; empty ones let everything through. */
export interface CallFilter {
  readonly who?: string | null;
  readonly package?: string | null;
  readonly result?: CallResult | null;
  readonly search?: string;
}

/** The key a caller is chosen by in the list: kind and name. */
export const whoKey = (c: CallEntry) => `${c.who.kind}:${c.who.name}`;

/** The key of exactly this caller, for links: kind and id. Two callers may share a name, never an id. */
export const callerKey = (kind: CallerKind, id: string) => `${kind}:${id}`;

/** Whether a call is of this caller, given by either key. */
export const isCaller = (c: CallEntry, who: string) =>
  whoKey(c) === who || (c.who.id !== null && callerKey(c.who.kind, c.who.id) === who);

/** Calls with the filter set to one caller: `callsHref` with `?who=`, which the app hands to `CallList`. */
export const callsOfHref = (callsHref: string, kind: CallerKind, id: string) =>
  `${callsHref}?${new URLSearchParams({ who: callerKey(kind, id) }).toString()}`;

/** Whether a call ended this way; "ok" takes in what was done after a confirmation. */
export const hasResult = (c: CallEntry, result: CallResult) =>
  c.result === result || (result === "ok" && c.result === "confirmed");

export const isCallResult = (x: unknown): x is CallResult => RESULTS.includes(x as CallResult);

/** Calls with the filter set to one outcome: `callsHref` with `?result=`, which the app hands to `CallList`. */
export const callsWithResultHref = (callsHref: string, result: CallResult) =>
  `${callsHref}?${new URLSearchParams({ result }).toString()}`;

/** Whether a word is in a value: in its texts, numbers and names of fields, however deep. */
function hasWord(value: unknown, word: string): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => hasWord(v, word));
  if (typeof value === "object")
    return Object.entries(value).some(
      ([k, v]) => k.toLowerCase().includes(word) || hasWord(v, word),
    );
  return String(value).toLowerCase().includes(word);
}

/**
 * Whether a call has the searched text (#488): in its tool, caller, app, error, input, steps, preview or answer, as
 * the page shows them. Masked values are masked here already, so a search cannot find them.
 */
export function matchesCall(c: CallEntry, search: string): boolean {
  const word = search.trim().toLowerCase();
  if (!word) return true;
  return [
    c.tool,
    c.who.name,
    c.app,
    c.error,
    c.why,
    c.preview,
    c.answer,
    c.raw?.input ?? c.input,
    c.raw?.answer,
    c.steps.map((s) =>
      s.kind === "net" ? [`${s.method} ${s.host}`, s.status, s.raw] : (s.error ?? null),
    ),
  ].some((x) => hasWord(x, word));
}

export function filterCalls(calls: readonly CallEntry[], f: CallFilter): CallEntry[] {
  return calls.filter(
    (c) =>
      (!f.who || isCaller(c, f.who)) &&
      (!f.package || c.package === f.package) &&
      (!f.result || hasResult(c, f.result)) &&
      matchesCall(c, f.search ?? ""),
  );
}

/** Bytes for people: 512 B, 3.4 kB, 1.2 MB. */
export function bytes(n: number, language: string): string {
  const f = (x: number) => x.toLocaleString(language, { maximumFractionDigits: 1 });
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${f(n / 1000)} kB`;
  return `${f(n / 1_000_000)} MB`;
}

/** What the list and the page share: the loaded calls, loading older ones, and live (#406). */
export interface CallsView {
  readonly calls: readonly CallEntry[] | null;
  readonly more: boolean;
  readonly failed: boolean;
  readonly loading: boolean;
  reload(): Promise<void>;
  older(): Promise<void>;
  /** New calls arrive on their own while the list is open; missing where the app has no live. */
  readonly live?: boolean;
  setLive?(on: boolean): void;
  /** The search over every kept call (#488); without it, the list searches the loaded ones. */
  readonly search?: string;
  setSearch?(text: string): void;
  /** The caller whose calls the server looks for among every kept call; empty: everyone. */
  readonly who?: string;
  setWho?(who: string): void;
  /** The outcome the server looks for among every kept call; null: any. */
  readonly result?: CallResult | null;
  setResult?(result: CallResult | null): void;
  /** What search, caller and outcome found; null while there is none or it still runs. `older()` then searches on. */
  readonly found?: CallsFound | null;
}

/** The hits of a search so far, how many calls it looked at, and whether older ones are left. */
export interface CallsFound {
  readonly calls: readonly CallEntry[];
  readonly searched: CallsSearched | null;
  readonly more: boolean;
}

/** The newest calls put on top of the loaded ones; older ones already loaded stay below. */
export function newestOnTop(
  fresh: readonly CallEntry[],
  loaded: readonly CallEntry[] | null,
): readonly CallEntry[] {
  if (!loaded?.length) return fresh;
  if (!fresh.length) return loaded;
  const oldest = Math.min(...fresh.map((c) => c.seq));
  return [...fresh, ...loaded.filter((c) => c.seq < oldest)];
}
