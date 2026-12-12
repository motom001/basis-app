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

## Overview

![Overview with cards and notices](../../docs/screenshots/workbench/overview-de.png)

Cards on top, notices below by level (red → yellow → note), each with the way to its area. Every area and every package contributes through one interface, on the server:

```ts
createWorkbenchServer({
  …,
  store: store.settings, // port Store: acceptances are kept per installation
  app: { name: "CustosHome", version: "1.4.0", latestVersion: () => github.latest() },
  overview: [
    {
      area: "backup",
      notices: async () => (old ? [{ key: "backup.old", level: "warn", area: "backup",
        text: { key: "custos.backup.old", values: { days } },
        action: { label: { key: "custos.backup.open" }, href: "/workbench/backup" } }] : []),
      cards: async () => [{ id: "backup", area: "backup", title: { key: "custos.backup" }, value: count }],
    },
  ],
});
```

- A person sees only notices and cards of areas they may manage; the version card everyone. A source that fails becomes a yellow notice instead of breaking the overview.
- "Acknowledge" (with an optional reason) keeps a yellow notice or a note below under "Knowingly accepted", stored with who and when, and can be undone ("Undo", "Show again"). Red notices cannot be accepted. An accepted notice comes back when it gets worse, or when it was fixed and appears again.
- A notice with `done` is a question ("No, thanks") and goes away for good.
- **Reload** checks every card again ("Checking …") and shows the time of the last check; the overview also reloads when the person comes back to the tab.

In the browser: `const overview = useOverview(overviewApi())`, then `<Overview state={overview} texts={texts} />` as the overview's content, and `notices={overview.notices}` on `<Workbench>` for the yellow counts in the navigation.

| Phone                                                                            |
| -------------------------------------------------------------------------------- |
| ![Overview on the phone](../../docs/screenshots/workbench/overview-phone-en.png) |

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

## Versions, updates and components (#67)

Version, build date, commit and image digests with a copyable summary for support (versions only, never passwords or keys); "Check for newer versions" only on button press (the app's releases on GitHub, Node.js and the base image on endoflife.date, libraries on npm); the components of the build (SBOM) with the changes against the previous version, licence changes first, and the list as CSV; installed packages.

```ts
import {
  createVersionsServer,
  installedVersion,
  componentsFromCsv,
} from "@basis-app/workbench/server";

const versions = createVersionsServer({
  build: { name: "Demo House", version, commit, built, digests, repository: "demo/demo-house" },
  libraries: { "demo-router": installedVersion("demo-router") },
  packages: () => packageManager.installed(),
  components: async () => ({
    current: componentsFromCsv(await readFile("/app/components.csv", "utf8")),
  }),
});
```

`checkLicences(components, policy)` checks a build against the project's policy (allowed, standalone only, blocked, exceptions with a reason) and is meant for the app's CI. In the browser `<VersionsPage texts={texts} />` with `@basis-app/workbench/versions.css`.

| Desktop                                                                      | Phone                                                                            |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| ![Versions and components](../../docs/screenshots/workbench/versions-de.png) | ![Versions on the phone](../../docs/screenshots/workbench/versions-phone-en.png) |
