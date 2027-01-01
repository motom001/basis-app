/**
 * How the log is kept, browser-safe part: the settings of the Workbench area "Logging", their defaults and the
 * check of what an admin sends. The settings lie in the app's `Store`; every process follows them (`syncDebug`).
 */
import { KEEP_MS, MAX_ENTRIES, type Level } from "./log.js";

/** From which level entries are written. The finer steps come with the debug mode, which ends by itself. */
export const LOG_FROM = ["info", "warn", "error"] as const;
/** Ways to a log server: Syslog (RFC 5424) over UDP, TCP or TLS. */
export const LOG_SERVER_WAYS = ["udp", "tcp", "tls"] as const;
export type LogServerWay = (typeof LOG_SERVER_WAYS)[number];
/** The usual port of each way. */
export const LOG_SERVER_PORTS: Readonly<Record<LogServerWay, number>> = {
  udp: 514,
  tcp: 514,
  tls: 6514,
};

export interface LogServerTarget {
  /** Send entries there? Off keeps the address for later. */
  readonly on: boolean;
  readonly host: string;
  readonly port: number;
  readonly way: LogServerWay;
}

export interface LogSettings {
  readonly level: Level;
  /** Only in memory (gone after a restart), or also in files of the app's data folder. */
  readonly storage: "memory" | "disk";
  readonly keepHours: number;
  /** At most this much on the disk, in MB. In memory it is always the newest `MAX_ENTRIES`. */
  readonly maxMB: number;
  readonly server: LogServerTarget;
}

export const KEEP_HOURS_MAX = 365 * 24;
export const LOG_MB_MIN = 5;
export const LOG_MB_MAX = 200;

export const LOG_DEFAULTS: LogSettings = {
  level: "info",
  storage: "memory",
  keepHours: KEEP_MS / 3_600_000,
  maxMB: 50,
  server: { on: false, host: "", port: LOG_SERVER_PORTS.udp, way: "udp" },
};

/** Why something does not work, as the page can say it; `other` comes with the code. */
export type LogProblem = "refused" | "not-found" | "timeout" | "certificate" | "full" | "other";
export interface LogTrouble {
  readonly problem: LogProblem;
  /** The code of the system, e.g. "ECONNREFUSED". */
  readonly code: string;
}

/** What the page "Logging" gets. */
export interface LogSettingsAnswer {
  readonly settings: LogSettings;
  /** Can this app write to the disk (`createLog({ folder })`)? */
  readonly disk: boolean;
  readonly kept: {
    readonly count: number;
    /** On the disk; `null` in memory. */
    readonly bytes: number | null;
  };
  readonly diskTrouble: LogTrouble | null;
  readonly serverTrouble: LogTrouble | null;
  /** Lines that could not be sent since the start. */
  readonly unsent: number;
  readonly maxEntries: number;
}

const whole = (value: unknown, from: number, to: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= from && value <= to;
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);
/** A name or an address, without scheme, port or path. */
export const isHost = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= 253 &&
  /^(?:[a-z\d_](?:[a-z\d_-]*[a-z\d_])?(?:\.[a-z\d_](?:[a-z\d_-]*[a-z\d_])?)*\.?|[\da-f:]*:[\da-f:.]*)$/iu.test(
    value,
  );
export const isPort = (value: unknown): value is number => whole(value, 1, 65_535);

export function readServer(value: unknown): LogServerTarget | null {
  if (!value || typeof value !== "object") return null;
  const { on, host, port, way } = value as Record<string, unknown>;
  if (typeof on !== "boolean" || !isPort(port) || !oneOf(LOG_SERVER_WAYS, way)) return null;
  // Without an address nothing can be sent; switched off it may be empty.
  if (!isHost(host) && (on || host !== "")) return null;
  return { on, host, port, way };
}

/** The fields of `value` that are valid settings, and the names of those that are not. */
export function readLogSettings(value: unknown): {
  readonly settings: Partial<LogSettings>;
  readonly wrong: readonly string[];
} {
  const from = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const settings: { -readonly [K in keyof LogSettings]?: LogSettings[K] } = {};
  const wrong: string[] = [];
  if (from.level !== undefined) {
    if (oneOf(LOG_FROM, from.level)) settings.level = from.level;
    else wrong.push("level");
  }
  if (from.storage !== undefined) {
    if (oneOf(["memory", "disk"] as const, from.storage)) settings.storage = from.storage;
    else wrong.push("storage");
  }
  if (from.keepHours !== undefined) {
    if (whole(from.keepHours, 1, KEEP_HOURS_MAX)) settings.keepHours = from.keepHours;
    else wrong.push("keepHours");
  }
  if (from.maxMB !== undefined) {
    if (whole(from.maxMB, LOG_MB_MIN, LOG_MB_MAX)) settings.maxMB = from.maxMB;
    else wrong.push("maxMB");
  }
  if (from.server !== undefined) {
    const server = readServer(from.server);
    if (server) settings.server = server;
    else wrong.push("server");
  }
  return { settings, wrong };
}

export { MAX_ENTRIES };
