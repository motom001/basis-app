import type { CallLogLine, CallsSettings } from "./calls.js";
import type { CallsRequestLog } from "./server.js";

/** Made-up calls for the showcase and the tests (#322): an assistant, a person, an API key; done, refused, failed. */
const at = (minutes: number) => Date.parse("2026-12-12T09:00:00Z") - minutes * 60_000;

export const DEMO_CALL_LINES: readonly CallLogLine[] = [
  {
    seq: 108,
    at: at(2),
    actor: "acc-anna",
    via: "connection",
    viaId: "conn-claude",
    target: "wallbox.@garage.status",
    result: "ok",
    details: {
      app: "Claude",
      api: "mcp",
      ms: 412,
      steps: [
        {
          kind: "net",
          method: "GET",
          host: "garage.home.example",
          status: 200,
          count: 2,
          sent: 380,
          received: 2140,
        },
        { kind: "run", ms: 398, memoryMB: 12, ok: true },
      ],
      // Kept by the request log (#338) while the debug mode was on.
      raw: {
        input: { instance: "garage" },
        answer: {
          text: "Garage: plugged in, not charging, 0 A of 16 A.",
          data: { plugged: true, charging: false, amps: 0, maxAmps: 16 },
        },
      },
    },
  },
  {
    seq: 107,
    at: at(9),
    actor: "acc-anna",
    via: "connection",
    viaId: "conn-claude",
    target: "wallbox.@carport.status",
    result: "failed",
    details: {
      app: "Claude",
      api: "mcp",
      ms: 3020,
      error: "ToolFailed",
      steps: [
        {
          kind: "net",
          method: "GET",
          host: "carport.home.example",
          status: null,
          count: 1,
          sent: 190,
          received: 0,
        },
        { kind: "run", ms: 3004, memoryMB: 11, ok: false, error: "time limit of 3 s" },
      ],
    },
  },
  {
    seq: 106,
    at: at(15),
    actor: "acc-ben",
    via: "session",
    viaId: null,
    target: "wallbox.@garage.charge",
    result: "confirmed",
    details: {
      api: "rest",
      amps: 16,
      ms: 655,
      preview: "Start charging at 16 A in the garage.",
      result: "Charging started at 16 A.",
      steps: [
        {
          kind: "net",
          method: "POST",
          host: "garage.home.example",
          status: 200,
          count: 1,
          sent: 420,
          received: 310,
        },
        { kind: "run", ms: 640, memoryMB: 12, ok: true },
      ],
    },
  },
  {
    seq: 105,
    at: at(16),
    actor: "acc-ben",
    via: "session",
    viaId: null,
    target: "wallbox.@garage.charge",
    result: "previewed",
    details: { api: "rest", amps: 16, preview: "Start charging at 16 A in the garage." },
  },
  {
    seq: 104,
    at: at(40),
    actor: "acc-ben",
    via: "api",
    viaId: "key-dashboard",
    target: "weather.forecast",
    result: "ok",
    details: {
      api: "rest",
      app: "Dashboard",
      ms: 820,
      steps: [
        {
          kind: "net",
          method: "GET",
          host: "api.weather.example",
          status: 200,
          count: 1,
          sent: 260,
          received: 18400,
        },
        { kind: "run", ms: 801, memoryMB: 14, ok: true },
      ],
    },
  },
  {
    seq: 103,
    at: at(55),
    actor: "acc-anna",
    via: "connection",
    viaId: "conn-claude",
    target: "wallbox.@garage.charge",
    result: "refused",
    details: { app: "Claude", api: "mcp", reason: "rights", amps: 32 },
  },
];

/** Names of the made-up callers. */
export const DEMO_CALLER_NAMES: Readonly<Record<string, string>> = {
  "acc-anna": "demo-anna",
  "acc-ben": "demo-ben",
  "conn-claude": "Claude of demo-anna",
  "key-dashboard": "Dashboard",
};

/** Settings of the request log for the showcase (#338), kept in memory. */
export function demoCallsRequestLog(now: () => number = Date.now): CallsRequestLog {
  let settings: CallsSettings = {
    reads: true,
    steps: true,
    input: false,
    answer: false,
    storage: "memory",
    keepHours: 24,
    maxMB: 50,
    entryKB: 64,
    callers: [],
    packages: [],
    debugUntil: null,
  };
  let count = 3;
  return {
    async read() {
      if (settings.debugUntil !== null && settings.debugUntil <= now())
        settings = { ...settings, debugUntil: null };
      return { settings, usage: { count, bytes: count * 1840 } };
    },
    async save(_request, patch) {
      settings = { ...settings, ...patch };
      return settings;
    },
    async empty() {
      const removed = count;
      count = 0;
      return removed;
    },
  };
}
