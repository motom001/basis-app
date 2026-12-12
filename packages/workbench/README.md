# @basis-app/workbench

The Workbench of Ablago, DomusVox, laserlog and CustosHome: one admin area that looks and behaves the same in every app. Moved from Ablago's Workbench (ADR 0002).

![Workbench with three columns](../../docs/screenshots/workbench/desktop-de.png)

## Areas

Every page is an **area**. Its path under `/workbench` is also its id and the id of the right to manage it.

```ts
import { createAreaList } from "@basis-app/workbench";

export const areas = createAreaList({
  groups: ["build", "home", "accounts", "data", "settings", "maintenance"], // "home" is the app's own
  areas: [
    { path: "rooms", group: "home", middle: true, counter: "rooms", easierOnDesk: true },
    { path: "backup", group: "data", onTheGo: 1, help: "backup" },
  ],
  moved: { restore: "backup" },
});
areas.add({ path: "heating", group: "home" }); // a package adds an area at run time
```

| Field          | What it does                                                                               |
| -------------- | ------------------------------------------------------------------------------------------ |
| `group`        | default groups: `build`, `accounts`, `data`, `settings`, `maintenance`; apps add their own |
| `from`         | level from which the area shows (default levels `start`, `household`, `business`, `all`)   |
| `middle`       | a list in the middle (three columns); without it two columns                               |
| `counter`      | name of the count beside the area (server: `counters`)                                     |
| `alsoWith`     | further areas whose right opens this page too                                              |
| `help`         | key of the area's page in the manual                                                       |
| `onTheGo`      | position among the areas "for on the go" on the phone                                      |
| `easierOnDesk` | the phone shows a quiet "Easier on a computer or tablet."                                  |

Texts come from the `Texts` port: `createTexts(language, dictionaries)`. The Workbench brings German and English for its own words; the app adds `workbench.area.<path>.name`, `.short`, `.when`, `.also` (former names, `|`-separated) and `workbench.group.<id>`. Fallback: the person's language, then English, then German.

## In the browser

```tsx
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/workbench/workbench.css";
import { Workbench, fetchFrame, parseLocation, useFrame } from "@basis-app/workbench";

const frame = useFrame(fetchFrame()); // rights and counts in one request
<Workbench
  areas={areas}
  texts={texts}
  location={parseLocation(areas, location.pathname, location.search)}
  frame={frame}
  content={(area, id) => ({ list: <Rooms />, page: id ? <Room id={id} /> : undefined })}
/>;
```

- Left the `SideNav` of `@basis-app/ui`: overview on top, groups, a count beside each area (grey amounts, also 0; yellow notices), search over names, "when" and former names.
- Only areas the person may manage show; another area's page says so instead of its content.
- Counts appear at once; a page calls `useWorkbench().setCount(area, n)` or `reloadCounts()` after adding or removing.
- Up to 767 px one column at a time, like a phone's settings: the areas (`/workbench?areas`, "for on the go" first) → list or page → entry, with the way back above (`PhoneHead`).
- `PageHead`: over-line, title with "?" into the manual, lead folded to one line on the phone.
- Forms end with `SaveBar` from `@basis-app/ui`.

## On the server

```ts
import {
  createWorkbenchServer,
  rule,
  EVERYONE,
  FULL_ADMIN,
  unboundRoutes,
} from "@basis-app/workbench/server";

const workbench = createWorkbenchServer({
  areas,
  rights, // port: managedAreas(request) → string[] | null (full admin) | false
  counters: { rooms: () => store.rooms.list() },
  rules: [
    rule("*", "/api/workbench/rooms*", "rooms"),
    rule("PUT", "/api/workbench/settings", FULL_ADMIN),
  ],
});

// in the router
const own = await workbench.handle(request); // GET /api/workbench/frame and /counts
if (own) return own;
const refused = await workbench.guard(request); // 401 / 403 for the app's own routes
if (refused) return refused;
```

Every Workbench route is bound to an area; a route without one is open only to full admins. In the app's tests, `unboundRoutes(workbench.rules, router.routes)` must be empty, `areasWithoutRoute` and `unknownAreasInRules` catch forgotten routes and typos.

| Phone: areas                                                               | Phone: an entry                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Areas on the phone](../../docs/screenshots/workbench/phone-areas-de.png) | ![Entry on the phone](../../docs/screenshots/workbench/phone-page-de.png) |

## System health (#65)

Load (CPU, memory, network from cgroup v2 / v1 and `/proc`, one sample a minute, the last hour in memory), storage per folder with a warning threshold and a limit, the queues running in the background and, when the store can measure it, slow queries. What cannot be measured says so; nothing is guessed.

```ts
import {
  createHealthServer,
  createLoadSampler,
  createStorageWatch,
  createWorkerBoard,
} from "@basis-app/workbench/server";

const load = createLoadSampler({ runner: () => packageRunner.pid ?? null });
load.start();
const workers = createWorkerBoard(); // workers.queue("export", { name: "Export", limit: 2 }).run(work)
const health = createHealthServer({
  load,
  storage: createStorageWatch({ folders: [{ id: "data", path: "/data" }], store: store.settings }),
  workers: workers.list,
  queries: store.slowQueries, // optional; without it the section is hidden
});
// rules: [...health.rules], overview: [health.overview], and `health.handle(request)` behind the guard
```

In the browser `<HealthPage texts={texts} />` with `@basis-app/workbench/health.css`.

| Desktop                                                          | Phone                                                                               |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![System health](../../docs/screenshots/workbench/health-de.png) | ![System health on the phone](../../docs/screenshots/workbench/health-phone-en.png) |
