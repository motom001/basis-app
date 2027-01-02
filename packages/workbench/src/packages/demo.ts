/**
 * Made-up packages of the demo house, for tests, screenshots and the README: no real data. The
 * catalogues live under `.invalid`, the publishers are made up.
 */
import type {
  CataloguePackage,
  FetchedCatalogue,
  HistoryEntry,
  InstallPlan,
  InstalledPackage,
  PackageItemAnswer,
  InstancesAnswer,
  LookupResult,
  PackageUsage,
  TestResult,
  PackageSettings,
  AddressCertificate,
  CertificateUse,
  TrustedCertificate,
  TrustedCertificateEntry,
  PackagesAnswer,
  RemovePlan,
  RunResult,
  Source,
  UpdateSearch,
} from "./packages.js";
import type { OverviewSuggestion } from "../overview.js";

export const DEMO_CATALOGUE_URL = "https://packages.demo.invalid/catalogue.json";
export const DEMO_OWN_CATALOGUE_URL = "https://garden-club.demo.invalid/catalogue.json";
const PUBLISHER = "invalid.demo";
const SHA = "a1".repeat(32);

const at = (day: number, hour = 9) =>
  `2026-12-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`;

const installed = (
  p: Partial<InstalledPackage> & Pick<InstalledPackage, "id" | "name" | "version">,
): InstalledPackage => ({
  origin: { kind: "catalogue", url: DEMO_CATALOGUE_URL },
  publisher: PUBLISHER,
  publisherChecked: true,
  sha256: SHA,
  installed: at(1),
  updated: at(1),
  by: "demo-anna",
  dependencies: {},
  code: null,
  replaces: [],
  chosen: true,
  ...p,
});

export const DEMO_INSTALLED: readonly InstalledPackage[] = [
  installed({
    id: "weather",
    name: "Weather forecast",
    de: { name: "Wettervorhersage", description: "Die Vorhersage für den Ort des Hauses." },
    version: "1.2.0",
    installed: at(2),
    updated: at(9),
    code: {
      module: "code/weather.wasm",
      events: ["day.started"],
      actions: true,
      rights: ["notices.write"],
      network: ["https://weather.demo.invalid/api/"],
      addresses: [],
      settings: [
        {
          key: "place",
          name: "Place",
          nameDe: "Ort",
          type: "text",
          required: true,
          help: "Town or postcode of the house.",
          helpDe: "Ort oder Postleitzahl des Hauses.",
          example: "Musterstadt",
        },
        {
          key: "unit",
          name: "Unit",
          nameDe: "Einheit",
          type: "choice",
          required: true,
          default: "c",
          options: [
            { value: "c", label: "°C" },
            { value: "f", label: "°F" },
          ],
        },
        {
          key: "days",
          name: "Days ahead",
          nameDe: "Tage voraus",
          type: "number",
          min: 1,
          max: 7,
          step: 1,
          default: 3,
        },
        {
          key: "frost",
          name: "Warn of frost",
          nameDe: "Vor Frost warnen",
          type: "yesno",
          default: true,
        },
        {
          key: "station",
          name: "Weather station at home",
          nameDe: "Wetterstation im Haus",
          type: "address",
          help: "Optional: its own readings instead of the forecast.",
          helpDe: "Optional: ihre eigenen Messwerte statt der Vorhersage.",
          example: "https://station.example",
        },
        {
          key: "sensors",
          name: "Networks of the sensors",
          nameDe: "Netze der Sensoren",
          type: "ranges",
          help: "Private ranges in which the package looks for sensors.",
          helpDe: "Private Adressbereiche, in denen das Paket nach Sensoren sucht.",
          example: "192.168.1.0/24",
        },
        {
          key: "warnings",
          name: "Places to warn for",
          nameDe: "Orte mit Warnungen",
          type: "multiline",
          lookup: true,
          lookupAll: "All places of the weather service",
          lookupAllDe: "Alle Orte des Wetterdienstes",
          help: "One per line: for these places the package also passes on storm warnings.",
          helpDe: "Einer je Zeile: Für diese Orte gibt das Paket auch Unwetterwarnungen weiter.",
        },
        {
          key: "api_key",
          name: "Key of the weather service",
          nameDe: "Schlüssel des Wetterdienstes",
          type: "secret",
          help: "Stored encrypted, never shown again.",
          helpDe: "Wird verschlüsselt gespeichert und nie wieder angezeigt.",
        },
      ],
    },
  }),
  installed({
    id: "rooms_basic",
    name: "Rooms of a flat",
    de: { name: "Räume einer Wohnung", description: "Wohnzimmer, Küche, Bad und Flur." },
    version: "2.0.1",
    chosen: false,
  }),
  installed({
    id: "tours_start",
    name: "First steps",
    de: { name: "Erste Schritte", description: "Rundgänge durch die wichtigsten Seiten." },
    version: "0.4.0",
    installed: at(3),
    updated: at(3),
    dependencies: { rooms_basic: ">=2.0.0" },
  }),
  installed({
    id: "scan_cleanup",
    name: "Clean scans",
    de: {
      name: "Scans aufräumen",
      description: "Entfernt leere Seiten aus eingescannten Briefen.",
    },
    version: "0.3.0",
    installed: at(6),
    updated: at(6),
    code: {
      module: "code/scan_cleanup.wasm",
      events: ["letter.scanned"],
      actions: false,
      rights: ["letters.read"],
      network: [],
      addresses: [],
      test: {
        event: "letter.scanned",
        fileTypes: ["application/pdf", "image/*"],
        help: "Shows which pages of a scan count as blank and would be removed.",
        helpDe: "Zeigt, welche Seiten eines Scans als leer gelten und entfernt würden.",
      },
    },
  }),
  installed({
    id: "plants",
    name: "Plant care",
    de: { name: "Pflanzenpflege", description: "Gießpläne für Zimmerpflanzen." },
    version: "0.9.0",
    origin: { kind: "upload", by: "demo-ben", at: at(5) },
    publisher: "invalid.demo.garden",
    publisherChecked: false,
    by: "demo-ben",
    installed: at(5),
    updated: at(5),
  }),
];

const version = (v: string, extra: Partial<CataloguePackage["versions"][number]> = {}) => ({
  version: v,
  app: ">=0.40.0",
  dependencies: {},
  contents: {},
  samples: 0,
  code: false,
  archive: `archives/${v}.zip`,
  sha256: SHA,
  size: 48_200,
  published: at(1),
  source: "https://example.org/demo/packages",
  readme: "",
  changelog: "",
  ...extra,
});

const AUTHOR = { name: "Demo team", github: "" };

export const DEMO_CATALOGUE_PACKAGES: readonly CataloguePackage[] = [
  {
    id: "weather",
    name: "Weather forecast",
    description: "The forecast for where the house stands.",
    de: { name: "Wettervorhersage", description: "Die Vorhersage für den Ort des Hauses." },
    author: AUTHOR,
    licence: "Apache-2.0",
    current: "1.3.0",
    publisher: PUBLISHER,
    categories: ["outside"],
    versions: [
      version("1.3.0", {
        code: true,
        level: "network",
        size: 312_400,
        published: at(11),
        readme: [
          "# Weather",
          "",
          "Shows the forecast for **today and tomorrow** on the overview.",
          "",
          "## Setting up",
          "",
          "1. Choose the place of the house.",
          "2. Pick the unit for the wind:",
          "",
          "| Setting | What                          |",
          "| ------- | ----------------------------- |",
          "| Place   | town or `latitude, longitude` |",
          "| Wind    | `km/h` or `m/s`               |",
        ].join("\n"),
        changelog: [
          "# Changelog",
          "",
          "## 1.3.0",
          "",
          "- Frost warning for the garden.",
          "",
          "## 1.2.0",
          "",
          "- Wind in *km/h*.",
        ].join("\n"),
        de: {
          readme: [
            "# Wetter",
            "",
            "Zeigt die Vorhersage für **heute und morgen** auf der Übersicht.",
            "",
            "## Einrichten",
            "",
            "1. Den Ort des Hauses wählen.",
            "2. Die Einheit für den Wind wählen:",
            "",
            "| Einstellung | Was                            |",
            "| ----------- | ------------------------------ |",
            "| Ort         | Stadt oder `Breite, Länge`     |",
            "| Wind        | `km/h` oder `m/s`              |",
          ].join("\n"),
          changelog: [
            "# Änderungen",
            "",
            "## 1.3.0",
            "",
            "- Frostwarnung für den Garten.",
            "",
            "## 1.2.0",
            "",
            "- Wind in *km/h*.",
          ].join("\n"),
        },
        contents: { tips: [{ key: "frost", name: "Frost warning" }] },
      }),
      version("1.2.0", { code: true, level: "network", size: 298_000, published: at(4) }),
    ],
  },
  {
    id: "rooms_basic",
    name: "Rooms of a flat",
    description: "Living room, kitchen, bathroom and hall.",
    de: { name: "Räume einer Wohnung", description: "Wohnzimmer, Küche, Bad und Flur." },
    author: AUTHOR,
    licence: "CC0-1.0",
    current: "2.0.1",
    publisher: PUBLISHER,
    categories: ["home"],
    versions: [version("2.0.1")],
  },
  {
    id: "tours_start",
    name: "First steps",
    description: "Tours of the most important pages.",
    de: { name: "Erste Schritte", description: "Rundgänge durch die wichtigsten Seiten." },
    author: AUTHOR,
    licence: "CC-BY-4.0",
    current: "0.5.0",
    publisher: PUBLISHER,
    categories: ["help"],
    versions: [
      version("0.5.0", {
        dependencies: { rooms_basic: ">=2.0.0" },
        contents: { tours: [{ key: "start", name: "Your first minute" }] },
        published: at(10),
      }),
      version("0.4.0", { dependencies: { rooms_basic: ">=2.0.0" } }),
    ],
  },
  {
    id: "heating",
    name: "Heating schedule",
    description: "Warm rooms when you are home, cooler when you are not.",
    de: {
      name: "Heizplan",
      description: "Warme Räume, wenn du zu Hause bist, kühlere, wenn nicht.",
    },
    author: AUTHOR,
    licence: "Apache-2.0",
    current: "1.0.0",
    publisher: PUBLISHER,
    categories: ["home"],
    goesWith: ["weather"],
    versions: [
      version("1.0.0", {
        code: true,
        level: "local",
        size: 184_000,
        dependencies: { rooms_basic: ">=2.0.0" },
        contents: { tours: [{ key: "heating", name: "Set up the heating" }] },
        readme: "Plans the heating per room from the week schedule of the house.",
      }),
    ],
  },
  {
    id: "lang_fr",
    name: "French",
    description: "The app in French, machine-translated.",
    de: { name: "Französisch", description: "Die App auf Französisch, maschinell übersetzt." },
    author: AUTHOR,
    licence: "CC0-1.0",
    current: "0.42.0",
    publisher: PUBLISHER,
    categories: ["language"],
    abbreviation: "FR",
    versions: [version("0.42.0", { contents: { language: [{ key: "fr", name: "Français" }] } })],
  },
];

export const DEMO_CATALOGUES: readonly FetchedCatalogue[] = [
  {
    url: DEMO_CATALOGUE_URL,
    official: true,
    catalogue: {
      format: 1,
      created: at(11),
      source: "https://example.org/demo/packages",
      packages: [...DEMO_CATALOGUE_PACKAGES],
      recommended: ["heating", "rooms_basic"],
    },
    check: { kind: "project", official: true, created: at(11), confirm: false },
    error: null,
  },
  {
    url: DEMO_OWN_CATALOGUE_URL,
    official: false,
    catalogue: null,
    check: null,
    error: "no answer within 10 s",
  },
];

export const DEMO_UPDATES: UpdateSearch = {
  checked: at(12, 8),
  updates: [
    {
      id: "weather",
      name: "Weather forecast",
      installed: "1.2.0",
      available: "1.3.0",
      source: DEMO_CATALOGUE_URL,
    },
    {
      id: "tours_start",
      name: "First steps",
      installed: "0.4.0",
      available: "0.5.0",
      source: DEMO_CATALOGUE_URL,
    },
  ],
  errors: [],
};

export const DEMO_PACKAGES: PackagesAnswer = {
  installed: DEMO_INSTALLED,
  updates: null,
  settings: { daily: false },
  states: [
    {
      id: "weather",
      name: "Weather forecast",
      version: "1.2.0",
      loaded: true,
      error: null,
      account: { id: "package:weather", name: "Weather forecast (package)" },
      events: ["day.started"],
      calls: 41,
      failures: 1,
      lastCall: at(12, 7),
    },
  ],
  canUpdate: true,
  canRun: true,
};

export const DEMO_HISTORY: readonly HistoryEntry[] = [
  {
    at: at(9),
    id: "weather",
    name: "Weather forecast",
    action: "updated",
    from: "1.1.0",
    to: "1.2.0",
    by: "demo-anna",
  },
  {
    at: at(5),
    id: "plants",
    name: "Plant care",
    action: "installed",
    from: null,
    to: "0.9.0",
    by: "demo-ben",
  },
  {
    at: at(3),
    id: "tours_start",
    name: "First steps",
    action: "installed",
    from: null,
    to: "0.4.0",
    by: "demo-anna",
  },
];

export const DEMO_ITEM: PackageItemAnswer = {
  installed: DEMO_INSTALLED[0] ?? null,
  // As installed (#331): the guide "Help?" on its connection page comes from here.
  readme: {
    readme: DEMO_CATALOGUE_PACKAGES[0]?.versions[0]?.readme ?? "",
    de: DEMO_CATALOGUE_PACKAGES[0]?.versions[0]?.de?.readme ?? "",
  },
  history: DEMO_HISTORY.filter((h) => h.id === "weather"),
  state: {
    ...(DEMO_PACKAGES.states[0] as PackagesAnswer["states"][number]),
    history: [
      {
        at: at(11, 6),
        kind: "call",
        call: "event",
        name: "day.started",
        text: "event ok in 820 ms",
        ok: true,
        ms: 820,
        memoryMB: 12.4,
      },
      {
        at: at(12, 6),
        kind: "call",
        call: "event",
        name: "day.started",
        text: "event ok in 760 ms",
        ok: true,
        ms: 760,
        memoryMB: 12.1,
      },
      { at: at(12, 6), kind: "log", text: "forecast for today stored", level: 1 },
      { at: at(12, 7), kind: "log", text: "weather service did not answer in time", level: 2 },
      {
        at: at(12, 7),
        kind: "call",
        call: "action",
        name: "refresh",
        text: "action failed: time limit of 120 s reached in 120000 ms",
        ok: false,
        ms: 120_000,
        memoryMB: 14.8,
        limit: "time",
        error: "time limit of 120 s reached",
        item: "room-kitchen",
      },
    ],
  },
  data: [
    { key: "today", size: 64, preview: '{"high":4,"low":-2,"sky":"cloudy"}' },
    { key: "icon-cache", size: 18_340, preview: null },
  ],
};

export const DEMO_USAGE: PackageUsage = {
  days: 7,
  calls: 41,
  perDay: 5.9,
  failures: 1,
  msMean: 910,
  msMax: 120_000,
  memoryMaxMB: 14.8,
  limitTime: 1,
  limitMemory: 0,
  limits: { memoryMB: 256, seconds: 120, parallel: 2 },
  events: { delivered: 40, open: 0 },
};

/** What a test of "Clean scans" on a made-up three-page scan gives (#178). */
export const DEMO_TEST_RESULT: TestResult = {
  ok: true,
  ms: 1_340,
  memoryMB: 38.2,
  error: null,
  lines: ["3 pages read", "page 2: 99.6 % white, below the threshold"],
  notes: [
    { page: 1, text: "kept, text found" },
    { page: 2, text: "blank, would be removed" },
    { page: 3, text: "kept, text found" },
  ],
  files: [
    {
      name: "scan-cleaned.pdf",
      type: "application/pdf",
      data: "JVBERi0xLjQKMSAwIG9iajw8L1R5cGUvQ2F0YWxvZy9QYWdlcyAyIDAgUj4+ZW5kb2JqCjIgMCBvYmo8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PmVuZG9iagozIDAgb2JqPDwvVHlwZS9QYWdlL1BhcmVudCAyIDAgUi9NZWRpYUJveFswIDAgNTk1IDg0Ml0+PmVuZG9iagp0cmFpbGVyPDwvUm9vdCAxIDAgUj4+CiUlRU9GCg==",
    },
  ],
};

/** The settings of the weather forecast (#176): the key is stored, so only "set" shows. */
export const DEMO_SETTINGS: PackageSettings = {
  fields: DEMO_INSTALLED[0]?.code?.settings ?? [],
  values: {
    place: "Musterstadt",
    unit: "c",
    days: 3,
    frost: true,
    station: "https://station.example",
    sensors: "192.168.10.0/24, 192.168.21.0/24",
    warnings: "Musterstadt\nAlt-Musterdorf",
  },
  secretsSet: ["api_key"],
  saved: at(9, 10),
  by: "demo-anna",
  pins: {},
  // Networks the app knows (#403), made up.
  networks: [
    { range: "192.168.10.0/24", label: "Home network", labelDe: "Heimnetz" },
    { range: "192.168.21.0/24", label: "Network package: IoT", labelDe: "Netzwerkpaket: IoT" },
    { range: "192.168.30.0/24", label: "Network package: guests", labelDe: "Netzwerkpaket: Gäste" },
    { range: "172.18.0.0/16", label: "Docker", labelDe: "Docker" },
  ],
};

/** What the demo weather service knows (#805), made up. */
export const DEMO_LOOKUP: LookupResult = {
  ok: true,
  columns: [
    { name: "Place", nameDe: "Ort" },
    { name: "Region", nameDe: "Region", filter: true },
    { name: "Location", nameDe: "Lage", tags: true },
  ],
  entries: [
    {
      value: "Beispielhausen",
      note: "coast",
      noteDe: "Küste",
      cells: ["Beispielhausen", "North coast", "coast"],
      cellsDe: ["Beispielhausen", "Nordküste", "Küste"],
    },
    {
      value: "Musterdorf",
      note: "inland",
      noteDe: "Binnenland",
      cells: ["Musterdorf", "Midlands", "inland"],
      cellsDe: ["Musterdorf", "Mittelland", "Binnenland"],
    },
    {
      value: "Musterstadt",
      note: "inland, your place",
      noteDe: "Binnenland, dein Ort",
      cells: ["Musterstadt", "Midlands", "inland, your place"],
      cellsDe: ["Musterstadt", "Mittelland", "Binnenland, dein Ort"],
    },
    {
      value: "Neu-Musterstadt",
      note: "inland",
      noteDe: "Binnenland",
      cells: ["Neu-Musterstadt", "Midlands", "inland"],
      cellsDe: ["Neu-Musterstadt", "Mittelland", "Binnenland"],
    },
    {
      value: "Probeberg",
      note: "mountains",
      noteDe: "Berge",
      cells: ["Probeberg", "Highlands", "mountains"],
      cellsDe: ["Probeberg", "Bergland", "Berge"],
    },
    {
      value: "Testlingen",
      note: "mountains",
      noteDe: "Berge",
      cells: ["Testlingen", "Highlands", "mountains"],
      cellsDe: ["Testlingen", "Bergland", "Berge"],
    },
    {
      value: "Musterhafen",
      note: "coast",
      noteDe: "Küste",
      cells: ["Musterhafen", "North coast", "coast"],
      cellsDe: ["Musterhafen", "Nordküste", "Küste"],
    },
    {
      value: "Beispielau",
      note: "inland",
      noteDe: "Binnenland",
      cells: ["Beispielau", "Midlands", "inland"],
      cellsDe: ["Beispielau", "Mittelland", "Binnenland"],
    },
  ],
  max: 5,
  hint: "Only places with a weather station stand here.",
  hintDe: "Hier stehen nur Orte mit einer Wetterstation.",
};

/** A made-up self-signed certificate of the demo weather station (#193). */
export const DEMO_CERTIFICATE: AddressCertificate = {
  address: "https://station.example",
  fingerprint: Array.from({ length: 32 }, (_, i) =>
    ((i * 37 + 11) % 256).toString(16).padStart(2, "0"),
  )
    .join(":")
    .toUpperCase(),
  subject: "CN=station.example",
  issuer: "CN=station.example",
  validFrom: "2026-01-01T00:00:00.000Z",
  validTo: "2036-01-01T00:00:00.000Z",
  selfSigned: true,
  trusted: false,
  names: ["station.example"],
  pinned: null,
  matches: false,
  listed: false,
  covers: true,
};

const demoFingerprint = (seed: number) =>
  Array.from({ length: 32 }, (_, i) => ((i * seed + 29) % 256).toString(16).padStart(2, "0"))
    .join(":")
    .toUpperCase();

/**
 * A made-up wildcard certificate for the demo home domain (#277): trusted once, it counts for both wallboxes,
 * since both addresses lie under `home.example`.
 */
export const DEMO_WILDCARD: TrustedCertificate = {
  fingerprint: demoFingerprint(53),
  subject: "CN=*.home.example",
  issuer: "CN=Demo Home CA, O=Demo",
  names: ["*.home.example", "home.example"],
  validFrom: "2026-11-01T00:00:00.000Z",
  validTo: "2027-05-01T00:00:00.000Z",
  selfSigned: false,
  at: at(4, 11),
  by: "demo-anna",
};

export const DEMO_PLAN: InstallPlan = {
  id: "plan-demo-1",
  kind: "install",
  created: at(12, 10),
  by: "demo-anna",
  size: 496_400,
  problems: [],
  confirm: { origin: [], rights: ["heating"], publisher: [] },
  items: [
    {
      id: "heating",
      name: "Heating schedule",
      de: {
        name: "Heizplan",
        description: "Warme Räume, wenn du zu Hause bist, kühlere, wenn nicht.",
      },
      description: "Warm rooms when you are home, cooler when you are not.",
      version: "1.0.0",
      installed: null,
      action: "install",
      chosen: true,
      origin: { kind: "catalogue", url: DEMO_CATALOGUE_URL },
      check: { kind: "project", official: true, confirm: false },
      publisher: PUBLISHER,
      publisherChecked: true,
      confirmPublisher: false,
      size: 184_000,
      sha256: SHA,
      licence: "Apache-2.0",
      author: AUTHOR,
      dependencies: [{ id: "rooms_basic", range: ">=2.0.0", installed: "2.0.1" }],
      contents: [
        { kind: "tours", label: "Tours", added: ["Set up the heating"], changed: [], removed: [] },
      ],
      code: {
        level: "network",
        confirm: true,
        rights: [
          { kind: "right", key: "rooms.read", text: "Read the rooms", new: true },
          {
            kind: "event",
            key: "presence.changed",
            text: "Reacts when someone comes or goes",
            new: true,
          },
          {
            kind: "address",
            key: "controller",
            text: "Reaches the address you enter in the setting “Heating controller”",
            name: "Heating controller",
            nameDe: "Heizungssteuerung",
            new: true,
          },
          ...(
            [
              ["rooms.temperatures", "Room temperatures", "Raumtemperaturen", "read", null],
              ["heating.schedule", "Heating schedule", "Heizplan", "read", null],
              ["heating.boost", "Heat one room now", "Einen Raum jetzt heizen", "write", null],
              // Says who is at home: locked for AI assistants until allowed (#344).
              ["rooms.presence", "Who is at home", "Wer zu Hause ist", "read", "none"],
            ] as const
          ).map(([key, name, nameDe, tool, assistant]) => ({
            kind: "tool" as const,
            key,
            text: `Tool for AI assistants: ${name}`,
            name,
            nameDe,
            tool,
            ...(assistant ? { assistant } : {}),
            new: true,
          })),
        ],
      },
      readme: "",
      changelog: "",
      notes: [],
    },
    {
      id: "weather",
      name: "Weather forecast",
      de: { name: "Wettervorhersage", description: "Die Vorhersage für den Ort des Hauses." },
      description: "The forecast for where the house stands.",
      version: "1.3.0",
      installed: "1.2.0",
      action: "update",
      chosen: true,
      origin: { kind: "catalogue", url: DEMO_CATALOGUE_URL },
      check: { kind: "project", official: true, confirm: false },
      publisher: PUBLISHER,
      publisherChecked: true,
      confirmPublisher: false,
      size: 312_400,
      sha256: SHA,
      licence: "Apache-2.0",
      author: AUTHOR,
      dependencies: [],
      contents: [
        { kind: "tips", label: "Tips", added: ["Frost warning"], changed: [], removed: [] },
      ],
      code: {
        level: "network",
        confirm: false,
        rights: [
          {
            kind: "network",
            key: "https://weather.demo.invalid/api/",
            text: "Reaches on the internet: https://weather.demo.invalid/api/",
            new: false,
          },
        ],
      },
      readme: "",
      changelog: "",
      notes: ["The new version brings a tip of the day."],
      missingLanguages: ["fr"],
    },
  ],
};

export const DEMO_REMOVE_PLAN: RemovePlan = {
  id: "plan-demo-2",
  kind: "remove",
  created: at(12, 10),
  by: "demo-anna",
  problems: [],
  items: [
    {
      id: "plants",
      name: "Plant care",
      version: "0.9.0",
      code: false,
      dependents: [],
      contents: [{ kind: "tips", label: "Tips", removed: ["Water on Sundays"], kept: [] }],
    },
  ],
};

export const DEMO_RESULT: RunResult = {
  packages: [
    { id: "heating", name: "Heating schedule", ok: true, version: "1.0.0" },
    {
      id: "weather",
      name: "Weather forecast",
      ok: false,
      message: "The archive does not match its checksum.",
    },
  ],
};

export const DEMO_SOURCES: readonly Source[] = [
  { url: DEMO_CATALOGUE_URL, official: true, active: true },
  {
    url: DEMO_OWN_CATALOGUE_URL,
    official: false,
    active: true,
    by: "demo-anna",
    at: at(6),
    fingerprint: "SHA256:demo-1f2e3d4c",
    locked: null,
  },
];

/** A made-up wallbox package with several instances (ADR 0004), for the connections pages. */
export const DEMO_WALLBOX_FIELDS: PackageSettings["fields"] = [
  {
    key: "address",
    name: "Address",
    nameDe: "Adresse",
    type: "address",
    required: true,
    example: "http://192.0.2.10",
  },
  { key: "user", name: "User", nameDe: "Benutzer", type: "text" },
  {
    key: "password",
    name: "Password",
    nameDe: "Passwort",
    type: "secret",
    help: "The password of the wallbox's web page.",
    helpDe: "Das Passwort der Weboberfläche der Wallbox.",
    link: "{address}/settings/access",
  },
];

export const DEMO_CONNECTIONS: InstancesAnswer = {
  packages: [
    {
      id: "wallbox",
      name: "Demo wallbox",
      de: { name: "Demo-Wallbox", description: "Zustand und Ladevorgänge der Wallboxen." },
      many: true,
      needsSettings: true,
      instances: [
        {
          id: "garage",
          name: "Garage",
          created: at(3),
          by: "demo-anna",
          state: { kind: "ok", reason: "ok", at: at(12, 9) },
        },
        {
          id: "carport",
          name: "Carport",
          created: at(8),
          by: "demo-anna",
          state: {
            kind: "failed",
            reason: "failed",
            at: at(12, 9),
            error: "https://carport.home.example did not answer within 3 s",
          },
        },
      ],
    },
    {
      // One connection only: its settings are those on the package page.
      id: "weather",
      name: "Weather forecast",
      de: { name: "Wettervorhersage", description: "Die Vorhersage für den Ort des Hauses." },
      many: false,
      instances: [
        {
          id: "default",
          name: "Wettervorhersage",
          created: at(1),
          by: "demo-anna",
          state: { kind: "todo", reason: "untested" },
        },
      ],
    },
  ],
};

const DEMO_WALLBOX_VALUES: Record<string, PackageSettings["values"]> = {
  garage: { address: "https://garage.home.example", user: "admin" },
  carport: { address: "https://carport.home.example", user: "admin" },
};

/** The calls of the demo wallbox, with their instance (ADR 0004). */
export const DEMO_WALLBOX_ITEM: PackageItemAnswer = {
  installed: null,
  history: [],
  state: {
    id: "wallbox",
    name: "Demo wallbox",
    version: "0.3.0",
    loaded: true,
    error: null,
    account: { id: "package:wallbox", name: "Demo wallbox (package)" },
    events: [],
    calls: 4,
    failures: 1,
    lastCall: at(12, 17),
    history: [
      {
        at: at(12, 16),
        kind: "call",
        call: "action",
        name: "tool",
        ok: true,
        ms: 84,
        text: "action ok in 84 ms",
        instance: "garage",
      },
      {
        at: at(12, 16),
        kind: "call",
        call: "action",
        name: "tool",
        ok: false,
        ms: 120,
        text: "action failed: sign-in failed in 120 ms",
        error: "sign-in failed",
        instance: "carport",
      },
      {
        at: at(12, 17),
        kind: "call",
        call: "action",
        name: "tool",
        ok: true,
        ms: 77,
        text: "action ok in 77 ms",
        instance: "garage",
      },
    ],
  },
  data: [],
};

/**
 * A made-up server for tests and screenshots: answers the routes of `createPackagesServer` with
 * the demo data. `calls` lists what was asked.
 */
export function demoPackagesFetcher(calls: string[] = []): typeof fetch {
  let demoSettings = DEMO_SETTINGS;
  let connections = DEMO_CONNECTIONS;
  const wallboxValues = { ...DEMO_WALLBOX_VALUES };
  const secretSet = new Set(["garage", "carport"]);
  let wildcardTrusted = true;
  const wallboxUses = (): CertificateUse[] =>
    connections.packages[0]!.instances.flatMap((i) => {
      const address = wallboxValues[i.id]?.address;
      return typeof address === "string" && address.endsWith(".home.example")
        ? [
            {
              package: "wallbox",
              name: "Demo wallbox",
              de: { name: "Demo-Wallbox" },
              instance: i.id,
              instanceName: i.name,
              setting: "address",
              address,
              pinned: i.id === "garage",
            },
          ]
        : [];
    });
  const trustedList = (): TrustedCertificateEntry[] => [
    ...(wildcardTrusted
      ? [{ ...DEMO_WILDCARD, listed: true as const, usedBy: wallboxUses() }]
      : []),
    ...(demoSettings.pins.station
      ? [
          {
            fingerprint: DEMO_CERTIFICATE.fingerprint,
            subject: DEMO_CERTIFICATE.subject,
            issuer: DEMO_CERTIFICATE.issuer,
            names: DEMO_CERTIFICATE.names ?? [],
            validFrom: DEMO_CERTIFICATE.validFrom,
            validTo: DEMO_CERTIFICATE.validTo,
            selfSigned: true,
            at: at(12, 9),
            by: "demo-anna",
            listed: true as const,
            usedBy: [
              {
                package: "weather",
                name: "Weather",
                de: { name: "Wetter" },
                instance: "default",
                instanceName: "Wetter",
                setting: "station",
                address: DEMO_CERTIFICATE.address,
                pinned: true,
              },
            ],
          },
        ]
      : []),
  ];
  const answer = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  return async (input, init) => {
    const url = new URL(String(input), "https://demo.invalid");
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url.pathname}${url.search}`);
    const rest = url.pathname.replace(/^.*\/packages/u, "");
    if (rest === "") return answer(DEMO_PACKAGES);
    if (rest === "/catalogues")
      return answer({
        catalogues: DEMO_CATALOGUES,
        fetched: at(12, 10),
        updates: DEMO_UPDATES.updates,
      });
    if (rest === "/updates/search") return answer(DEMO_UPDATES);
    if (rest === "/updates/daily") return answer({ daily: true });
    if (rest === "/sources") return answer(DEMO_SOURCES);
    if (rest === "/history") return answer(DEMO_HISTORY);
    if (rest === "/certificates") return answer(trustedList());
    const untrust = /^\/certificates\/([0-9A-Fa-f]+)$/u.exec(rest);
    if (untrust && method === "DELETE") {
      const fp = untrust[1]!.toUpperCase();
      if (fp === DEMO_WILDCARD.fingerprint.replace(/:/g, "")) wildcardTrusted = false;
      if (fp === DEMO_CERTIFICATE.fingerprint.replace(/:/g, ""))
        demoSettings = { ...demoSettings, pins: {} };
      return answer(trustedList());
    }
    if (rest === "/plan") {
      const body = JSON.parse(String(init?.body || "{}")) as { kind?: string };
      return answer(body.kind === "remove" ? DEMO_REMOVE_PLAN : DEMO_PLAN);
    }
    if (rest === "/plan/upload") return answer({ error: "This file is not a package." }, 422);
    if (rest === "/run") return answer(DEMO_RESULT);
    if (rest === "/item/weather/usage") {
      const days = Number(url.searchParams.get("days") ?? 7);
      return answer(
        days === 7
          ? DEMO_USAGE
          : {
              ...DEMO_USAGE,
              days,
              calls: days === 1 ? 6 : 171,
              perDay: days === 1 ? 6 : 5.7,
              failures: days === 1 ? 1 : 3,
            },
      );
    }
    if (rest === "/item/weather/settings/certificate/station") {
      if (method === "GET") {
        const pinned = demoSettings.pins.station ?? null;
        return answer({
          ...DEMO_CERTIFICATE,
          pinned,
          matches: pinned === DEMO_CERTIFICATE.fingerprint,
          listed: pinned === DEMO_CERTIFICATE.fingerprint,
        });
      }
      const fingerprint =
        method === "PUT"
          ? (JSON.parse(String(init?.body || "{}")) as { fingerprint?: string }).fingerprint
          : undefined;
      demoSettings = { ...demoSettings, pins: fingerprint ? { station: fingerprint } : {} };
      return answer(demoSettings);
    }
    if (rest === "/item/weather/settings") {
      // Removing the only connection forgets its settings (#315).
      if (method === "DELETE")
        demoSettings = {
          ...DEMO_SETTINGS,
          values: {},
          secretsSet: [],
          saved: null,
          by: null,
          pins: {},
        };
      if (method === "PUT") {
        const values =
          (JSON.parse(String(init?.body || "{}")) as { values?: Record<string, unknown> }).values ??
          {};
        if (typeof values.place !== "string" || !values.place.trim())
          return answer(
            {
              error: "Some settings do not fit; see the fields.",
              details: { fields: { place: "Please fill this in." } },
            },
            422,
          );
        const { api_key: key, ...rest } = values;
        demoSettings = {
          ...DEMO_SETTINGS,
          values: rest as PackageSettings["values"],
          pins: rest.station === demoSettings.values.station ? demoSettings.pins : {},
          secretsSet: key || DEMO_SETTINGS.secretsSet.length ? ["api_key"] : [],
          saved: at(12, 11),
          by: "demo-anna",
        };
      }
      return answer(demoSettings);
    }
    if (rest === "/item/weather/settings/lookup/warnings" && method === "POST")
      return answer(DEMO_LOOKUP);
    // "Test connection": the weather answers, the carport wallbox is switched off.
    if (rest === "/item/weather/check" && method === "POST")
      return answer({
        ok: true,
        ms: 140,
        tool: "forecast",
        input: {},
        answer: "Musterstadt, 3 days: 4 °C / −2 °C cloudy, 6 °C / 1 °C rain, 5 °C / 0 °C sun.",
        log: ["asked the station for 3 days"],
        net: [{ method: "GET", host: "weather.demo.invalid", status: 200, count: 1 }],
      });
    const check = /^\/item\/wallbox\/instances\/([a-z][a-z0-9_]*)\/check$/u.exec(rest);
    if (check && method === "POST")
      return answer(
        check[1] === "carport"
          ? {
              ok: false,
              ms: 3000,
              tool: "status",
              error: "https://carport.home.example did not answer within 3 s",
            }
          : { ok: true, ms: 95, tool: "status" },
      );
    // The one connection of a package that allows only one (#408): its Connections tab lists it like the wallbox's.
    const one = /^\/item\/([a-z][a-z0-9_]*)\/instances$/u.exec(rest);
    const single = one && connections.packages.find((p) => p.id === one[1] && !p.many);
    if (single && method === "GET") return answer(single.instances);
    if (rest.startsWith("/item/weather")) return answer(DEMO_ITEM);
    // Several instances (ADR 0004): the demo wallbox.
    if (rest === "/instances") return answer(connections);
    const wbCert =
      /^\/item\/wallbox\/instances\/([a-z][a-z0-9_]*)\/settings\/certificate\/address$/u.exec(rest);
    if (wbCert) {
      const address = String(wallboxValues[wbCert[1]!]?.address ?? "");
      const covers = address.endsWith(".home.example");
      const pinned = wildcardTrusted && wbCert[1] === "garage" ? DEMO_WILDCARD.fingerprint : null;
      return answer({
        ...DEMO_WILDCARD,
        trusted: false,
        address,
        pinned,
        listed: wildcardTrusted,
        covers,
        matches: wildcardTrusted && covers,
      });
    }
    // Disabling a wallbox for a while and enabling it again (#653).
    const able = /^\/item\/wallbox\/instances\/([a-z][a-z0-9_]*)\/(disable|enable)$/u.exec(rest);
    if (able && method === "POST") {
      const disabled = { at: at(12, 12), by: "demo-anna" };
      connections = {
        packages: connections.packages.map((p) => ({
          ...p,
          instances: p.instances.map((i) => {
            if (p.id !== "wallbox" || i.id !== able[1]) return i;
            const { disabled: _disabled, ...rest } = i;
            return able[2] === "disable"
              ? { ...rest, disabled, state: { kind: "disabled", reason: "disabled", ...disabled } }
              : { ...rest, state: { kind: "ok", reason: "ok", at: at(12, 9) } };
          }),
        })),
      };
      return answer(connections.packages[0]!.instances.find((i) => i.id === able[1]));
    }
    const wb = /^\/item\/wallbox\/instances(?:\/([a-z][a-z0-9_]*)(\/settings)?)?$/u.exec(rest);
    if (wb) {
      const [box] = connections.packages;
      const list = box!.instances;
      const set = (instances: typeof list) => {
        connections = {
          packages: connections.packages.map((p) => (p.id === box!.id ? { ...p, instances } : p)),
        };
      };
      const id = wb[1];
      const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      if (!id && method === "GET") return answer(list);
      if (!id && method === "POST") {
        const name = String(body.name ?? "").trim();
        if (!name)
          return answer({ error: "Give the instance a name of at most 80 characters." }, 422);
        let made =
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/gu, "_")
            .replace(/^_|_$/gu, "") || "instance";
        if (!/^[a-z]/u.test(made)) made = `i_${made}`;
        const base = made;
        for (let k = 2; list.some((i) => i.id === made); k++) made = `${base}_${k}`;
        const instance = {
          id: made,
          name,
          created: at(12, 12),
          by: "demo-anna",
          state: {
            kind: "todo" as const,
            reason: "missing" as const,
            missing: [{ key: "address", name: "Address", nameDe: "Adresse" }],
          },
        };
        set([...list, instance]);
        return answer(instance, 201);
      }
      if (id && !wb[2]) {
        if (method === "DELETE") {
          set(list.filter((i) => i.id !== id));
          return answer(connections.packages[0]!.instances);
        }
        const name = String(body.name ?? "").trim();
        set(list.map((i) => (i.id === id ? { ...i, name } : i)));
        return answer(list.find((i) => i.id === id));
      }
      if (id && wb[2]) {
        if (method === "DELETE") {
          delete wallboxValues[id];
          secretSet.delete(id);
        }
        if (method === "PUT") {
          const { password, ...values } = (body.values ?? {}) as Record<string, unknown>;
          if (typeof values.address !== "string" || !values.address)
            return answer(
              {
                error: "Some settings do not fit; see the fields.",
                details: { fields: { address: "Please fill this in." } },
              },
              422,
            );
          wallboxValues[id] = values as PackageSettings["values"];
          if (password) secretSet.add(id);
        }
        return answer({
          fields: DEMO_WALLBOX_FIELDS,
          values: wallboxValues[id] ?? {},
          secretsSet: secretSet.has(id) ? ["password"] : [],
          saved: wallboxValues[id] ? at(9, 10) : null,
          by: wallboxValues[id] ? "demo-anna" : null,
          pins: id === "garage" && wildcardTrusted ? { address: DEMO_WILDCARD.fingerprint } : {},
        } satisfies PackageSettings);
      }
    }
    if (rest === "/item/wallbox") return answer(DEMO_WALLBOX_ITEM);
    if (rest === "/item/scan_cleanup/test") return answer(DEMO_TEST_RESULT);
    if (rest === "/item/scan_cleanup/usage")
      return answer({
        ...DEMO_USAGE,
        calls: 0,
        perDay: 0,
        failures: 0,
        msMean: null,
        msMax: null,
        memoryMaxMB: null,
        limitTime: 0,
        events: { delivered: 0, open: 0 },
      });
    if (rest === "/item/scan_cleanup")
      return answer({
        installed: DEMO_INSTALLED.find((p) => p.id === "scan_cleanup") ?? null,
        history: [],
        state: {
          id: "scan_cleanup",
          name: "Clean scans",
          version: "0.3.0",
          loaded: true,
          error: null,
          account: { id: "package:scan_cleanup", name: "Clean scans (package)" },
          events: ["letter.scanned"],
          calls: 0,
          failures: 0,
          lastCall: null,
          history: [],
        },
        data: [],
      });
    if (rest.endsWith("/settings"))
      return answer({ fields: [], values: {}, secretsSet: [], saved: null, by: null });
    if (rest.startsWith("/item/"))
      return answer({ installed: null, history: [], state: null, data: [] });
    return answer({ error: "not-found" }, 404);
  };
}

/**
 * The overview's suggestions in the demo house (#311), as `createPackagesServer(…).overview` gives them once the
 * catalogue is fetched: the heating schedule goes well with the installed weather forecast.
 */
export function demoSuggestions(german = false): OverviewSuggestion[] {
  const heating = DEMO_CATALOGUE_PACKAGES.find((p) => p.id === "heating")!;
  return [
    {
      key: "suggest:heating",
      area: "packages",
      entry: heating.id,
      name: heating.name,
      description: heating.description,
      ...(heating.de ? { de: heating.de } : {}),
      because: {
        key: "workbench.overview.suggestion.goes-with",
        values: { names: german ? "Wettervorhersage" : "Weather forecast" },
      },
    },
  ];
}
