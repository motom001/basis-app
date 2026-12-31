/** Made-up versions of the demo app, for tests, screenshots and the README: no real data. */
import { summarise, type Component, type Comparison, type VersionsAnswer } from "./versions.js";

const npm = (
  name: string,
  version: string,
  licence: string,
  level: number,
  requiredBy: readonly string[],
): Component => ({ kind: "npm", name, version, licence, level, requiredBy });

const apk = (
  name: string,
  version: string,
  licence: string,
  level: number,
  origin: string,
  requiredBy: readonly string[],
): Component => ({
  kind: "apk",
  name,
  version,
  licence,
  level,
  origin,
  commit: "3333333333333333333333333333333333333333",
  requiredBy,
});

export const DEMO_COMPONENTS: readonly Component[] = [
  { kind: "app", name: "demo-house", version: "0.42.0", licence: "Apache-2.0", level: 0 },
  npm("demo-router", "2.4.1", "MIT", 1, ["app"]),
  npm("demo-mail", "6.9.1", "MIT-0", 1, ["app"]),
  npm("demo-yaml", "2.4.0", "ISC", 1, ["app"]),
  npm("demo-charts", "0.8.0", "Apache-2.0", 1, ["app"]),
  npm("demo-shapes", "3.10.0", "MIT", 2, ["npm:demo-charts@0.8.0"]),
  npm("demo-legacy", "0.1.0", "", 3, ["npm:demo-shapes@3.10.0", "npm:demo-router@2.4.1"]),
  {
    kind: "bundled",
    name: "demo-uri",
    version: "3.1.0",
    licence: "BSD-3-Clause",
    level: 2,
    source: "in demo-router@2.4.1",
    requiredBy: ["npm:demo-router@2.4.1"],
  },
  {
    kind: "runtime",
    name: "node",
    version: "22.21.0",
    licence: "MIT",
    level: 1,
    requiredBy: ["image"],
  },
  apk("demo-base", "3.22.0-r0", "MIT", 1, "demo-base", ["image"]),
  apk("demo-tools", "1.36.1-r2", "GPL-2.0-only", 2, "demo-tools", ["apk:demo-base@3.22.0-r0"]),
  apk("demo-tools-net", "1.36.1-r2", "GPL-2.0-only", 2, "demo-tools", ["apk:demo-tools@1.36.1-r2"]),
  apk("demo-libc", "1.2.5-r9", "MIT", 2, "demo-libc", [
    "apk:demo-tools@1.36.1-r2",
    "apk:demo-tools-net@1.36.1-r2",
  ]),
];

export const DEMO_COMPONENTS_BEFORE: readonly Component[] = [
  ...DEMO_COMPONENTS.filter((c) => !["demo-charts", "demo-legacy"].includes(c.name)).map((c) =>
    c.name === "demo-router"
      ? { ...c, version: "2.3.0" }
      : c.name === "demo-mail"
        ? { ...c, licence: "MIT" }
        : c,
  ),
  npm("demo-colours", "1.0.0", "MIT", 2, ["npm:demo-yaml@2.4.0"]),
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
  components: summarise(DEMO_COMPONENTS, {
    version: "0.41.0",
    components: DEMO_COMPONENTS_BEFORE,
  }),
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
