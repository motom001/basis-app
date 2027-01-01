/**
 * What an app connects once, so that its log tells the normal course and not only what went wrong:
 *
 * - `startLog`: keeps the log as an admin chose it, in every process, and writes start and stop.
 * - `logRequests`: an entry per request, with who asked.
 * - `auditToLog`: sign-ins and changes of the audit log also appear in the log.
 */
import type { Store } from "../ports.js";
import { syncDebug } from "./debug.js";
import type { Level } from "./log.js";
import type { Log } from "./logger.js";

export interface StartLogOptions {
  readonly log: Log;
  /** Where the settings and the debug switch lie, e.g. `store.settings`. */
  readonly store: Store;
  /** `LOG_LEVEL` at start; holds until an admin chooses a level in the Workbench. */
  readonly logLevel?: string | undefined;
  /** The version of the app, for the entry of the start. */
  readonly version?: string;
  /** How often this process looks for new settings; default a minute. */
  readonly every?: number;
}

export interface RunningLog {
  /**
   * For an app that shuts down step by step: writes the stop, and writes and sends what waits. Without it
   * `process.exit()` still writes the stop to the disk, but a log server does not get it.
   */
  stop(): Promise<void>;
}

/** Call once per process, as soon as the store is open. */
export async function startLog(options: StartLogOptions): Promise<RunningLog> {
  const { log, store, logLevel, version } = options;
  const system = log.module("system");
  const sync = async () => {
    try {
      await syncDebug(store, log, logLevel);
    } catch (error) {
      system.warn(
        "The settings of the log could not be read",
        { error: String(error) },
        "workbench.log.line.settings-unread",
      );
    }
  };
  await sync();
  system.info(
    "Started",
    {
      ...(version ? { version } : {}),
      node: process.version,
      level: log.level,
      storage: log.settings.storage,
    },
    "workbench.log.line.started",
  );
  const timer = setInterval(() => void sync(), options.every ?? 60_000);
  timer.unref?.();
  const atExit = () => {
    system.info("Stopped", undefined, "workbench.log.line.stopped");
    log.flush();
  };
  process.once("exit", atExit);
  return {
    async stop() {
      clearInterval(timer);
      process.off("exit", atExit);
      system.info("Stopped", undefined, "workbench.log.line.stopped");
      await log.close();
    },
  };
}

/**
 * A path for the log: long parts that look random (the token of an invitation or password link, a key)
 * become "…", ids (UUIDs) stay.
 */
export const pathForLog = (pathname: string): string =>
  pathname
    .split("/")
    .map((part) =>
      part.length >= 20 &&
      /\d|%/u.test(part) &&
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(part)
        ? "…"
        : part.slice(0, 100),
    )
    .join("/");

export interface LogRequestsOptions {
  /** Who asks: an account's id or name, or that of a package's service account. */
  readonly account?: (request: Request) => Promise<string | null | undefined>;
  /** Reading that a page repeats by itself (written as trace); starts of paths. */
  readonly quiet?: readonly string[];
}

/** What open pages ask again and again. */
const QUIET = ["/api/status", "/api/workbench/log", "/api/workbench/counts"];

/**
 * Wraps the app's handler: every request gets an id and who asked, which all entries inside carry, and
 * an entry of its own in the module "http": changes as info, reading as debug, answers from 500 on as
 * warning, a handler that throws as error. Never the query string, and no tokens in the path.
 */
export function logRequests<Rest extends unknown[]>(
  log: Log,
  handler: (request: Request, ...rest: Rest) => Promise<Response | null>,
  options: LogRequestsOptions = {},
): (request: Request, ...rest: Rest) => Promise<Response | null> {
  const http = log.module("http");
  const quiet = [...QUIET, ...(options.quiet ?? [])];
  return async (request, ...rest) => {
    const began = performance.now();
    const method = request.method.toUpperCase();
    const { pathname } = new URL(request.url);
    const reads = method === "GET" || method === "HEAD" || method === "OPTIONS";
    const what = `${method} ${pathForLog(pathname)}`;
    const ms = () => Math.round(performance.now() - began);
    const account = await options.account?.(request).catch(() => null);
    return log.withContext(
      { request: crypto.randomUUID().slice(0, 8), ...(account ? { account } : {}) },
      async () => {
        try {
          const response = await handler(request, ...rest);
          // `null`: somebody else answers, e.g. the files of the page.
          if (!response) return response;
          const level: Level =
            response.status >= 500
              ? "warn"
              : !reads
                ? "info"
                : quiet.some((start) => pathname.startsWith(start))
                  ? "trace"
                  : "debug";
          log.write(level, "http", what, { status: response.status, ms: ms() });
          return response;
        } catch (error) {
          http.error(
            `${what} failed`,
            { ms: ms(), error },
            { key: "workbench.log.line.request-failed", values: { what } },
          );
          throw error;
        }
      },
    );
  };
}

/** What `auditToLog` reads of an entry of the audit log. */
export interface AuditEvent {
  readonly actor: string | null;
  readonly action: string;
  readonly target?: string | null;
  readonly result: string;
  readonly via?: string;
}

const MODULES: Readonly<Record<string, string>> = {
  backup: "backup",
  mail: "mail",
  package: "packages",
  tool: "packages",
};

/**
 * For `audit.observe(auditToLog(log))`: what the audit log records also stands in the log, in its order
 * among the other entries. Only who, what and the result; the details stay in the audit log.
 *
 * The page shows an action by its text `workbench.log.action.<action>`; an app with actions of its own adds theirs.
 */
export const auditToLog =
  (log: Log) =>
  (entry: AuditEvent): void => {
    const what = { key: `workbench.log.action.${entry.action}` };
    const say =
      entry.result === "refused"
        ? { key: "workbench.log.refused", values: { what } }
        : entry.result === "failed"
          ? { key: "workbench.log.failed-action", values: { what } }
          : what;
    const write = () => {
      log.write(
        entry.result === "refused" || entry.result === "failed" ? "warn" : "info",
        MODULES[entry.action.split(".")[0] ?? ""] ?? "accounts",
        entry.action,
        {
          result: entry.result,
          ...(entry.target ? { target: entry.target } : {}),
          ...(entry.via ? { via: entry.via } : {}),
        },
        say,
      );
    };
    const context = log.context();
    if (entry.actor && !context?.account)
      log.withContext({ ...context, account: entry.actor }, write);
    else write();
  };
