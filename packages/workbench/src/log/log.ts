/**
 * The log of what the app did (#68), browser-safe part: levels, entries, filters and the readable
 * line for container logs. From Ablago (motom001/dms), paths server/src/protokoll/protokoll.ts and
 * shared/src/protokollmodule.ts.
 *
 * Separate from the audit log of who did what (#27): this one is for finding faults. It lives in a
 * ring buffer (at most 10,000 entries) and, when an admin chooses so, in files on the disk; how long
 * and where else it goes is set in the area "Logging" (`settings.ts`).
 */
import type { LogMessage } from "../ports.js";
import type { Texts } from "../texts/texts.js";

export const LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"] as const;
export type Level = (typeof LEVELS)[number];
export const RANK: Readonly<Record<Level, number>> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
};
export const isLevel = (value: unknown): value is Level =>
  typeof value === "string" && (LEVELS as readonly string[]).includes(value);

/** How long entries are kept as long as nobody chose otherwise. */
export const KEEP_MS = 24 * 60 * 60 * 1000;
/** At most this many entries in memory. */
export const MAX_ENTRIES = 10_000;
/** How long the debug mode runs, from the Workbench switch as from `LOG_LEVEL=debug`. */
export const DEBUG_MS = 24 * 60 * 60 * 1000;
/** At most this many entries per answer. */
export const ANSWER_MAX = 2000;

/** Modules every app has; an app adds its own (`createLog({ modules })`). */
export const BASE_MODULES = [
  "system",
  "http",
  "accounts",
  "workbench",
  "database",
  "mail",
  "backup",
  "events",
  "automations",
  "packages",
] as const;

export interface LogEntry {
  /** Number in its process, counting from 1 after each start. */
  readonly nr: number;
  readonly at: string;
  readonly level: Level;
  readonly module: string;
  /** What happened, in English. */
  readonly text: string;
  /** The same as a key, so that the page can show it in the person's language. */
  readonly message?: LogMessage;
  /** Who asked: a person or a service account of a package (e.g. "package:demo-weather"). */
  readonly account?: string;
  /** Id of the request, to follow one request through the modules. */
  readonly request?: string;
  readonly details?: Readonly<Record<string, unknown>>;
  /** Number of the process, only with more than one. */
  readonly process?: number;
}

export interface LogFilter {
  /** Only entries after this number (live: "only new ones"). */
  readonly since?: number;
  /** Only entries up to this moment (ISO), for older ones. */
  readonly until?: string;
  /** This level and above. */
  readonly level?: Level;
  readonly module?: string;
  readonly account?: string;
  readonly request?: string;
  readonly search?: string;
  /** The person's language: `search` also finds what the page shows in it. */
  readonly language?: string;
  readonly max?: number;
}

/** State of the debug mode, over all processes. */
export interface DebugState {
  readonly on: boolean;
  /** Until when it runs; `null` when off. */
  readonly until: string | null;
  /** The level without debug mode, from `LOG_LEVEL` (default "info"). */
  readonly base: Level;
  /** Where it comes from: `LOG_LEVEL=debug` ("variable") or the Workbench switch; `null` when off. */
  readonly source: "variable" | "workbench" | null;
  /** `LOG_LEVEL=debug` ran its 24 hours and is off since then; the variable is still set. */
  readonly variableEnded: string | null;
  /** Who switched it on in the Workbench. */
  readonly by?: string;
}

/** What the Workbench view gets. */
export interface LogAnswer {
  readonly entries: readonly LogEntry[];
  /** For the next `since`: a number (one process) or `pid:nr,…` (more). */
  readonly last: number | string;
  /** How many entries are kept now. */
  readonly kept: number;
  /** How the log is kept: for how long, and where. */
  readonly keep: { readonly hours: number; readonly storage: "memory" | "disk" };
  readonly debug: DebugState;
  /** All modules, also those without entries. */
  readonly modules: readonly string[];
  /** Entries per module, of those in memory. */
  readonly perModule: Readonly<Record<string, number>>;
  /** Accounts that appear in the kept entries, people and service accounts. */
  readonly accounts: readonly string[];
}

/** A text of the log in the person's language; `undefined` when that language has none for it. */
function said(
  message: LogMessage,
  texts: Texts,
  details: Readonly<Record<string, unknown>> = {},
): string | undefined {
  if (!(texts.hasOwn ? texts.hasOwn(message.key) : texts.has(message.key))) return undefined;
  const values: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(message.values ?? details)) {
    if (typeof value === "string" || typeof value === "number") values[name] = value;
    else if (message.values && value && typeof value === "object") {
      const inner = said(value as LogMessage, texts);
      if (inner === undefined) return undefined;
      values[name] = inner;
    }
  }
  return texts.t(message.key, values);
}

/** What an entry says in the person's language, otherwise its English text. */
export const entryTitle = (entry: LogEntry, texts: Texts): string =>
  (entry.message && said(entry.message, texts, entry.details)) ?? entry.text;

/**
 * Does an entry pass the filter (without `since` and `max`)? With `texts` the search also looks at what the
 * person reads.
 */
export function matches(entry: LogEntry, filter: LogFilter, texts?: Texts): boolean {
  if (filter.until && entry.at > filter.until) return false;
  if (filter.level && RANK[entry.level] < RANK[filter.level]) return false;
  if (filter.module && entry.module !== filter.module) return false;
  if (filter.account && entry.account !== filter.account) return false;
  if (filter.request && entry.request !== filter.request) return false;
  const search = filter.search?.trim().toLowerCase();
  if (
    search &&
    !`${entry.text} ${texts && entry.message ? entryTitle(entry, texts) : ""} ${entry.details ? JSON.stringify(entry.details) : ""}`
      .toLowerCase()
      .includes(search)
  )
    return false;
  return true;
}

/** Keys whose values never reach the log: only "set" or "not set" is kept. */
const SECRET =
  /pass(word)?|secret|token|api[-_]?key|private[-_]?key|authori[sz]ation|cookie|session/iu;

/** Details without secrets: values of secret keys become "set"/"not set", deep and in lists. */
export function withoutSecrets(value: unknown, depth = 0): unknown {
  if (depth > 6) return "…";
  if (Array.isArray(value)) return value.slice(0, 100).map((x) => withoutSecrets(x, depth + 1));
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, x] of Object.entries(value as Record<string, unknown>)) {
      if (x === undefined || typeof x === "function") continue;
      out[key] = SECRET.test(key)
        ? x === null || x === "" || x === false
          ? "not set"
          : "set"
        : withoutSecrets(x, depth + 1);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 4000) return `${value.slice(0, 4000)}…`;
  return value;
}

// Control characters except the line break (also CR, tab, escape, U+2028/2029), shown as \uXXXX.
// eslint-disable-next-line no-control-regex -- exactly these characters are replaced
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/gu;
// eslint-disable-next-line no-control-regex -- values with these need quotes
const RESTLESS = /[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
/**
 * Text for the container log: control characters visible, following lines indented and marked
 * with "|", so a text with line breaks from an input cannot fake a line of its own.
 */
const safe = (text: string) =>
  text
    .replace(CONTROL, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)
    .replace(/\n/gu, "\n  | ");

/** The readable line for the container logs (stdout). */
export const line = (entry: LogEntry): string =>
  `${entry.at} ${entry.level.toUpperCase().padEnd(5)} [${entry.module}] ${entryText(entry)}`;

/** What an entry says, with who asked and its details, without time, level and module. */
export function entryText(entry: LogEntry): string {
  const parts = [safe(entry.text)];
  if (entry.account) parts.push(`account=${safe(entry.account)}`);
  if (entry.request) parts.push(`request=${safe(entry.request)}`);
  const error = entry.details?.error;
  for (const [key, value] of Object.entries(entry.details ?? {})) {
    if (key === "error") continue;
    const raw = typeof value === "string" && !RESTLESS.test(value);
    parts.push(`${key}=${raw ? value : safe(String(JSON.stringify(value)))}`);
  }
  const text = parts.join(" ");
  return error === undefined ? text : `${text}\n  | ${safe(String(error))}`;
}

/** Id of an entry in the list and the address: "process-nr" with more processes, else the nr. */
export const entryId = (entry: Pick<LogEntry, "nr" | "process">) =>
  entry.process === undefined ? String(entry.nr) : `${String(entry.process)}-${String(entry.nr)}`;

/** Entries as text, for support (copy). */
export function entriesText(entries: readonly LogEntry[]): string {
  return entries
    .slice()
    .reverse()
    .map((e) => line(e))
    .join("\n");
}
