/**
 * The log of what the app did (#68), Node part: levels and modules, who asked from the request
 * context, secrets removed, a line on stdout per entry plus a ring buffer for the Workbench view.
 * From Ablago (motom001/dms), path server/src/protokoll/protokoll.ts.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Logger } from "../ports.js";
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

/** What belongs to the running request. */
export interface LogContext {
  readonly request?: string;
  /** A person or a service account of a package. */
  readonly account?: string;
}

/** A logger of one module; fits the Workbench's `Logger` port and adds `trace`. */
export interface ModuleLogger extends Logger {
  trace(message: string, details?: Readonly<Record<string, unknown>>): void;
  fatal(message: string, details?: Readonly<Record<string, unknown>>): void;
}

export interface LogOptions {
  /** `LOG_LEVEL` at start; default "info". Unknown values count as "info". */
  readonly level?: string;
  /** More modules of the app, next to the base ones. */
  readonly modules?: readonly string[];
  /** Where a finished line goes; default stdout. */
  readonly out?: (line: string) => void;
  readonly clock?: () => number;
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
  ): void;
  /** Runs `work` with who asked; every entry inside carries it. */
  withContext<T>(context: LogContext, work: () => T): T;
  context(): LogContext | undefined;
  /** Entries by filter, newest first. */
  entries(filter?: LogFilter): LogEntry[];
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

export function createLog(options: LogOptions = {}): Log {
  const clock = options.clock ?? (() => Date.now());
  const keepMs = options.keepMs ?? KEEP_MS;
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

  const write: Log["write"] = (level, module, text, details) => {
    if (!enabled(level)) return;
    const context = storage.getStore();
    nr += 1;
    const entry: LogEntry = {
      nr,
      at: new Date(clock()).toISOString(),
      level,
      module,
      text: String(text).slice(0, 2000),
      ...(context?.account ? { account: context.account } : {}),
      ...(context?.request ? { request: context.request } : {}),
      ...(details && Object.keys(details).length
        ? { details: withoutSecrets(details) as Record<string, unknown> }
        : {}),
    };
    buffer.push(entry);
    tidy();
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

  return {
    module(name) {
      const at =
        (level: Level) => (message: string, details?: Readonly<Record<string, unknown>>) => {
          write(level, name, message, details);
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
    entries(filter = {}) {
      tidy();
      const max = Math.min(Math.max(filter.max ?? 500, 1), ANSWER_MAX);
      const found: LogEntry[] = [];
      for (let i = buffer.length - 1; i >= 0 && found.length < max; i -= 1) {
        const entry = buffer[i]!;
        if (filter.since !== undefined && entry.nr <= filter.since) break;
        if (matches(entry, filter)) found.push(entry);
      }
      return found;
    },
    get last() {
      return nr;
    },
    get kept() {
      tidy();
      return buffer.length;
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
      write(on ? "warn" : "info", "system", on ? "Debug mode on" : "Debug mode off", {
        ...(on ? { until: new Date(debugUntil).toISOString() } : {}),
        ...(by ? { by } : {}),
      });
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
