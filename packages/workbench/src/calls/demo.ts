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
    viaId: "demo-claude",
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
          sent: 0,
          received: 2140,
          // Kept by the request log (#411) while the debug mode was on; the key of the connection is masked.
          raw: [
            {
              at: at(2),
              ms: 96,
              request: {
                method: "GET",
                url: "https://garage.home.example/api/status",
                headers: { accept: "application/json", authorization: "Bearer •••" },
              },
              answer: {
                status: 200,
                headers: { "content-type": "application/json" },
                body: {
                  bytes: 1210,
                  text: JSON.stringify(
                    {
                      state: "plugged",
                      charging: false,
                      current: { l1: 0, l2: 0, l3: 0 },
                      maxCurrent: 16,
                      session: "•••",
                      firmware: "2.4.1",
                    },
                    null,
                    2,
                  ),
                },
              },
            },
            {
              at: at(2),
              ms: 241,
              request: {
                method: "GET",
                url: "https://garage.home.example/api/meter?from=today",
                headers: { accept: "application/json", authorization: "Bearer •••" },
              },
              answer: {
                status: 200,
                headers: { "content-type": "application/json" },
                body: { bytes: 930, text: '{\n  "today": { "kWh": 0, "sessions": 0 }\n}' },
              },
            },
          ],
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
    viaId: "demo-claude",
    target: "wallbox.@carport.status",
    result: "failed",
    details: {
      app: "Claude",
      api: "mcp",
      ms: 3020,
      error: "ToolFailed",
      why: "time limit of 3 s",
      steps: [
        {
          kind: "net",
          method: "GET",
          host: "carport.home.example",
          status: null,
          count: 1,
          sent: 0,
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
          sent: 0,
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
    viaId: "demo-claude",
    target: "wallbox.@garage.charge",
    result: "refused",
    details: { app: "Claude", api: "mcp", reason: "rights", amps: 32 },
  },
  {
    // The run itself went well; the package says in its answer that the device refused it.
    seq: 102,
    at: at(70),
    actor: "acc-anna",
    via: "connection",
    viaId: "demo-claude",
    target: "wallbox.@carport.status",
    result: "failed",
    details: {
      app: "Claude",
      api: "mcp",
      ms: 749,
      why: "The wallbox does not accept the password (401). Check it under Settings of the package.",
      steps: [
        {
          kind: "net",
          method: "GET",
          host: "carport.home.example",
          status: 401,
          count: 1,
          sent: 0,
          received: 0,
        },
        { kind: "run", ms: 740, memoryMB: 1, ok: true },
      ],
      raw: {
        input: { instance: "carport" },
        answer: {
          text: "The wallbox does not accept the password (401). Check it under Settings of the package.",
          failed: true,
        },
      },
    },
  },
];

/** Names of the made-up callers. */
export const DEMO_CALLER_NAMES: Readonly<Record<string, string>> = {
  "acc-anna": "demo-anna",
  "acc-ben": "demo-ben",
  "demo-claude": "Claude of demo-anna",
  "key-dashboard": "Dashboard",
};

/** Settings of the request log for the showcase (#338), kept in memory. */
export function demoCallsRequestLog(now: () => number = Date.now): CallsRequestLog {
  let settings: CallsSettings = {
    reads: true,
    steps: true,
    input: false,
    requests: false,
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
