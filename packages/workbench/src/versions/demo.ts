/** Made-up versions of the demo app, for tests, screenshots and the README: no real data. */
import type { Component, Comparison, VersionsAnswer } from "./versions.js";

export const DEMO_COMPONENTS_BEFORE: readonly Component[] = [
  { kind: "npm", name: "demo-router", version: "2.3.0", licence: "MIT", level: 1 },
  { kind: "npm", name: "demo-mail", version: "6.9.1", licence: "MIT", level: 1 },
  { kind: "npm", name: "demo-yaml", version: "2.4.0", licence: "ISC", level: 1 },
  { kind: "npm", name: "demo-colours", version: "1.0.0", licence: "MIT", level: 2 },
  { kind: "apk", name: "demo-tools", version: "1.36.1", licence: "GPL-2.0-only", level: 1 },
];

export const DEMO_COMPONENTS: readonly Component[] = [
  { kind: "npm", name: "demo-router", version: "2.4.1", licence: "MIT", level: 1 },
  { kind: "npm", name: "demo-mail", version: "6.9.1", licence: "MIT-0", level: 1 },
  { kind: "npm", name: "demo-yaml", version: "2.4.0", licence: "ISC", level: 1 },
  { kind: "npm", name: "demo-charts", version: "0.8.0", licence: "Apache-2.0", level: 1 },
  { kind: "npm", name: "demo-legacy", version: "0.1.0", licence: "", level: 2 },
  { kind: "apk", name: "demo-tools", version: "1.36.1", licence: "GPL-2.0-only", level: 1 },
];

export const DEMO_VERSIONS: VersionsAnswer = {
  build: {
    name: "Demo House",
    version: "0.42.0",
    built: "2026-12-10T08:15:00Z",
    commit: "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567",
    digests: {
      amd64: "sha256:1111111111111111111111111111111111111111111111111111111111111111",
      arm64: "sha256:2222222222222222222222222222222222222222222222222222222222222222",
    },
    repository: "demo/demo-house",
  },
  runtime: {
    node: "v22.21.0",
    platform: "linux",
    arch: "x64",
    container: true,
    baseImage: "Alpine Linux v3.22",
    timeZone: "Europe/Berlin",
    startedAt: "2026-12-12T06:00:00Z",
  },
  libraries: { "demo-router": "2.4.1", "demo-mail": "6.9.1" },
  packages: [
    { id: "demo.weather", name: "Weather forecast", version: "1.3.0" },
    { id: "demo.rooms-de", name: "Rooms in German", version: "0.9.2" },
  ],
  components: {
    count: 6,
    licences: [
      { licence: "Apache-2.0", count: 1 },
      { licence: "GPL-2.0-only", count: 1 },
      { licence: "ISC", count: 1 },
      { licence: "MIT", count: 1 },
      { licence: "MIT-0", count: 1 },
      { licence: "", count: 1 },
    ],
    changes: {
      licence: [{ name: "demo-mail", kind: "npm", before: "MIT", after: "MIT-0" }],
      added: [
        { kind: "npm", name: "demo-charts", version: "0.8.0", licence: "Apache-2.0", level: 1 },
        { kind: "npm", name: "demo-legacy", version: "0.1.0", licence: "", level: 2 },
      ],
      removed: [{ kind: "npm", name: "demo-colours", version: "1.0.0", licence: "MIT", level: 2 }],
      updated: [{ name: "demo-router", kind: "npm", before: "2.3.0", after: "2.4.1" }],
    },
    previous: "0.41.0",
  },
};

export const DEMO_CHECK: readonly Comparison[] = [
  {
    component: "app",
    label: "Demo House",
    installed: "0.42.0 (0a1b2c3)",
    latest: "0.44.0",
    status: "newer",
    note: {
      key: "workbench.versions.note.releases-between",
      values: { count: 2, version: "0.44.0" },
    },
    source: "https://github.com/demo/demo-house/releases/latest",
    group: "self",
  },
  {
    component: "nodejs",
    label: "Node.js",
    installed: "22.21.0",
    latest: "22.21.1",
    status: "newer",
    note: {
      key: "workbench.versions.note.newest-cycle",
      values: { cycle: "24", latest: "24.11.0" },
    },
    source: "https://endoflife.date/api/nodejs.json",
    group: "app",
  },
  {
    component: "alpine-linux",
    label: "Alpine Linux v3.22",
    installed: "3.22",
    latest: "3.22.2",
    status: "current",
    note: { key: "workbench.versions.note.supported-until", values: { date: "2027-05-01" } },
    source: "https://endoflife.date/api/alpine-linux.json",
    group: "app",
  },
  {
    component: "demo-router",
    label: "demo-router",
    installed: "2.4.1",
    latest: "2.4.1",
    status: "current",
    source: "https://registry.npmjs.org/demo-router/latest",
    group: "app",
  },
];
