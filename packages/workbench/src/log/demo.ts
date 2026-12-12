/** A made-up log of the demo house, for tests, screenshots and the README: no real data. */
import { BASE_MODULES, type LogAnswer, type LogEntry } from "./log.js";

export const DEMO_LOG: readonly LogEntry[] = [
  {
    nr: 412,
    at: "2026-12-12T09:41:07Z",
    level: "error",
    module: "packages",
    text: "Weather service did not answer in time",
    account: "package:demo-weather",
    request: "q-7f3a",
    details: {
      service: "weather.demo.invalid",
      ms: 10000,
      error: "TimeoutError: aborted after 10000 ms",
    },
  },
  {
    nr: 411,
    at: "2026-12-12T09:41:05Z",
    level: "debug",
    module: "http",
    text: "GET /api/weather/today",
    account: "package:demo-weather",
    request: "q-7f3a",
    details: { status: 504, ms: 10012 },
  },
  {
    nr: 410,
    at: "2026-12-12T09:40:52Z",
    level: "info",
    module: "accounts",
    text: "Signed in with a passkey",
    account: "demo-anna",
    request: "q-7f2c",
  },
  {
    nr: 409,
    at: "2026-12-12T09:40:31Z",
    level: "warn",
    module: "database",
    text: "Slow query",
    details: { table: "rooms", ms: 812 },
  },
  {
    nr: 408,
    at: "2026-12-12T09:39:58Z",
    level: "info",
    module: "automations",
    text: "Evening lights ran",
    details: { rule: "evening-lights", lights: 4 },
  },
  {
    nr: 407,
    at: "2026-12-12T09:39:12Z",
    level: "debug",
    module: "http",
    text: "PUT /api/rooms/:id",
    account: "demo-ben",
    request: "q-7e91",
    details: { status: 200, ms: 38 },
  },
  {
    nr: 406,
    at: "2026-12-12T09:38:40Z",
    level: "info",
    module: "backup",
    text: "Backup done",
    details: { files: 1284, size: "212 MB" },
  },
  {
    nr: 405,
    at: "2026-12-12T09:38:02Z",
    level: "debug",
    module: "events",
    text: "Motion in the hallway",
    account: "package:demo-sensors",
  },
];

export const DEMO_LOG_ANSWER: LogAnswer = {
  entries: DEMO_LOG,
  last: 412,
  kept: 412,
  debug: {
    on: true,
    until: "2026-12-13T09:12:00Z",
    base: "info",
    source: "workbench",
    variableEnded: null,
    by: "demo-admin",
  },
  modules: BASE_MODULES,
  perModule: {
    packages: 61,
    http: 240,
    accounts: 18,
    database: 9,
    automations: 31,
    backup: 2,
    events: 51,
  },
  accounts: ["demo-anna", "demo-ben", "package:demo-sensors", "package:demo-weather"],
};

export const DEMO_LOG_NAMES: Readonly<Record<string, string>> = {
  "demo-anna": "Anna Beispiel",
  "demo-ben": "Ben Muster",
  "demo-admin": "Verwaltung",
  "package:demo-weather": "Demo-Wetter (Paket)",
  "package:demo-sensors": "Demo-Sensoren (Paket)",
};
