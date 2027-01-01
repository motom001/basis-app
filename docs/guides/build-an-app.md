# Build an app on basis-app

This guide takes you from an empty app to one with the three-column frame, the Workbench, your own areas, the standard areas (log, versions, errors, tours, designs, region, languages), the status banners and, when you need them, accounts. Every step points at the working code of the [showcase](../../examples/showcase/README.md) and at the README of the package that explains the details.

**English** · [Deutsch](build-an-app.de.md)

Try the result first: <https://basis-app.de/showcase/> (runs in your browser, no server) or `docker run --rm -p 8080:8080 ghcr.io/motom001/basis-app-showcase:next`.

All names and data below are made up.

## The idea in three sentences

1. **Packages, not a copy.** Your app depends on `@basis-app/*` and gets fixes through new versions; nothing is copied ([README](../../README.md)).
2. **Ports instead of a framework.** Every server part takes a Web `Request` and returns a `Response`; what it needs from your app (where to store, who may do what, the log) it gets through small interfaces, the ports ([ADR 0002](../adr/0002-workbench-from-ablago.md), section 3). Plain `node:http`, Fastify or a browser tab all work.
3. **The same pages everywhere.** The browser parts are React components (Preact through `preact/compat`); people meet the same Workbench, save bar and connection bar in every app of the family.

| Package                | Use it for                                                                                   | Details                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `@basis-app/ui`        | Design tokens, building blocks, the three-column frame, the connection bar                   | [README](../../packages/ui/README.md)                         |
| `@basis-app/workbench` | The admin area: areas, overview, customise, designs, region, languages, log, versions, tours | [README](../../packages/workbench/README.md)                  |
| `@basis-app/server`    | Accounts, sign-in, OAuth for AI connectors, rights, audit log, backup, maintenance           | [Guide](server.md), [README](../../packages/server/README.md) |
| `@basis-app/packages`  | Packages from signed catalogues, the WebAssembly runner, registry tools                      | [README](../../packages/packages/README.md)                   |

## 0. Start with one command

```sh
npm create @basis-app
```

The starter asks for the app's name, the prefix of its settings (`PANTRY`) and one colour, and writes a running app into a new folder: server with sign-in pages, the setup assistant of the [first start](setup.md), the Workbench with its standard areas, a small work area of its own with made-up notes, My account with passkeys, English and German texts, tests, CI, a Dockerfile with its compose file and the workflow for the image, a [placeholder logo](logo.md), personas, labels and the forms for issues and discussions.

```sh
cd demo-pantry
npm run dev      # http://localhost:3000, open it and set the app up
npm run check    # format, lint, types, tests and build, as in CI
```

![The app the starter writes: its work area with the notes and My account as a window](images/starter.png)

Its README says what is where. Replace the notes (`shared/notes.ts`, `server/notes.ts`, `src/Notes.tsx`) with what your app is about, and go through the [checklist for a new repository](../new-repository.md) on GitHub. Everything the apps share stays in the packages, so nothing in the new app is a copy that needs fixing twice. Options: [`@basis-app/create`](../../packages/create/README.md).

**The steps below explain what the starter has put together,** and what else there is. In an app that exists already, follow them one by one.

## 1. Install

```sh
npm install @basis-app/ui @basis-app/workbench react react-dom
```

Node 22 or later on the server. Versions come in three channels (`next`, `beta`, `latest`; see [CI and releases](ci.md)); `npm install @basis-app/workbench@next` gets the newest build of `main`.

Load the styles once, at the start of your browser code:

```ts
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/workbench/workbench.css";
// one file per standard area you use: log.css, versions.css, errors.css, discover.css, …
```

Showcase: [`src/main.tsx`](../../examples/showcase/src/main.tsx).

## 2. Areas and texts

Every page of the Workbench is an **area**. Its path is also its id and the name of the right to manage it. List them once; the browser and the server read the same list.

```ts
import { createAreaList, standardAreas, TIPS_AREA, TOURS_AREA } from "@basis-app/workbench";

export const areas = createAreaList({
  groups: ["home", "build", "accounts", "settings", "maintenance"], // "home" is your own group
  areas: [
    { path: "rooms", group: "home", middle: true, counter: "rooms", onTheGo: 1 },
    TOURS_AREA,
    TIPS_AREA,
    ...standardAreas({
      users: "shown",
      region: "hidden",
      languages: "hidden",
      designs: "hidden",
      logging: "shown",
      log: "shown",
      errors: "shown",
      "maintenance-mode": "hidden",
      health: "shown",
      versions: "shown",
    }),
  ],
});
```

`standardAreas` brings the areas every app has. Hidden is not gone: the search finds them, and "Customise Workbench" shows them. For them to start hidden, `createWorkbenchServer` gets `defaultLevel: "household"`.

`middle: true` gives the area a list in the middle (three columns); without it the page takes the whole right side. The fields are explained in the [Workbench README](../../packages/workbench/README.md#areas).

Texts come in German and English, always both. The Workbench brings its own words; you add the names of your areas and groups and the texts of your pages:

```ts
import { createTexts } from "@basis-app/workbench";

const MY_TEXTS = {
  en: {
    "workbench.group.home": "Your home",
    "workbench.area.rooms.name": "Rooms",
    "workbench.area.rooms.when": "the rooms of the house",
  },
  de: {
    "workbench.group.home": "Dein Zuhause",
    "workbench.area.rooms.name": "Räume",
    "workbench.area.rooms.when": "die Räume des Hauses",
  },
};
const texts = createTexts("de", MY_TEXTS); // texts.t("workbench.area.rooms.name")
```

Write a test that both languages have the same keys. Showcase: [`areas.ts`](../../examples/showcase/src/app/areas.ts), [`texts.ts`](../../examples/showcase/src/app/texts.ts), [`server.test.ts`](../../examples/showcase/src/browser/server.test.ts).

## 3. The server side

The Workbench's server answers its own routes and guards yours. The order is always the same: the Workbench's routes, the guard, then your routes and the standard parts.

```ts
import {
  createWorkbenchServer,
  createLog,
  createLogServer,
  startLog,
  rule,
} from "@basis-app/workbench/server";

const log = createLog({ app: "My app", folder: `${dataDir}/log`, modules: ["rooms"] });
await startLog({ log, store: myStore }); // keeps the log as an admin chose it
const workbench = createWorkbenchServer({
  areas,
  rights: { managedAreas: async (request) => myAreasOf(request) }, // null = full admin, false = none
  store: myStore, // port Store: get/set JSON, e.g. store.settings of @basis-app/server
  logger: log.module("workbench"),
  app: { name: "My app", version: "1.0.0", repository: "https://github.com/me/my-app" },
  counters: { rooms: async () => (await rooms.list()).length },
  overview: [
    {
      area: "rooms",
      cards: async () => [{ id: "rooms", area: "rooms", title: { key: "my.rooms" }, value: 5 }],
    },
  ],
  rules: [rule("*", "/api/rooms*", "rooms")], // every route of yours belongs to an area
});
const logServer = createLogServer({ log, store: myStore });

export async function handle(request: Request): Promise<Response> {
  const own = await workbench.handle(request); // /api/workbench/frame, /overview, /designs, /api/look …
  if (own) return own;
  const refused = await workbench.guard(request); // 401 / 403 before your code runs
  if (refused) return refused;
  return (await rooms.handle(request)) ?? (await logServer.handle(request)) ?? notFound();
}
```

A counter gives the number beside its area in the navigation (a number or a list: grey). It can also answer `{ todo: n }` for things still to do (bold, hidden at 0) or `{ hint: true }` for something new without a number (a dot, e.g. `newerVersionCounter(version, latestVersion)` beside "Versions"). The overview gets a count of its own with `overviewCount: { counter, area }` in `createAreaList`; `area` is the right a person needs to see it.

- **Rights** decide which areas a person sees and may open; a route without a rule is open to full admins only. In your tests, `unboundRoutes(workbench.rules, routes)` must be empty.
- **Store** keeps settings, acceptances, designs, the region, own tours and tips. `memoryStore()` is enough for tests.
- **Your own part** is the same shape: `Request` in, `Response` out, data through a port, each change written to the log. Showcase: [`rooms.ts`](../../examples/showcase/src/browser/rooms.ts), composition in [`server.ts`](../../examples/showcase/src/browser/server.ts).

On Node, turn `node:http` requests into Web requests with `nodeListener` of `@basis-app/server` ([server guide](server.md#4-mount-the-routes)).

## 4. The frame in the browser

```tsx
import {
  Workbench,
  useFrame,
  fetchFrame,
  parseLocation,
  useOverview,
  overviewApi,
  Overview,
} from "@basis-app/workbench";

function Admin() {
  const frame = useFrame(fetchFrame()); // rights and counts in one request
  const overview = useOverview(overviewApi());
  const location = parseLocation(areas, window.location.pathname, window.location.search);
  return (
    <Workbench
      areas={areas}
      texts={texts}
      location={location}
      frame={frame}
      notices={overview.notices}
      content={(area, id) => {
        if (area === "overview") return { list: <Overview state={overview} texts={texts} /> };
        if (area === "rooms")
          return { list: <RoomList current={id} />, page: <RoomPage id={id} /> };
        return null;
      }}
    />
  );
}
```

- The Workbench renders plain links. Your router decides how they open; `createRouter()` of the Workbench package changes the address without a reload and is enough for most apps.
- Below 768 px the Workbench shows one column at a time, like a phone's settings; nothing to do on your side.
- The overview fills the middle and the right column, so it goes into `list`.

Showcase: [`App.tsx`](../../examples/showcase/src/app/App.tsx).

## 5. Your own pages

Use the building blocks instead of your own markup, so your pages look like the rest in every design:

- `PageHead` (over-line, title, "?" into the manual, lead), `ColumnHead`, `SectionTitle`
- `EntryList` and `ListEntry` for the middle column, `Tag` and `Count` beside entries
- `Notice` (good, info, warn, bad), `Facts`, `Disclosure`, `Card`, `Button` with `busy`, `ActionButton` for an action with its result or a lock with a reason
- `Markdown` for texts that a package or the app brings along (README, CHANGELOG, help): headings, lists, tables, code and links, never HTML; links only to http, https and mailto, images are not loaded
- forms end with `SaveBar` and `useDraft`: it shows what changed, asks before something is lost, and Esc discards

After adding or removing something, call `useWorkbench().reloadCounts()` so the count in the navigation follows. Mark places a tour may point at with `{...anchor("rooms.list")}`.

Showcase: [`Rooms.tsx`](../../examples/showcase/src/app/Rooms.tsx), every block at once in [`Blocks.tsx`](../../examples/showcase/src/app/Blocks.tsx).

## 6. The standard areas

Each is a server part plus a page; add what your app needs. The README section explains the options.

| Area                | Server                                         | Browser                                            | README section                                                              |
| ------------------- | ---------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| Overview, customise | `createWorkbenchServer` (`overview`, `setUp`)  | `Overview`, `CustomisePage`, `HiddenNote`          | [Overview](../../packages/workbench/README.md#overview)                     |
| Sign-in protection  | `accountRoutes`, `passkeyRoutes`, `oidcRoutes` | `SignInProtectionPage` (by itself), `SetUpNotice`  | [Sign-in protection](../../packages/workbench/README.md#sign-in-protection) |
| Designs             | built in (`DESIGNS_AREA`)                      | `useLook`, `DesignList`, `DesignEditor`            | [Designs](../../packages/workbench/README.md#designs)                       |
| Region              | built in (`REGION_AREA`)                       | `RegionPage`, `useRegionFormat`                    | [Region](../../packages/workbench/README.md#region)                         |
| Languages           | built in (`LANGUAGES_AREA`)                    | `LanguagesPage`, `useLanguage`                     | [Languages](../../packages/workbench/README.md#languages)                   |
| Log                 | `createLog`, `createLogServer`, `startLog`     | `useLog`, `LogList`, `LogDetail`, `LoggingPage`    | [Workbench README](../../packages/workbench/README.md)                      |
| Versions            | `createVersionsServer`                         | `VersionsPage`                                     | [Workbench README](../../packages/workbench/README.md)                      |
| Errors              | `createErrorsServer`                           | `installErrorReporter`, `ErrorList`, `ErrorDetail` | [Workbench README](../../packages/workbench/README.md)                      |
| Maintenance mode    | `createMaintenance`                            | `MaintenancePage`, `MaintenanceBar`                | [Maintenance mode](../manual/maintenance.md#for-developers)                 |
| Tours and tips      | `createDiscoverServer`                         | `createDiscover`, `TourPlayer`, `TipOfTheDay`      | [Tours and tips](../manual/tours-and-tips.md)                               |
| System health       | `createSystemHealth`                           | `HealthPage`                                       | [System health](../../packages/workbench/README.md#system-health)           |
| Packages            | `createPackagesServer`                         | `usePackages`, `PackageList`, `PackagePage`        | [Packages README](../../packages/packages/README.md)                        |

### The assistant at the bottom right

A round button at the bottom right of every page opens a small panel with the tabs **Ask**, **Tips** and **Manual**. It never opens by itself and never covers content: scrollable columns get room to scroll past it, and the save bar leaves room for it. Your app chooses the tabs; a tab without content is left out.

```tsx
import { Assistant, mkdocsManual } from "@basis-app/workbench";
import "@basis-app/workbench/assistant.css";

const manual = mkdocsManual({ base: "/help/user/", name: "user manual" });

<Assistant
  texts={texts}
  discover={discover} // Tips: the tip of the day
  allTipsHref="/workbench/tours"
  manual={manual} // Manual: search as you type, link to the whole manual
  ask={myAsk} // Ask: only when your app or a package brings a provider
  tabs={["ask", "tips", "manual"]}
/>;
```

- **Manual** searches the manual's search index offline: `mkdocsManual` reads the `search/search_index.json` that mkdocs builds; without mkdocs, `manualFromMarkdown` splits Markdown pages at their headings.
- **Ask** is only a hook: basis-app brings no AI service. `ask.ask(question, before, signal)` returns `{ text, sources, example }`; DomusVox can plug in its AI connector, laserlog a search for values. Without `ask` the tab is hidden.
- Tours and tips can point into the panel with the anchors `assistant`, `assistant.tips`, `assistant.manual` and `assistant.ask`. These and the anchors of the app bar are listed in `@basis-app/workbench/anchors.yaml` and `@basis-app/ui/anchors.yaml`; the app's registry names them under `anchors` in `registry.yaml`, next to the app's own list.

The showcase shows all three tabs; its Ask tab answers from the manual search and marks every answer as an example.

## 7. Status banners

Every app answers `GET /api/status` and shows the connection bar: red while the server cannot be reached, green when it is back, blue when a new version runs.

```tsx
import { browserReachability, ConnectionBar, CONNECTION_BAR_TEXTS_DE } from "@basis-app/ui";

const reachability = browserReachability({ clientVersion: "1.0.0" });
<ConnectionBar reachability={reachability} appName="My app" texts={CONNECTION_BAR_TEXTS_DE} />;
```

The start page and the server side: [Start page, connection bar and new-version hint](status.md). Try it under "Building blocks" in the showcase.

## 8. Accounts and sign-in

When people sign in, `@basis-app/server` brings accounts, the second factor, passkeys, sessions, OAuth 2.1 for AI connectors, rights per tool and confirmation before a change. Its account pages plug into the Workbench (`MyAccountDialog`). Step by step: [Add `@basis-app/server` to your app](server.md); a working app with a Docker image: [demo pantry](../../examples/demo/README.md).

An app that keeps everything in the browser, like the showcase, needs none of this: pass a `Rights` port that makes the person full admin.

## 9. Demo data and tests

`@basis-app/workbench/demo` holds made-up answers of the demo house for every part (`DEMO_LOG`, `DEMO_VERSIONS`, `DEMO_HEALTH`, `demoPackagesFetcher()`, `demoAccountFetcher()` …). Use them in tests, screenshots and previews; never real addresses, names or keys.

Test your server parts like any function: build a `Request`, check the `Response`. The showcase's tests run every route in the browser stand-in: [`server.test.ts`](../../examples/showcase/src/browser/server.test.ts).

## 10. Run without a server

Because the server parts only see ports, they also run in a browser tab. The showcase does exactly that: `fetch("/api/…")` is answered inside the tab, the store is `localStorage`, the log goes to the console. Use it for a demo, a preview of a pull request, or an app that never needs a server. What changes is one file: [`main.tsx`](../../examples/showcase/src/main.tsx) and the folder [`src/browser`](../../examples/showcase/src/browser).

## What every app has

The [rules of the family](../../AGENTS.md#what-every-app-has) name the parts people find in every app. The starter writes them; in an app that exists already, add them like this:

| Part                                 | How                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Work area next to the Workbench      | `AppBar` with two `areas`: yours, named as it fits, and "Workbench" only for people who manage something                                                                                                                                                                |
| At least two columns                 | `WorkArea` with `list`, better with `views` too                                                                                                                                                                                                                         |
| My account as a window               | `usePageBelow` and `MyAccountDialog`; `accountHref` of the app bar leads to its address                                                                                                                                                                                 |
| Picture beside the name              | `picture` and `id` of the app bar's `account`, from `GET /api/account`; `onAccount` of `MyAccountDialog` brings a new one                                                                                                                                               |
| Report an error, and its area        | `report: { onSelect }` of the app bar's `account` opens `ReportDialog`; on the server `createReportsServer` beside `createErrorsServer`, in the Workbench `errorsArea` for the area `errors`. Both or neither: with only one side the log says on start what is missing |
| About the app                        | `about: { onSelect }` of the app bar's `account` opens `AboutDialog`; `MyAccountDialog` takes the same `about`                                                                                                                                                          |
| Standard areas of the Workbench      | `standardAreas({ … })` in the list of areas and `defaultLevel` on the server; for each area its page ([section 6](#6-the-standard-areas))                                                                                                                               |
| Search over the Workbench            | `useWorkbenchSearch({ areas, texts, managed })`, passed to the app bar as `search` while the Workbench is open; on the server `search` of `createWorkbenchServer` names your entries and your manual ([Search](../../packages/workbench/README.md#search))              |
| Setup assistant on the first start   | `firstSetupRoutes` first in the server's `chain`, `FirstSetup` at `/setup` in the browser ([The first start](setup.md))                                                                                                                                                 |
| Passkeys                             | on the server `new Passkeys(…).attach(flow)`, `passkeyRoutes` and `passkeys: true` for the sign-in pages ([server guide](server.md)); do not hide `passkeys` in My account                                                                                              |
| Sign-in protection next to the users | `USERS_AREA` brings the area and the Workbench shows its page by itself; on the server `accountRoutes`, `passkeyRoutes` and, for sign-in through a provider, `Oidc` with `oidcRoutes` and `provider` for the sign-in pages ([server guide](server.md))                  |
| Version card leads to the versions   | the area `versions` in your list; the card links to it by itself                                                                                                                                                                                                        |
| System health                        | `createSystemHealth({ store, folders })` on the server with its `rules`, `overview` and `handle`, `HealthPage` in the browser ([System health](../../packages/workbench/README.md#system-health))                                                                       |
| Log that tells the normal course     | `createLog({ app, folder })`, `startLog`, `logRequests`, `audit.observe(auditToLog(log))`, the area `LOGGING_AREA` with `LoggingPage` ([below](#what-belongs-in-the-log))                                                                                               |
| Support the project                  | one address in three places: `sponsorUrl` in the `app` of `createWorkbenchServer` for the Workbench, `support` of `WorkArea` for the work area, `support` in `about` for "About"; without it there is no link                                                           |

```tsx
import { MyAccountDialog, WorkArea, usePageBelow } from "@basis-app/workbench";

// "My account" is a window with addresses of its own; the page below it stays.
const page = usePageBelow(router, (path) => path.startsWith("/account"), "/rooms");

<WorkArea
  name="Rooms"
  texts={texts}
  views={<Floors />} // leave it out for two columns
  list={<RoomList />}
  page={<RoomPage id={id} />}
  open={id}
  home="/rooms"
  support="https://sponsor.example.invalid/" // leave it out for no link
/>;

{
  page.covered && (
    <MyAccountDialog
      texts={texts}
      hrefOf={(group, item) => `/account/${group}${item ? `/${item}` : ""}`}
      onClose={() => router.go(page.path)}
      onAccount={setMe} // name and picture for the app bar
      about={{ name: "My app", version: "1.0.0", licence: "Apache-2.0" }}
    />
  );
}
```

Showcase: [`App.tsx`](../../examples/showcase/src/app/App.tsx) and [`Home.tsx`](../../examples/showcase/src/app/Home.tsx).

### What belongs in the log

Write as much as helps. Somebody reads the log when something went wrong, often days later, and a warning alone does not say what came before it. An entry costs next to nothing, and the admin decides in the area Logging how much is kept and for how long. A log with warnings only is a fault of the app.

Sign-ins, account changes, every request and start and stop are written by basis-app once the parts of the table above are connected. What only your app knows, it writes itself:

| Level   | What for                                                         | Examples                                                                                 |
| ------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `info`  | Everything that happened: each change, each job, each connection | "Room added", "Import done" with the number of entries and the time, "Wallbox connected" |
| `debug` | The steps on the way, for looking for a fault                    | The question to a device and how long it took, a rule that did not apply and why         |
| `warn`  | It went on, but somebody should know                             | "Wallbox does not answer, trying again in 30 s", a slow query, a refused upload          |
| `error` | Something asked for did not happen                               | "Import failed" with the error                                                           |

- **A job in the background** writes its start as `debug` and its end as `info`, with what came out and how long it took, also when there was nothing to do.
- **A sentence and details:** the text says what happened and stays the same each time, what changes goes into the details: `logger.info("Import done", { entries: 42, ms: 310 })`. So one can search and filter.
- **In the person's language:** the text stays English, for the container log and the log server. The key of a text as third argument shows the line in the language of whoever reads the page: `logger.info("Import done", { entries: 42 }, "imports.log.done")` with `"imports.log.done": "Import fertig, {entries} Einträge"` among the app's German texts ([Workbench README](../../packages/workbench/README.md#log)).
- **Something that repeats by itself** every few seconds is `debug`; `info` only when its state changes ("out of reach", "reached again").
- **Never** passwords, tokens, keys or the content people put in (the text of a note, a document). Ids, names of fields and counts are enough. Secrets in the details are masked by the names of their fields, but not in the text.
- **Each area of the app has its module** (`createLog({ modules: ["rooms"] })`), with its name as the text `workbench.log.module.rooms`.

### Versions that count by themselves

The starter begins at `0.1.0` and brings `.github/workflows/release.yml`: every Monday release-please collects the Conventional Commits since the last release in one pull request, which raises the version and writes `CHANGELOG.md`; it merges once its checks pass, then the release gets its tag. The rule behind it is in [AGENTS.md](../../AGENTS.md#releases), what to set up once in the README of the new app. An app that exists already copies `release.yml`, `release-please-config.json` and `release-please-manifest.json` from the [template](../../packages/create/template/.github) and writes its current version into the manifest.

`server/version.ts` of the starter names a build between two releases `0.4.0+1a2b3c4`, the same for page and server, so the hint "A new version is there" works for every build ([status](status.md)).

### An image that says who it is

The starter brings a `Dockerfile`, a `docker-compose.yml` and `.github/workflows/image.yml`: every change on `main` becomes the image `next`. Four [labels](container-labels.md) in the Dockerfile name the app, so that DomusVigil shows it without a change of its own. `server/launch.ts` starts the container and drops root ([server guide](server.md#11-container-start)).

### Settings in Home Assistant

`server/launch.ts` also takes the options people set in Home Assistant, so the app needs no code of its own for them ([server guide](server.md#settings-from-home-assistant)). How the app gets there: [homeassistant-apps](https://github.com/motom001/homeassistant-apps).

## Rules that hold for every app

- English and German for every text a person sees; code and docs in English.
- Never personal data: no real names, addresses, device IDs, tokens or keys, not even in screenshots.
- What more than one app needs goes into basis-app as a package; never copy code between apps.
- The full rules: [AGENTS.md](../../AGENTS.md).
