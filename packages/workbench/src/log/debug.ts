/**
 * Debug mode across restarts and processes (#68). From Ablago (motom001/dms), path
 * server/src/protokoll/debugmodus.ts. Two sources, both kept with their time in the app's `Store`
 * and both ending by themselves after 24 hours:
 *
 * - `LOG_LEVEL=debug` at start: the first time it is seen, the time is kept. After 24 hours the
 *   level is "info" again, and the view says the variable should be removed. Removing it and
 *   setting it again starts the 24 hours anew.
 * - The Workbench switch: holds for all processes, also for ones started later.
 *
 * Every process calls `syncDebug` about once a minute (and at start); `startLog` does it. It also
 * applies how the log is kept (`settings.ts`), so a change reaches every process.
 */
import type { Store } from "../ports.js";
import { DEBUG_MS, isLevel, type DebugState, type Level } from "./log.js";
import type { Log } from "./logger.js";
import { LOG_DEFAULTS, readLogSettings, type LogSettings } from "./settings.js";

export const VARIABLE_KEY = "workbench.log.debug-variable";
export const SWITCH_KEY = "workbench.log.debug-switch";

interface Mark {
  readonly since: string;
  readonly until: string;
  readonly ended?: string | null;
  readonly by?: string;
}
/** What an admin chose in the area "Logging"; only what differs from the defaults. */
export const SETTINGS_KEY = "workbench.log.settings";

/** The settings as they hold now: chosen ones, else `LOG_LEVEL` and the defaults. */
export async function logSettings(
  store: Store,
  logLevel: string | undefined,
): Promise<LogSettings> {
  const { settings } = readLogSettings(await store.get(SETTINGS_KEY));
  return {
    ...LOG_DEFAULTS,
    ...(isLevel(logLevel) && logLevel !== "debug" ? { level: logLevel } : {}),
    ...settings,
  };
}

const isMark = (value: unknown): value is Mark =>
  !!value && typeof value === "object" && typeof (value as Mark).until === "string";

/** Applies the settings and the debug mode to this process's log and moves it on; returns the state. */
export async function syncDebug(
  store: Store,
  log: Log,
  logLevel: string | undefined,
  now = Date.now(),
): Promise<DebugState> {
  const system = log.module("system");
  const settings = await logSettings(store, logLevel);
  if (JSON.stringify(settings) !== JSON.stringify(log.settings) || !log.configured)
    log.configure(settings);
  const variableSet = logLevel === "debug";
  let variable = await store.get<Mark>(VARIABLE_KEY);
  if (!isMark(variable)) variable = null;
  if (!variableSet && variable) {
    await store.set(VARIABLE_KEY, null);
    system.info("LOG_LEVEL=debug was removed", undefined, "workbench.log.line.variable-removed");
    variable = null;
  } else if (variableSet && !variable) {
    variable = {
      since: new Date(now).toISOString(),
      until: new Date(now + DEBUG_MS).toISOString(),
      ended: null,
    };
    await store.set(VARIABLE_KEY, variable);
    system.warn(
      "LOG_LEVEL=debug: debug mode for 24 hours",
      { until: variable.until },
      "workbench.log.line.variable-on",
    );
  }
  if (variable && !variable.ended && Date.parse(variable.until) <= now) {
    variable = { ...variable, ended: new Date(now).toISOString() };
    await store.set(VARIABLE_KEY, variable);
    system.warn(
      "LOG_LEVEL=debug ran 24 hours and is off now; remove the variable",
      undefined,
      "workbench.log.line.variable-ended",
    );
  }
  let switched = await store.get<Mark>(SWITCH_KEY);
  if (!isMark(switched)) switched = null;
  if (switched && Date.parse(switched.until) <= now) {
    await store.set(SWITCH_KEY, null);
    system.info(
      "Debug mode ended by itself after 24 hours",
      undefined,
      "workbench.log.line.debug-ended",
    );
    switched = null;
  }
  const variableActive = !!variable && !variable.ended && Date.parse(variable.until) > now;
  const base: Level = variableActive ? "debug" : settings.level;
  log.apply({
    base,
    workbenchUntil: switched ? Date.parse(switched.until) : 0,
    ...(switched?.by ? { by: switched.by } : {}),
    variable: variable
      ? { until: Date.parse(variable.until), ended: variable.ended ?? null }
      : null,
  });
  return log.debug;
}

/**
 * The Workbench switch: on (24 hours from now) or off. "Off" also ends a running debug mode from
 * `LOG_LEVEL=debug`; other processes follow at their next `syncDebug`.
 */
export async function switchDebug(
  store: Store,
  log: Log,
  on: boolean,
  by: string,
  logLevel: string | undefined,
  now = Date.now(),
): Promise<DebugState> {
  await store.set(
    SWITCH_KEY,
    on
      ? {
          since: new Date(now).toISOString(),
          until: new Date(now + DEBUG_MS).toISOString(),
          by,
        }
      : null,
  );
  const variable = await store.get<Mark>(VARIABLE_KEY);
  if (!on && isMark(variable) && !variable.ended)
    await store.set(VARIABLE_KEY, { ...variable, ended: new Date(now).toISOString() });
  log
    .module("system")
    [on ? "warn" : "info"](
      on ? "Debug mode on" : "Debug mode off",
      { by },
      on ? "workbench.log.line.debug-on" : "workbench.log.line.debug-off",
    );
  return syncDebug(store, log, logLevel, now);
}
