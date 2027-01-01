/**
 * The log of what the app did (#68), Node part: levels and modules, who asked from the request
 * context, secrets removed, a line on stdout per entry plus a ring buffer for the Workbench view.
 * With `configure` it also keeps entries on the disk and sends them to a log server.
 * From Ablago (motom001/dms), path server/src/protokoll/protokoll.ts.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Logger, LogMessage } from "../ports.js";
import { createTexts, type Texts } from "../texts/texts.js";
import {
  ANSWER_MAX,
  BASE_MODULES,
  DEBUG_MS,
  isLevel,
  KEEP_MS,
  line,
  matches,
  MAX_ENTRIES,
  RANK,
  withoutSecrets,
  type DebugState,
  type Level,
  type LogEntry,
  type LogFilter,
} from "./log.js";
import { createLogFiles, type LogFiles } from "./files.js";
import { LOG_DEFAULTS, type LogSettings, type LogTrouble } from "./settings.js";
import { createSyslogSender, type LogSender } from "./syslog.js";

/** What belongs to the running request. */
export interface LogContext {
  readonly request?: string;
  /** A person or a service account of a package. */
  readonly account?: string;
}

/** A logger of one module; fits the Workbench's `Logger` port and adds `trace`. */
export interface ModuleLogger extends Logger {
  trace(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
  fatal(
    message: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
}

export interface LogOptions {
  /** `LOG_LEVEL` at start; default "info". Unknown values count as "info". */
  readonly level?: string;
  /** More modules of the app, next to the base ones. */
  readonly modules?: readonly string[];
  /** Where a finished line goes; default stdout. */
  readonly out?: (line: string) => void;
  readonly clock?: () => number;
  /**
   * The texts of a language, so that the search finds the app's own lines as the person reads them, e.g.
   * `(language) => createTexts(language, TEXTS)`; default those of the Workbench.
   */
  readonly texts?: (language: string) => Texts | Promise<Texts>;
  /** Name of the app, in what a log server gets. */
  readonly app?: string;
  /**
   * A folder of its own in the app's data folder, e.g. `<data>/log`. With it an admin may keep the
   * log on the disk; without it the log stays in memory.
   */
  readonly folder?: string;
  /** With more than one process each needs its own name, the same after a restart, e.g. "1", "2". */
  readonly process?: string;
  /** Instead of the files in `folder`, for tests and demos. */
  readonly files?: LogFiles;
  /** Instead of Syslog, for tests and demos. */
  readonly sender?: LogSender;
  readonly keepMs?: number;
  readonly maxEntries?: number;
}

/** The shared state of the debug mode, applied in every process (see `debug.ts`). */
export interface SharedDebug {
  readonly base: Level;
  /** Until when the Workbench switch holds; 0 = off. */
  readonly workbenchUntil: number;
  readonly by?: string;
  readonly variable: { readonly until: number; readonly ended: string | null } | null;
}

export interface Log {
  /** The logger of a module. Unknown modules are written as they are. */
  module(name: string): ModuleLogger;
  write(
    level: Level,
    module: string,
    text: string,
    details?: Readonly<Record<string, unknown>>,
    say?: string | LogMessage,
  ): void;
  /** Runs `work` with who asked; every entry inside carries it. */
  withContext<T>(context: LogContext, work: () => T): T;
  context(): LogContext | undefined;
  /** Entries in memory by filter, newest first. */
  entries(filter?: LogFilter): LogEntry[];
  /**
   * As `entries`, and those on the disk that are no longer in memory. With `filter.language` the search also looks
   * at the lines in that language.
   */
  find(filter?: LogFilter): Promise<LogEntry[]>;
  /** Keeps the log this way from now on; the level comes with `apply`. */
  configure(settings: LogSettings): void;
  readonly settings: LogSettings;
  /** Has `configure` been called yet? */
  readonly configured: boolean;
  /** On the disk; `null` without a folder. */
  readonly disk: { readonly bytes: number; readonly trouble: LogTrouble | null } | null;
  readonly sender: LogSender;
  /** Writes what waits to the disk, at once; also right before the process ends. */
  flush(): void;
  /** Writes and sends what waits, before the process ends. */
  close(): Promise<void>;
  readonly last: number;
  readonly kept: number;
  perModule(): Record<string, number>;
  accounts(): string[];
  readonly modules: readonly string[];
  /** Is this level written now? */
  enabled(level: Level): boolean;
  readonly level: Level;
  /** Debug mode in this process: on for 24 hours, or off. */
  setDebug(on: boolean, by?: string): DebugState;
  apply(shared: SharedDebug): void;
  readonly debug: DebugState;
  /** Warnings and errors as they come, e.g. for reported errors (#69); returns a function to stop. */
  observe(listener: (entry: LogEntry) => void): () => void;
}

const atMost = (filter: LogFilter) => Math.min(Math.max(filter.max ?? 500, 1), ANSWER_MAX);

export function createLog(options: LogOptions = {}): Log {
  const clock = options.clock ?? (() => Date.now());
  let keepMs = options.keepMs ?? KEEP_MS;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;
  const out =
    options.out ??
    ((text: string) => {
      process.stdout.write(`${text}\n`);
    });
  const modules = [...new Set([...BASE_MODULES, ...(options.modules ?? [])])];
  const storage = new AsyncLocalStorage<LogContext>();
  let base: Level = isLevel(options.level) ? options.level : "info";
  let buffer: LogEntry[] = [];
  let nr = 0;
  let debugUntil = 0;
  let debugBy: string | undefined;
  let variable: SharedDebug["variable"] = null;
  let listeners: ((entry: LogEntry) => void)[] = [];
  let configured = false;
  let settings: LogSettings = { ...LOG_DEFAULTS, level: base };
  const troubled =
    (key: "disk" | "server", what: string, better: string) => (trouble: LogTrouble | null) => {
      if (trouble)
        write("warn", "system", what, { code: trouble.code }, `workbench.log.line.${key}-trouble`);
      else write("info", "system", better, undefined, `workbench.log.line.${key}-better`);
    };
  const files =
    options.files ??
    (options.folder
      ? createLogFiles({
          folder: options.folder,
          clock,
          ...(options.process ? { name: options.process } : {}),
          onTrouble: troubled(
            "disk",
            "The log cannot be written to the disk; it stays in memory",
            "The log is written to the disk again",
          ),
        })
      : null);
  const sender =
    options.sender ??
    createSyslogSender({
      ...(options.app ? { app: options.app } : {}),
      onTrouble: troubled(
        "server",
        "The log server is out of reach",
        "The log server is reached again",
      ),
    });
  /** `null` until the first `configure`: files of an earlier run are not touched before. */
  let onDisk: boolean | null = null;

  const debugOn = () => debugUntil > clock();
  const variableOn = () => !!variable && base === "debug" && variable.until > clock();
  const current = (): Level => (debugOn() && RANK[base] > RANK.debug ? "debug" : base);
  const enabled = (level: Level) => RANK[level] >= RANK[current()];

  const tidy = () => {
    const limit = clock() - keepMs;
    let away = Math.max(0, buffer.length - maxEntries);
    while (away < buffer.length && Date.parse(buffer[away]!.at) < limit) away += 1;
    if (away) buffer = buffer.slice(away);
  };

  const state = (): DebugState => {
    const fromVariable = variableOn();
    const until = Math.max(debugOn() ? debugUntil : 0, fromVariable ? variable!.until : 0);
    return {
      on: debugOn() || fromVariable,
      until: until ? new Date(until).toISOString() : null,
      base,
      source: fromVariable ? "variable" : debugOn() ? "workbench" : null,
      variableEnded: variable?.ended ?? null,
      ...(debugOn() && debugBy ? { by: debugBy } : {}),
    };
  };

  const textsFor = async ({ search, language }: LogFilter): Promise<Texts | undefined> => {
    if (!search || !language) return undefined;
    try {
      return await (options.texts ?? createTexts)(language);
    } catch {
      return undefined; // a language nobody knows: the search looks at the English text
    }
  };

  const write: Log["write"] = (level, module, text, details, say) => {
    if (!enabled(level)) return;
    const context = storage.getStore();
    nr += 1;
    const entry: LogEntry = {
      nr,
      at: new Date(clock()).toISOString(),
      level,
      module,
      text: String(text).slice(0, 2000),
      ...(say
        ? {
            message: withoutSecrets(typeof say === "string" ? { key: say } : say) as LogMessage,
          }
        : {}),
      ...(context?.account ? { account: context.account } : {}),
      ...(context?.request ? { request: context.request } : {}),
      ...(details && Object.keys(details).length
        ? { details: withoutSecrets(details) as Record<string, unknown> }
        : {}),
    };
    buffer.push(entry);
    tidy();
    if (onDisk) files?.write(entry);
    sender.send(entry);
    try {
      out(line(entry));
    } catch {
      // Writing must never disturb the app.
    }
    if (RANK[level] >= RANK.warn)
      for (const listener of listeners) {
        try {
          listener(entry);
        } catch {
          // as above
        }
      }
  };

  const entries = (filter: LogFilter = {}, texts?: Texts) => {
    tidy();
    const max = atMost(filter);
    const found: LogEntry[] = [];
    for (let i = buffer.length - 1; i >= 0 && found.length < max; i -= 1) {
      const entry = buffer[i]!;
      if (filter.since !== undefined && entry.nr <= filter.since) break;
      if (matches(entry, filter, texts)) found.push(entry);
    }
    return found;
  };

  return {
    module(name) {
      const at =
        (level: Level): ModuleLogger["info"] =>
        (message, details, say) => {
          write(level, name, message, details, say);
        };
      return {
        trace: at("trace"),
        debug: at("debug"),
        info: at("info"),
        warn: at("warn"),
        error: at("error"),
        fatal: at("fatal"),
      };
    },
    write,
    withContext: (context, work) => storage.run(context, work),
    context: () => storage.getStore(),
    entries: (filter) => entries(filter),
    async find(filter = {}) {
      const texts = await textsFor(filter);
      const found = entries(filter, texts);
      const missing = atMost(filter) - found.length;
      if (!onDisk || !files || filter.since !== undefined || missing <= 0) return found;
      const before = buffer[0]?.nr ?? nr + 1;
      return [...found, ...(await files.older(before, (e) => matches(e, filter, texts), missing))];
    },
    configure(next) {
      settings = next;
      configured = true;
      keepMs = next.keepHours * 3_600_000;
      sender.target(next.server.on ? next.server : null);
      if (!files) return;
      const limits = { keepMs, maxBytes: next.maxMB * 1024 * 1024 };
      const disk = next.storage === "disk";
      if (disk && onDisk) files.limit(limits);
      else if (disk) {
        // Goes on after the numbers of the last run, and keeps what this run has written so far.
        const { last, entries: kept } = files.open(limits, maxEntries);
        const own = last ? buffer.map((e) => ({ ...e, nr: e.nr + last })) : buffer;
        nr += last;
        buffer = [...kept, ...own];
        onDisk = true;
        for (const entry of own) files.write(entry);
        tidy();
      } else if (onDisk !== false) {
        files.remove();
        onDisk = false;
      }
    },
    get settings() {
      return settings;
    },
    get configured() {
      return configured;
    },
    get disk() {
      return files ? { bytes: files.bytes, trouble: files.trouble } : null;
    },
    sender,
    flush() {
      if (onDisk) files?.flush();
    },
    async close() {
      if (onDisk) files?.flush();
      await sender.close();
    },
    get last() {
      return nr;
    },
    get kept() {
      tidy();
      return Math.max(buffer.length, onDisk ? (files?.count ?? 0) : 0);
    },
    perModule() {
      const count: Record<string, number> = {};
      for (const e of buffer) count[e.module] = (count[e.module] ?? 0) + 1;
      return count;
    },
    accounts: () =>
      [...new Set(buffer.map((e) => e.account).filter((a): a is string => !!a))].sort(),
    modules,
    enabled,
    get level() {
      return current();
    },
    setDebug(on, by) {
      debugUntil = on ? clock() + DEBUG_MS : 0;
      debugBy = on ? by : undefined;
      write(
        on ? "warn" : "info",
        "system",
        on ? "Debug mode on" : "Debug mode off",
        {
          ...(on ? { until: new Date(debugUntil).toISOString() } : {}),
          ...(by ? { by } : {}),
        },
        on ? "workbench.log.line.debug-on" : "workbench.log.line.debug-off",
      );
      return state();
    },
    apply(shared) {
      base = shared.base;
      variable = shared.variable;
      debugUntil = shared.workbenchUntil;
      debugBy = shared.by;
    },
    get debug() {
      return state();
    },
    observe(listener) {
      listeners = [...listeners, listener];
      return () => {
        listeners = listeners.filter((x) => x !== listener);
      };
    },
  };
}
