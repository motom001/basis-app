# @basis-app/workbench

**English** · [Deutsch](README.de.md)

The Workbench of every app of the family: one admin area that looks and behaves the same in every app.

![Workbench with three columns](../../docs/screenshots/workbench/desktop-de.png)

## What is in it

- **The frame of the Workbench:** navigation with groups, counts and search, the overview with its notices, "Customise Workbench".
- **Finished areas:** designs, region, languages, packages, rights, AI assistants, approvals, backup, maintenance mode, system health, external services, versions, reported errors, log, tours and tips.
- **For everybody, not only admins:** "My account" as a window and the frame for the work area (`WorkArea`).
- **The matching server parts** (`@basis-app/workbench/server`) and made-up data for tests and screenshots (`@basis-app/workbench/demo`).

## What it is for

The Workbench is where an app is run: by the person who looks after it, not by those who use it every day. It looks and works the same in every app. You add your own areas; the finished ones you only switch on and connect with your server.

## When you need it

- **Always, when somebody has to look after your app:** set something, manage people, find out what went wrong.
- **Take the areas you need.** Each one stands by itself. For the packages area your server needs the manager from [`@basis-app/packages`](../packages/README.md); accounts, rights, approvals and backup get their answers from [`@basis-app/server`](../server/README.md).
- **Not** for the everyday pages of your app. Those stand in the work area, built from [`@basis-app/ui`](../ui/README.md).

Start with [Areas](#areas), [In the browser](#in-the-browser) and [On the server](#on-the-server). The other sections are for looking up, one for each area.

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

Code that runs in the browser and on the server alike imports the list, the view (`forEveryone`, `viewFrom`, `navigationOrder` …), the rules for notices (`arrange`, `checkAcceptance` …) and the steps on the phone from `@basis-app/workbench/areas`: that entry loads neither React nor Node.js.

Texts come from the `Texts` port: `createTexts(language, dictionaries)`. The Workbench brings German and English for its own words; the app adds `workbench.area.<path>.name`, `.short`, `.when`, `.also` (former names, `|`-separated) and `workbench.group.<id>`. Fallback: the person's language, then English, then German.

### Standard areas

Users, region, languages, designs, logging, log, errors, maintenance mode, system health and versions belong into every app. `standardAreas` brings them with icon, name, description and search words; the app says for each one whether it shows:

```ts
import { createAreaList, standardAreas } from "@basis-app/workbench";

export const areas = createAreaList({
  areas: [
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
// server: a level below the last one, because the last one shows everything
createWorkbenchServer({ …, areas, defaultLevel: "household" });
```

![A new app with its hidden areas shown, in italics](../../docs/screenshots/workbench/standard-areas-de.png)

- `hidden`: not in the navigation, but there. Search and links reach it, "Show hidden areas" shows it for the moment, [Customise Workbench](#customise-workbench) for good.
- `none`: only when the area cannot work in the app, such as users in an app without accounts.
- Every area has to be named. When an update brings a new one, the type check asks for it, and the app adds its page.
- With `levels` of its own the app passes them as the second argument.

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
- **Broken connections**: pass `packages.connectionsOverview` from `createPackagesServer` among the sources of an app with the area Connections. Every connection that switched itself off gives a red notice, every one whose last call failed a yellow one, with the reason and a button that opens it. One that a person disabled gives none.
- **Failed calls**: `calls.overview` from `createCallsServer` is a card with the failed calls of the last 24 hours; it leads to Calls with the filter on "Failed". The server reads the log for it with `plain: true`, so `read` can leave out what the request log kept.

![Overview with a broken connection and failed calls](../../docs/screenshots/workbench/overview-trouble-de.png)

- **Suggestions**: below the notices, at most three things that may fit, each with its reason, "Have a look" and "Not now" (puts it away for good, like `done`). A source gives them with `suggestions()`. The packages bring one: pass `packages.overview` from `createPackagesServer` among the sources, and it suggests packages of the official catalogue last fetched (never fetching one) that go well with the installed ones (`goes_with` in the manifest). With `hints: async (request) => [{ package: "heating", reason: { key: "app.found.thermostat" } }]` the app names packages it has reasons for itself, e.g. what it found in the network; they come first.

![Suggestions below the notices](../../docs/screenshots/workbench/overview-suggestions-de.png)

- **One card again:** a card with `reload: true` is an [`InfoTile`](../ui/README.md) with its own small reload button. It calls `reload(request, cardId)` of its source and then shows the overview as it is now; `asOf` (ISO 8601) on the card says when its information was fetched. Give `reload` only to people who may start it. The cause of an error goes to the log, not to the page.
  ![A card that reloads on its own](../../docs/screenshots/workbench/overview-reload-de.png)

- **Reload** checks every card again ("Checking …") and shows the time of the last check; the overview also reloads when the person comes back to the tab.

In the browser: `const overview = useOverview(overviewApi())`, then `<Overview state={overview} texts={texts} />` as the overview's content, and `notices={overview.notices}` on `<Workbench>` for the yellow counts in the navigation.

An app with a page of its own puts the parts where it needs them: `<OverviewNotices state={overview} texts={texts} />` and `<AcceptedNotices …/>`. Both, and `<Overview>`, take:

| Prop                       | What it does                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `acknowledge="direct"`     | "Acknowledge" (for a note "Hide") works at once; for 8 seconds one can undo it or add a reason, and a reason can follow later under "Knowingly accepted" |
| `show={(notice) => …}`     | `text`: the notice as the app writes it, e.g. with a word in bold; `act: { label, run }`: the main button acts right there, then the overview reloads    |
| `errorText={(error) => …}` | what a failed click says                                                                                                                                 |

![A notice acknowledged at once](../../docs/screenshots/workbench/overview-direct-de.png)

| Phone                                                                            |
| -------------------------------------------------------------------------------- |
| ![Overview on the phone](../../docs/screenshots/workbench/overview-phone-en.png) |

## Navigation

What `<Workbench>` can show beside the areas on top of counts and notices, each only when the app gives it:

| Prop          | What it does                                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notices`     | a yellow notice; with `text` a short word instead of the number: `{ backup: { count: 1, text: "off", title: "Backup is off" } }`                                  |
| `jobs`        | a mark for a job started in the area that is over: `{ packages: "done" }` or `"failed"`; the app takes it away once the area is opened                            |
| `parts`       | entries below an area, by its path: `{ connections: connectionParts(…) }`. They fold away; the Workbench remembers it per person and device (phone: folded first) |
| `search`      | the app's own search: `{ query, onQuery, results, onTab }`. `results` stands in place of the areas while something is typed; `onTab` may complete the word        |
| `navHead`     | a short text above the search, e.g. where one is and the way back to the app                                                                                      |
| `phoneGroups` | `"tabs"`: on the phone the groups as one row of tabs under "All areas"; `?areas=<group>` opens one                                                                |

![Groups as tabs on the phone](../../docs/screenshots/workbench/navigation-tabs-phone-de.png)

An area that moved keeps its old links: `createAreaList({ moved: { languages: "region#languages" } })` sends `/workbench/languages?a=1` to `/workbench/region?a=1#languages`. For tours the navigation carries the anchors `workbench.navigation`, `workbench.middle`, `workbench.customise` and `workbench.area:<path>`.

## Search

`useWorkbenchSearch({ areas, texts, managed })` gives the `search` of the `AppBar` while the Workbench is open. It finds areas, the settings on the pages of the standard areas with their values, what the app adds, and sections of the manual: in name, path, explanation and value, in the person's language, without accents, and only what the person may open. Small words do not count, so "how do I restore a backup" works. Opening a setting scrolls to it and marks it for a moment.

The server prepares what there is to search; the browser asks for it with the first letter (`GET /api/workbench/search` and `/search/manual`) and then searches by itself while people type.

```ts
createWorkbenchServer({
  …,
  search: {
    entries: [
      { area: "rooms", entries: async () => (await rooms.list()).map((r) => ({
        id: r.id, // with a page of its own; without `id` it is a setting on the area's page
        title: r.name, text: r.sensor, value: `${r.temperature} °C`, also: [r.floor] })) },
    ],
    manual: manualFolder({ folder: "docs/manual", href: "https://github.com/me/app/blob/main/docs/manual/" }),
  },
});
```

| The manual comes from     | With                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown pages in the app | `manualFolder({ folder, href, leaveOut, path })`: `page.md` in English, `page.de.md` in German; the folder has to be in the image                                        |
| A manual on the web       | `manualIndex({ href })`: reads `search/search_index.json` below it, as mkdocs writes it; `{lang}` and `{version}` are filled in. Only when somebody searches, once a day |
| Somewhere else            | `{ href, load(language) }` of your own                                                                                                                                   |

- **Never a secret:** whatever `entries` names is shown. Leave passwords, tokens and keys out, also as `value`.
- **Without `href`** the manual opens where the app's own does (`manualUrl`, `manualOffline`).
- **An area in trouble** is left out and noted in the log; the rest is found as before.
- What only the browser knows goes into `entries` of `useWorkbenchSearch`.

A new setting on a standard page gets its text key in `STANDARD_SETTINGS` (`src/search.ts`), and its value in `src/server/search.ts`. The field on the left still filters the navigation alone. The window itself is [`SearchResults`](../ui/README.md#searchresults) of `@basis-app/ui`.

![The search over the Workbench: settings, sections of the manual and a preview](../../docs/screenshots/workbench/search.png)

![The same on a phone](../../docs/screenshots/workbench/search-phone-de.png)

## Customise Workbench

![Customise Workbench](../../docs/screenshots/workbench/customise-de.png)

Hiding is navigation only: nothing is switched off, links and the search still reach a hidden area, and an area with a notice shows anyway. The installation has a level (`createAreaList({ levels })`, each area's `from`) plus areas shown or hidden for everyone, changed only by full admins; each person may pick their own level and show further areas only for themselves. Without an own level a person follows the installation, also when it changes later.

```ts
// server
createWorkbenchServer({ …, store: store.settings, defaultLevel: "household",
  setUp: { mailboxes: async () => (await mailboxes.count()) > 0 } }); // GET/PUT /api/workbench/view

// browser
const view = useView(viewApi(), areas);
<Workbench … shown={view.shown}
  navNote={<HiddenNote view={view} areas={areas} texts={texts} managed={frame.managed} />}
  content={(area) => area === "customise" ? { page: <CustomisePage view={view} areas={areas} texts={texts} managed={frame.managed} /> } : …} />
```

With `sortable` on `CustomisePage` and `order={view.order}` on `<Workbench>` full admins also put the groups, and the areas within their group, in order for everyone: by dragging the handle or with the arrow keys on it. Only what differs from the app's own order is kept, so a new area appears at the end of its group. `levelAs="select"` shows the level as one choice list. `useView(viewApi(), areas, { ownView: false })` gives everyone the same navigation, without "My navigation" and with one switch per area.

![One switch per area](../../docs/screenshots/workbench/customise-one-switch-de.png)

An app with its own page head uses `<CustomiseForm>`, the same form without the head; its `children` stand on top. `recommended="household"` marks the level that fits best, `levelHelp` stands beside the title of the level, `saveBar={({ draft, busy, savable, message }) => …}` puts the app's own save bar in place (which then guards unsaved changes itself), `ask` asks before Esc discards changes, and `errorText` says what failed saving shows.

![Order of groups and areas](../../docs/screenshots/workbench/customise-order-de.png)

At the foot of the navigation a button "Show 27 hidden areas" (3 of them set up) shows them for the moment, muted and in italics, without changing a setting; "Hide hidden areas" puts them away again. "Customise Workbench" stands below it as a link. An app that keeps its own view state uses `<HiddenAreas count setUp open onToggle texts>` with its own link inside.

![Show hidden areas](../../docs/screenshots/workbench/hidden-areas-de.png)

## Foot: manual and support

![Foot of the navigation](../../docs/screenshots/workbench/foot-phone-en.png)

At the foot of the navigation the Workbench shows "Manual for administration ↗" and, only when the app has a sponsor URL, "Support the project". Both come from the `AppInfo` port; only http(s) links and paths of the app itself pass. The manual opens online (`manualUrl`, `{version}` and `{lang}` are filled in, `{lang}` with the language of the interface, "de" or "en") or built in (`manualOffline`); without a choice it is built in when the app ships it. Each area's `help` is a page of that manual, reached through `useWorkbench().helpHref(area)`. `PageHead` shows it by itself as a small "?" right after the title of the open area's page (the overview links the manual's start); a section head gets one with `manual="connections/#trusted"`, and `help={false}` leaves it out.

```ts
// server
createWorkbenchServer({ …, app: { name: "Demo", version: "1.2.0",
  manualUrl: "https://manual.example.invalid/{version}/admin/", manualOffline: "/help/admin/",
  sponsorUrl: "https://sponsor.example.invalid/" } }); // PUT /api/workbench/help, full admins only

// browser: a settings page of the app
<HelpSetting help={frame.help} texts={texts} mayChange={frame.managed === null}
  save={async (mode) => { const help = await helpApi()(mode); frame.setHelp?.(help); return help; }} />
```

`navFoot` on `<Workbench>` replaces the foot. `<SupportLink href texts>` is the link alone, for a foot of your own.

## Designs

![Designs](../../docs/screenshots/workbench/designs-de.png)

Built in: automatic (follows the device), light, dark and high contrast; one design is the default, each person may choose their own. An own design has a base, a primary and a secondary colour; every other colour is derived and pushed lighter or darker until it is readable (WCAG 4.5:1, 7:1 in high contrast). The result overrides the `--ba-*` tokens of `@basis-app/ui`. Each design has a logo (PNG, JPEG, WebP or SVG up to 1 MB; SVG with scripts, events or outside references is refused), a wordmark (up to 30 characters) and own CSS (up to 50,000 characters, no `<`). An app brings its own look with `createWorkbenchServer({ …, brand: { primary, secondary, logo } })`: the built-in designs nobody has changed start with its colours and mark, and the mark follows the app's updates ([guide](../../docs/guides/logo.md)). `?design=standard` in the address loads the default design without own CSS.

```ts
// server: add the area, and let the Rights port name the signed-in person
createAreaList({ areas: [...myAreas, DESIGNS_AREA] });
createWorkbenchServer({ …, rights: { managedAreas, actor, person: async (r) => accountId(r) } });
// <api>/designs… (area "designs"); /api/look and /api/look/logo/<id> for every page, not behind guard

// browser, once for the whole app
const look = useLook(lookApi());            // applies the person's design
<BrandMark brand={look.look?.brand} name="Demo" />
document.title = brandTitle(look.look?.brand, "Demo", pageTitle);

// Workbench area "designs"
const designs = useDesigns(designsApi());
content={(area, id) => area === "designs" ? {
  list: <DesignList state={designs} texts={texts} open={id} />,
  page: id && <DesignEditor state={designs} id={id} texts={texts} appName="Demo"
    restore={() => void look.reload()} go={(to) => navigate(`/workbench/designs/${to ?? ""}`)} />,
} : …}

// account page
<MyDesign look={look.look} choose={look.choose} texts={texts} />
```

## Region

![Region](../../docs/screenshots/workbench/region-de.png)

Country and state, time zone (default Europe/Berlin) and formats in one place: date, 24 or 12 hours, number separators, currency before or after, default currency, phone number style and default calling code, start of the week and working days, each "like the language" unless chosen. German public holidays are built in as rules (Easter rule, all 16 states, checked against Ablago's calculator for 1990–2100); region packs bring rules for further countries in the same form later (`holidays` option, `checkHolidayRules`).

```ts
// server
createAreaList({ areas: [...myAreas, REGION_AREA] });
const workbench = createWorkbenchServer({ … }); // GET/PUT <api>/region (area "region"), GET /api/look/region
const format = regionFormat(await workbench.region(), "de", workbench.holidays);
format.today();                 // "2026-11-24" in the region's time zone
format.date(new Date(), { dateStyle: "short" });
format.amount(12.5);            // "12,50 €"
format.isWorkingDay("2026-11-18"); // false in Saxony (Day of Repentance)

// browser
const region = useRegionFormat(texts.language); // same API, from /api/look/region
const state = useRegion(regionApi("/api/workbench", texts.language));
content={(area) => area === "region" ? { page: <RegionPage state={state} texts={texts} /> } : …}
```

## Languages

![Languages](../../docs/screenshots/workbench/languages-de.png)

German and English are built in; German is the source language and always allowed, so is the language of the installation. Each person chooses from the allowed languages; the installation language holds for everyone else, for the sign-in page (unless the browser asks for an allowed one) and for e-mails. Taking away a language someone chose asks first (409 `people-chose`, then `confirm: true`); their choice is kept. Language packs (a content kind of `@basis-app/packages`) bring texts per key: what no longer fits this version (unknown key, other placeholders) is dropped on load, HTML and control characters are refused, and missing texts fall back to English, then German.

```ts
// server
createAreaList({ areas: [...myAreas, LANGUAGES_AREA] });
const workbench = createWorkbenchServer({ …,
  languages: { texts: MY_TEXTS.de, packs: async () => installedLanguagePacks() } });
// GET/PUT <api>/languages (area "languages"); GET/PUT /api/look/language, GET /api/look/texts/<code>
const language = await workbench.language(request); // choice, else browser, else installation

// browser
const lang = useLanguage(languageApi());
const texts = createTexts(lang.look?.language ?? "de", { ...MY_TEXTS, ...lang.texts });
const region = useRegionFormat(lang.look?.locale ?? "de-DE"); // dates and numbers in the language's locale
<MyLanguage look={lang.look} choose={lang.choose} texts={texts} />  // account page
const languages = useLanguages(languagesApi("/api/workbench", texts.language));
content={(area) => area === "languages" ? { page: <LanguagesPage state={languages} texts={texts} /> } : …}
```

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

- Left the `SideNav` of `@basis-app/ui`: overview on top, groups, an icon in front of each group and area (`icon` of an area, `groupIcons` of the list, names of the family's icon set), a count beside each area (grey amounts, also 0; yellow notices), search over names, "when" and former names.
- Only areas the person may manage show; another area's page says so instead of its content.
- Counts appear at once; a page calls `useWorkbench().setCount(area, n)` or `reloadCounts()` after adding or removing.
- Up to 767 px one column at a time, like a phone's settings: the areas (`/workbench?areas`, "for on the go" first) → list or page → entry, with the way back above (`PhoneHead`).
- `PageHead`: over-line, title with "?" into the manual, lead folded to one line on the phone.
- Forms end with `SaveBar` from `@basis-app/ui`.

Before something is lost the pages ask in the app's own window, with a button that says what happens ("Delete"). `<Workbench>` brings `<Questions />` of `@basis-app/ui` for it. An app that shows a page outside the frame puts one near its root; otherwise the browser asks. Pages with `ask` take a question of the app's own: `ask(question, { yes, danger })`.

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

## System health

How the app and its server are doing, in one page:

- **Load:** CPU, memory and network of the container (cgroup v2 / v1 and `/proc`), one sample a minute, the last hour in memory.
- **The whole server:** CPU and memory of the computer, as far as the container sees them.
- **Processes:** what runs in the container, with CPU and memory. Only the name of a program is read, never its arguments, because those can hold passwords.
- **Storage:** how full each folder is, with a warning threshold and a limit. Folders mounted into the container come by themselves; they are shown, but only the folders the app names give a notice or stop it.
- **In the background:** the queues of the app and of packages and, when the store can measure it, slow queries.

What cannot be measured says so; nothing is guessed.

```ts
import { createSystemHealth, createWorkerBoard } from "@basis-app/workbench/server";

const workers = createWorkerBoard(); // workers.queue("export", { name: "Export", limit: 2 }).run(work)
const health = createSystemHealth({
  store: store.settings, // keeps the thresholds
  folders: [{ id: "data", path: dataDir }],
  runner: () => packageRunner.pid ?? null, // optional, names the package runner among the processes
  workers: workers.list, // optional
  queries: store.slowQueries, // optional; without it the section is hidden
});
// rules: [...health.rules], overview: [health.overview], and `health.handle(request)` behind the guard
```

In the browser the area `health` of [`standardAreas`](#standard-areas) (a list of its own takes `HEALTH_AREA`) and `<HealthPage texts={texts} />` with `@basis-app/workbench/health.css`. The curves, tables and bars are [controls of `@basis-app/ui`](../../website/handbook/pages/measures.md) that take data of your own too. An app that measures in another way puts `createLoadSampler`, `createStorageWatch` and `createHealthServer` together itself.

| Desktop                                                          | Phone                                                                               |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| ![System health](../../docs/screenshots/workbench/health-de.png) | ![System health on the phone](../../docs/screenshots/workbench/health-phone-en.png) |

## External services

Every outgoing call of the app and of packages is measured: service, package, purpose, account, time, duration until the first answer and in total, bytes out and in, result. Never contents, URLs or secrets. Single calls are kept 35 days, then monthly sums for 24 months, in memory or in SQLite (`sqliteCallStore(new DatabaseSync(path))`, own tables); Ablago passes its PostgreSQL store behind the same `CallStore`.

```ts
import {
  createServiceMeter,
  createServicesServer,
  sqliteCallStore,
} from "@basis-app/workbench/server";

const meter = createServiceMeter({
  store: sqliteCallStore(db),
  account: () => requestContext()?.account ?? null,
});
const weather = meter.measuredFetch({
  service: "net",
  package: "demo.weather",
  purpose: "forecast",
});
await meter.measure({ service: "smtp", purpose: "send" }, async (probe) => {
  /* … */
});
const services = createServicesServer({ meter }); // rules, handle, overview (a notice after 3 failures in a row)
```

In the browser `<ServicesPage texts={texts} />` (with `package` for a package's own page) and `@basis-app/workbench/services.css`.

| Desktop                                                                | Phone                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![External services](../../docs/screenshots/workbench/services-de.png) | ![External services on the phone](../../docs/screenshots/workbench/services-phone-en.png) |

## AI assistants

An area to connect an AI assistant without a manual and to see which ones may act now. On top the one address an AI assistant needs (the MCP endpoint), to copy, with a warning when it only works inside the home network; below a guide per AI system (Claude in the browser and the apps, Claude Code, other AI assistants that speak MCP with OAuth); then every approved AI assistant of every person, with the person, when it was approved and last used, and "Disconnect". What each one may do is set in the rights matrix.

In three columns (`AiAssistantList`, `AiAssistantPage`) the page of one AI assistant shows its rights in short: a line per package in which something is allowed, split into what it does without asking and after asking. With `rightsApi="/api/rights"` the page reads them from the table of rights. `callsHref={(a) => callsOfHref("/workbench/calls", "assistant", a.id)}` leads to its calls; give `CallList` the `?who=` of the address as `who`, and its filter is set to this AI assistant. The server looks for them among every kept call, not only the loaded ones. `callsWithResultHref("/workbench/calls", "failed")` does the same for an outcome: give `CallList` the `?result=` of the address as `result`.

```ts
import { assistantsRoutes } from "@basis-app/server";

const assistants = assistantsRoutes({ oauth, store, authenticate }); // GET /api/assistants, DELETE /api/assistants/:id, PUT /api/assistants/pairing, admins only
```

**Pairing.** New AI assistants are accepted only while pairing is open, like pairing a Zigbee device. The section "New AI assistants" opens it for two minutes with a countdown (fresh sign-in) and closes it early; it closes by itself after the first new approval. AI assistants already approved keep connecting. With `pairing: "open"` on the `OAuthServer` the section is hidden.

In the browser `<AiAssistantsPage texts={texts} app="CustosHome" rightsHref="/workbench/rights" />` and `@basis-app/workbench/ai-assistants.css`; `demoAiAssistants()` in `@basis-app/workbench/demo` answers with made-up data.

| Desktop                                                                                        | Phone                                                                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| ![AI assistants](../../docs/screenshots/workbench/ai-assistants-de.png)                        | ![AI assistants on the phone](../../docs/screenshots/workbench/ai-assistants-phone-en.png)        |
| ![Pairing open, with countdown](../../docs/screenshots/workbench/ai-assistants-pairing-de.png) | ![Pairing open on the phone](../../docs/screenshots/workbench/ai-assistants-pairing-phone-en.png) |

## Versions, updates and components

Version, build date, commit and image digests with a copyable summary for support (versions only, never passwords or keys); "Check for newer versions" only on button press (the app's releases on GitHub, Node.js and the base image on endoflife.date, libraries on npm); the components of the build (SBOM) with the changes against the previous version, licence changes first, and the list as CSV; installed packages.

The components are shown in two parts: the app with what it depends on, and the operating system and runtime in the container. A click on a licence, or "All components", opens the list. It sorts by name, version, licence and what a component comes with, has a search and filters, and is loaded only then (`GET <api>/versions/components`). An opened component shows why it is in there: the shortest way from the app or the image through each component that needs it, and what it brings along itself. Where the list does not say, the page says so.

```ts
import {
  createVersionsServer,
  installedVersion,
  componentsFromFile,
} from "@basis-app/workbench/server";

const versions = createVersionsServer({
  build: { name: "Demo House", version, commit, built, digests, repository: "demo/demo-house" },
  libraries: { "demo-router": installedVersion("demo-router") },
  packages: () => packageManager.installed(),
  components: componentsFromFile("/app/components.csv"),
});
```

The list is made while the image is built, from what the image really holds. `@basis-app/workbench` brings the command `basis-components` for it; run it in the final stage of the Dockerfile, after the runtime packages are in place:

```dockerfile
RUN node node_modules/@basis-app/workbench/dist/versions/components-cli.js \
      --app /app/server --root /app --bundled /app/license-bundled.json --apk \
      --name "Demo House" --version "$APP_VERSION" --out /app/components.csv
```

It lists the app (level 0), every npm package the app reaches from its `dependencies` (resolved like Node, level 1 for the ones the app names, 2 and more for the ones brought along), the code other packages carry inside them (`--bundled`, the `.github/license-bundled.json` of the licence check), Node.js, and with `--apk` the system packages of an Alpine image, read from apk's own database with the package and the aports commit they are built from. The column `required-by` names what needs a component directly, as `kind:name@version`, separated by `|`; `app` is the app, `image` what the image names itself (`/etc/apk/world`). A list without this column stays readable, only without the ways. Without the file (an own build without the step) the page says the build brings no list. `componentsFromFile(path, { version, path })` also reads the list of the previous version, for the changes.

An app that ships as an image of the shared image workflow passes `latestVersion: registryLatestVersion({ image: "ghcr.io/owner/app", version })` to `createVersionsServer` and to `app` of `createWorkbenchServer`: it reads the version annotation of the image index of the running version's channel (`next`, `beta` or `latest`) with an anonymous token, keeps the answer for 6 hours, and downloads no layer. The overview card then says whether a newer version exists instead of "updates are not checked".

`checkLicences(components, policy)` checks a build against the project's policy (allowed, standalone only, blocked, exceptions with a reason) and is meant for the app's CI. In the browser `<VersionsPage texts={texts} />` with `@basis-app/workbench/versions.css`.

| Desktop                                                                           | Phone                                                                                    |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Versions and components](../../docs/screenshots/workbench/versions-de.png)      | ![Versions on the phone](../../docs/screenshots/workbench/versions-phone-en.png)         |
| ![All components, one opened](../../docs/screenshots/workbench/components-de.png) | ![All components on the phone](../../docs/screenshots/workbench/components-phone-en.png) |

## Reported errors

Errors of the browser and of the server, grouped by cause (source, name, the shape of the message and the first frame), with count, first and last time, versions and areas. E-mail addresses, tokens, keys, ids, query strings and IP addresses are removed before anything is kept. The list sits in the middle with "Show done ones"; the chosen error offers "Mark as done" and "Report on GitHub", a prefilled issue of the app's repository that is sent only when the person submits it there.

```ts
// server
import { createErrorsServer, sqliteErrorStore } from "@basis-app/workbench/server";
const errors = createErrorsServer({ version, store: sqliteErrorStore(db), actor: (r) => who(r) });
// rules: [...errors.rules], counters: { errors: errors.counter }, overview: [errors.overview]
// errors.handle(request) also takes POST /api/client-errors (signed-in people, outside the Workbench guard)
// in the app's error handler: void errors.capture(error, area)

// browser
import { installErrorReporter, ErrorList, ErrorDetail } from "@basis-app/workbench";
installErrorReporter({ version, area: () => currentArea() });
```

| Desktop                                                            | Phone                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| ![Reported errors](../../docs/screenshots/workbench/errors-de.png) | ![Reported errors on the phone](../../docs/screenshots/workbench/errors-phone-en.png) |

## Report an error

Every signed-in person can report an error from the menu under their name (`report` of the app bar), in a window over the page where it happened: a short text, up to two screenshots (also pasted with Ctrl+V) and the technical details, filled in and visible before sending: app and package versions, browser, device, screen, language, time zone, the last pages (without ids or query strings) and the last browser errors. "Copy to clipboard" gives the same as text for an e-mail. "My reports" shows what the person sent, open or done. What was typed stays when the window is closed before sending. The admins find the reports in the area of reported errors, above the errors the app caught, mark them done or remove them (the person then keeps only date and "done"), and open a prefilled GitHub issue of the app: description, version and details, never the images or the account, and only sent when they submit it there.

```ts
// server
import { createReportsServer, sqliteReportStore } from "@basis-app/workbench/server";
const reports = createReportsServer({ store: sqliteReportStore(db), account: (r) => accountOf(r), actor: (r) => who(r) });
// rules: [...reports.rules]; reports.handle(request) also takes POST /api/reports and GET /api/reports/mine
// add reports.counter() to the count of the errors area; overview: [errors.overview, reports.overview]

// browser
import { ReportDialog, errorsArea, collectDetails, createPageTrail } from "@basis-app/workbench";
const trail = createPageTrail(); // trail.visit(location.pathname) on every navigation
// app bar: account={{ …, report: { onSelect: () => setOpen(true) } }}
<ReportDialog texts={texts} details={() => collectDetails({ app, pages: trail.pages(), errors: reporter.recent() })} onClose={close} />
// content of the area "errors": reports on top, caught errors below
errorsArea({ texts, entry, narrow, app, hrefOf: (id) => areas.href("errors", id), onRemoved, nameOf })
```

**The form and the area make sense only together.** With one of them alone, `createWorkbenchServer` writes into the log on start what is missing (`reportHints`).

![The menu with both entries](../../docs/screenshots/workbench/account-menu-en.png)

| Workbench                                                              | Phone: the person's form                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| ![Reports from people](../../docs/screenshots/workbench/report-de.png) | ![Report an error on the phone](../../docs/screenshots/workbench/report-phone-en.png) |

## Log

What the app did, step by step: a logger with levels (trace … fatal) and modules, who asked from the request context (people and service accounts of packages), secrets removed. Each entry goes to stdout as a readable line for the container logs and into a ring buffer (at most 10,000 entries) for the Workbench view: live, filtered by level, module, account and text, one request followed through all modules, copy for support. The debug mode is switched on in the Workbench for all processes or by `LOG_LEVEL=debug` at start, and ends by itself after 24 hours. The audit log of who did what stays separate; the view can open it.

**An app connects these once,** and its log tells the normal course by itself ([what belongs in the log](../../docs/guides/build-an-app.md#what-belongs-in-the-log)):

- `startLog` keeps the log as an admin chose it, in every process, and writes start and stop.
- `logRequests` writes an entry per request with its time and who asked: changes as info, reading as debug, answers from 500 on as warning. No query strings, no tokens in paths; `quiet` names what pages ask again and again.
- `auditToLog` repeats who did what from the audit log, without its details.

**Lines in the language of whoever reads them:** an entry is written in English and may carry the key of a text. The page shows that text in the person's language and the English line when there is none; the container log, the log server and "Copy entry" stay English, so a line can be found again everywhere. The lines basis-app writes by itself have their keys (`workbench.log.line.…`, actions of the audit log `workbench.log.action.…`), an app adds the keys of its own lines to its texts:

```ts
logger.info("Check done", { entries: 18, changes: 0 }, "checks.log.done"); // the details fill the text
logger.info(
  "Check done",
  { ms: 310 },
  { key: "checks.log.done", values: { entries: 18, changes: 0 } },
);
// de: "checks.log.done": "Prüfung fertig, {entries} Einträge, {changes} Änderungen"
```

Without `values` the details fill the text. A value may be a text itself (`{ key }`), and values go through the same check for secrets as the details. With `createLog({ texts })` the search of the page also finds the app's lines as the person reads them, on the disk too; without it, only those of basis-app. An action of the app's own in the audit log gets the key `workbench.log.action.<action>`.

**The area Logging** (`LOGGING_AREA`, `LoggingPage`, in the same `log.css`) lets an admin choose the level, memory or disk, how long and how much, and a log server (Syslog, RFC 5424, over UDP, TCP or TLS) with a test line ([manual](../../docs/manual/logging.md)). The disk is offered when `createLog` gets a `folder` of its own in the data folder. `LOG_LEVEL` holds until an admin chooses a level. With more than one process each gets its own `process` name, the same after a restart.

```ts
// server
import {
  auditToLog,
  createLog,
  createLogServer,
  createTexts,
  logRequests,
  startLog,
} from "@basis-app/workbench/server";
const log = createLog({
  app: "My app",
  folder: `${dataDir}/log`,
  modules: ["rooms"],
  texts: (language) => createTexts(language, TEXTS),
});
const logLevel = process.env.LOG_LEVEL;
const logs = createLogServer({
  log,
  store,
  logLevel,
  actor: (r) => who(r),
  audit: (r, q) => audit.read(viewerOf(r), q),
});
// rules: [...logs.rules]
await startLog({ log, store, logLevel, version }); // once per process, when the store is open
audit.observe(auditToLog(log)); // AuditLog of @basis-app/server
const handler = logRequests(log, handle, { account: async (r) => accountIdOf(r) });

// browser
import { LoggingPage, LogDetail, LogList, LOGGING_AREA, useLog } from "@basis-app/workbench";
const view = useLog({ visible: area === "log" });
// list: <LogList log={view} texts={texts} current={id} hrefOf={(x) => areas.href("log", x)} />
// page: <LogDetail log={view} texts={texts} id={id} audit settingsHref={areas.href("logging")} />
// LOGGING_AREA in the list of areas: <LoggingPage texts={texts} logHref={areas.href("log")} />
```

| Desktop                                             | Phone                                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| ![Log](../../docs/screenshots/workbench/log-de.png) | ![An entry of the log on the phone](../../docs/screenshots/workbench/log-phone-en.png) |

![Logging](../../docs/screenshots/workbench/logging-en.png)

## Tours and tips

Short tours that show step by step where things are in the real app, and a tip of the day in one sentence. Both are data, not code, in the format of the package content kinds `tours` and `tips` (`@basis-app/packages`, `schema/contents/`), and come from three sources: the app itself (may start a tour on the first visit of a page), installed packages (a tour that starts after installing is offered as a tip for 30 days; keys get the package id in front) and admins, who write their own in the Workbench (`own:` in front). The checks are those of the package registry, so what passes the registry passes here; a tour or tip whose anchor or target has gone is marked red and does not run.

A tour or tip points only at anchor points the app registers (`anchors`, the same list the registry checks against); in the page the element carries `data-anchor="<name>"` (`anchor("rooms.new")`). Tips only show to people who may open the page of their target; tours and tips `for: admins` only to people who may manage something.

In the Workbench, the area **Tours** lists every tour with origin, start, audience and steps; own ones are a YAML file to edit with the anchor list, "Pick in the app" (the app opens in a new window, a click on a place picks its anchor), "Check" with line and cause, and "Try" in a new window; tours of the app and packages can be looked at and copied as own. The area **Tips** writes own tips and adapts those of the app and packages: the adaptation is kept apart, survives updates, shows a compare when the original changed and goes back with one click. Each tour and tip has a switch for everyone; saving never overwrites a colleague's edit. Every person can hide single tips or turn the tip of the day off.

```ts
// server
import { createDiscoverServer, packageSources, TOURS_AREA, TIPS_AREA } from "@basis-app/workbench/server";
const discover = createDiscoverServer({
  areas, rights, store,
  app: { version, tours: parse(read("tours.yaml")), tips: parse(read("tips.yaml")) },
  anchors, // the app's anchor list, e.g. read from anchors.yaml
  packages: packageSources(packageManager),
  mayOpen: async (request, page) => canOpen(request, page),
});
// areas: [TOURS_AREA, TIPS_AREA]; rules: [...discover.rules];
// counters: { tours: discover.counters().tours, tips: discover.counters().tips }
// discover.handle(request) also takes GET /api/discover and its POST/PUT (signed-in people, outside the guard)

// browser, once in the app's root
import { createDiscover, TourPlayer, DiscoverTools, TipOfTheDay, DiscoverPage, useFirstVisit } from "@basis-app/workbench";
const discover = createDiscover({ navigate: (path) => router.go(path), manualBase: "/help" });
<TourPlayer discover={discover} texts={texts} />
<DiscoverTools discover={discover} texts={texts} />
useFirstVisit(discover, location.pathname);
<TipOfTheDay discover={discover} texts={texts} allHref="/discover" />
// Workbench: TourList/TourDetail (area "tours"), TipList/TipDetail (area "tips"); styles: @basis-app/workbench/discover.css
```

| Workbench: tours                                                        | Phone: a tour of a package                                                                   |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Tours](../../docs/screenshots/workbench/tours-de.png)                 | ![A tour on the phone](../../docs/screenshots/workbench/tours-phone-en.png)                  |
| ![Tips](../../docs/screenshots/workbench/tips-de.png)                   | ![Tips on the phone](../../docs/screenshots/workbench/tips-phone-en.png)                     |
| ![The tour player](../../docs/screenshots/workbench/tour-player-de.png) | ![Tip of the day on the phone](../../docs/screenshots/workbench/tip-of-the-day-phone-en.png) |
| ![Discover](../../docs/screenshots/workbench/discover-de.png)           |                                                                                              |

## Packages

The pages of the package manager of `@basis-app/packages`: in the middle three tabs with a count each, **Installed**, **New versions** (with "Update all (n)" on top) and **Available** (what the catalogues offer after "Fetch catalogue", with categories and "for the start"), the same in every app and sharing the width of a narrow column, with search; on the right one package (version, publisher checked or not, origin, contents, what its code may do, older versions, description and changes), its code at work (state, service account, calls, last lines, actions to start) and its stored data. Every step opens a preview first, in the large dialog of `@basis-app/ui` over the page (load `@basis-app/ui/dialog.css`): contents per kind, rights of the code with the new ones marked, dependencies that come along, size; the buttons stay at the foot of the dialog while the list scrolls, and what came of the run shows in the same dialog, one step per package. Pressing "Install" confirms what the preview lists; only a doubtful origin or a newly named publisher asks for a tick of its own, as a numbered step in the dialog; everything else the app already allows runs without asking. What the code may do is phrased for the person reading: tools for AI assistants that only read in one line, one that changes something marked, an address by the name of its setting. A preview that cannot run offers only "Close", with the reasons above it. "Search for new versions" and "Update all (n)" make one shared preview; one failure does not stop the others. With `cataloguePageHref={(id, language) => …}` the head of a package that the official catalogue offers links to its page on the website of the catalogue, where everything it can do is listed. Beside the list: upload a package or bundle file (for an app without internet), further catalogues with their keys, and the history. Fetching and searching keep the chosen tab; its numbers and a line above say what was found. The pages fetch nothing from a catalogue without a click; an app may fetch the official one by itself when the area opens, with `view.fetchCatalogues(false, { quiet: true })`: the button stays still and a line says it. The daily search is off by default.

An installed package always has the same tabs: **Overview** (facts, links, what its code may do, the code at work with its actions, what comes with it), **Settings** (a form from `code.settings` of its manifest with a check per field, secrets only as "stored", the draft also used by the Test tab; or a line that it has none; and its stored data; routes `GET|PUT /item/<id>/settings` on `PackageManager.settings` and `saveSettings`; under a saved HTTPS service address "Check certificate" shows fingerprint, issuer and validity and "Trust this certificate" pins exactly that one for devices at home with a self-signed certificate, routes `GET|PUT|DELETE /item/<id>/settings/certificate/<key>`) and **History** (a usage card for today, 7 or 30 days with calls, failures, duration, highest memory, limits reached and the limits of the runner, then one list of calls, log lines, installs, updates and removals with search and "Only show errors"; a call opens to its kind, the item it concerned and its result). The runner keeps duration, memory and limit per call and writes the history to the store (`packages.history.<id>`), kept 30 days (`keepDays`). A package that names `code.test` gets a fourth tab **Test** (Ablago's "Ausprobieren"): choose a sample file, the runner calls the package read-only (`PackageRunner.tryOut`, route `POST /item/<id>/test`), the page shows ok or error, time and memory, notes per page, log lines and the files it made to view or download; nothing is kept. The demo package "Clean scans" shows it. The open tab is in the address as `?tab=settings`, `?tab=test` or `?tab=history`. The tabs come from `Tabs` and `TabPanel` of `@basis-app/ui`.

```ts
// server: every check stays in the package manager, this only routes
import { createPackagesServer } from "@basis-app/workbench/server";
const packages = createPackagesServer({
  manager,
  catalogues,
  updates,
  runner,
  store,
  actor: (r) => who(r),
  // Previews and problems in the person's language; without it, the browser's (Accept-Language).
  language: (r) => workbench.language(r),
});
// rules: [...packages.rules]; count of the area: packages.counter()

// browser (load @basis-app/workbench/packages.css)
import { usePackages, PackageList, PackagePage } from "@basis-app/workbench";
const view = usePackages({ visible: area === "packages" });
// list: <PackageList view={view} texts={texts} current={id} hrefOf={(x) => areas.href("packages", x)} />
// page: <PackagePage view={view} texts={texts} id={id} hrefOf={(x) => areas.href("packages", x)} />
```

Settings of a package or a connection that are not saved yet are never lost by accident: a link, the back button and closing the page ask first. The question needs `<Questions />` on the page, which the frame of the Workbench brings.

A package each person connects in their own account (`code.instances: "user"`) shows no connections in its Settings tab: the admin sees who has connected it and since when, and names the **allowed hosts in the home network** (route `GET|PUT /item/<id>/users`; `personName(id)` names the people). People enter their own details under My account → Interfaces.

![Settings of the users of a package](../../docs/screenshots/workbench/packages-users-de.png)

`@basis-app/packages` is a dependency: the checks of tours, tips and version ranges come from it, also in an app without a package manager. Give the `PackageManager` the allowed languages (`languages: () => allowed`) and the preview warns when tours and tips of a package do not bring one of them.

| One package                                                   | Preview of "Update all"                                              | Phone                                                                                      |
| ------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![Packages](../../docs/screenshots/workbench/packages-de.png) | ![Preview](../../docs/screenshots/workbench/packages-preview-de.png) | ![Available packages on the phone](../../docs/screenshots/workbench/packages-phone-en.png) |

## Sign-in protection

The area **Sign-in protection** comes along with `USERS_AREA`, and the Workbench shows its page `SignInProtectionPage` by itself: no content from the app is needed. It holds

- **Failed tries:** how many are allowed and how long a lock lasts, per person and address and per address across all people, and the addresses or networks that are never locked,
- **Two-factor sign-in and passkeys:** whom they are required of, people who administer and everyone else,
- **Sign-in through a provider** (OpenID Connect), whose fields open with its switch,
- **Locked sign-ins**, each with "Unlock".

Whoever requires something of admins that they have not set up themselves is asked first. People who were signed in before see `SetUpNotice` above the app (`needs` is `setUp` of `GET /api/account`); from the next sign-in on the server holds them to it ([server guide](../../docs/guides/server.md)).

Loosening the protection, the requirements and the provider need a fresh sign-in; the page says so before somebody starts to type. Saving the provider needs full administration. The routes are in `@basis-app/server` (`accountRoutes`, `passkeyRoutes`, `oidcRoutes`); a part whose routes the app does not serve is left out. Whoever manages the users manages this area too. An app whose routes lie elsewhere, or with a page of its own, returns it as the content of `sign-in-protection`. The parts `SignInProtection` and `SignInProvider` also stand alone.

| Desktop                                                                           | English                                                                                      | Phone                                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| ![Sign-in protection](../../docs/screenshots/workbench/sign-in-protection-de.png) | ![Sign-in protection in English](../../docs/screenshots/workbench/sign-in-protection-en.png) | ![On the phone](../../docs/screenshots/workbench/sign-in-protection-phone-de.png) |

The sign-in through a provider, switched on:

![Sign-in through a provider](../../docs/screenshots/workbench/sign-in-provider-de.png)

The page Users before a person is chosen, with the password switch:

![Users and password](../../docs/screenshots/workbench/users-lead-de.png)

## Approvals

`APPROVALS_AREA`, `<ApprovalsPage texts={texts} />` and `@basis-app/workbench/approvals.css`: what an AI assistant wants to change waits here until the person allows or denies it, with releases for a short time and the notifications of this device. It talks to `approvalRoutes` of `@basis-app/server` (`api`, default `/api/approvals`; `pushApi`, default `/api/push`). Everyone answers only for themselves, so an app also shows it on a page of its own for people without the Workbench; a notification opens it with `#<id>` of the request. The counter `approvals` gets the request of the person who asks: `approvals: async (request) => ({ todo: … })`. How it is wired: [`docs/guides/server.md`](../../docs/guides/server.md#7a-the-app-asks-the-person-itself).

| German                                                          | English                                                                    | Phone, after a release                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Approvals](../../docs/screenshots/workbench/approvals-de.png) | ![Approvals in English](../../docs/screenshots/workbench/approvals-en.png) | ![On the phone](../../docs/screenshots/workbench/approvals-phone-de.png) |

Under Notifications each device says when its last one was sent or failed, and devices that lost theirs stand in a list of their own. A browser that lost them switches them on again by itself when the page is opened; an app calls `renewPush(browserPush(), send)` when it starts to do so everywhere.

| German                                                                            | English                                                                                      |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Notifications](../../docs/screenshots/workbench/approvals-notifications-de.png) | ![Notifications in English](../../docs/screenshots/workbench/approvals-notifications-en.png) |

## Call log

`CALL_LOG_AREA` and `<CallsSettingsPage view={useCalls({ visible })} texts={texts} here={href("call-log")} />` with `@basis-app/workbench/calls.css`: what is kept of each call beside its line, where, how long and for whom, and the debug mode that keeps everything for a while. It needs `createCallsServer({ requests })`, whose rules bind the settings to the area `call-log`; the right for Calls alone does not open them. Pass `logHref` to `CallPage`, so that a call whose answer was not kept leads here.

The page of a failed call says why it failed, in the words of the package, and what one can do about it. The reason stands in the line of the log itself (at most 300 characters, secrets masked), so it is there whatever the call log keeps. Whether the connection has worked again since is read from the loaded calls. Pass `connectionHref={(pkg, connection) => …}` to `CallPage`, so that the advice leads to the connection. Details that were only in memory before a restart, or older than they are kept, are named as gone (`RequestLog.join` says so in `details.gone`).

![Call log](../../docs/screenshots/workbench/calls-settings-de.png)

## Maintenance mode

`MAINTENANCE_AREA`, `<MaintenancePage texts={texts} />` and `@basis-app/workbench/maintenance.css`: announce maintenance with a text, start and expected end, lock right now, sign everyone out, end it, and see who is signed in. It talks to `maintenanceRoutes` of `@basis-app/server` (`api`, default `/api/maintenance`). `<MaintenanceBar>` of `@basis-app/ui` shows the countdown to everyone. How it is wired: [`docs/manual/maintenance.md`](../../docs/manual/maintenance.md#for-developers).

| Off                                                                      | Announced                                                                                 | Phone                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![Maintenance mode](../../docs/screenshots/workbench/maintenance-de.png) | ![Announced, with the bar](../../docs/screenshots/workbench/maintenance-announced-de.png) | ![On the phone](../../docs/screenshots/workbench/maintenance-phone-en.png) |

## Work area

`WorkArea` is the place next to the Workbench where people work every day: `views` on the left, `list` in the middle, `page` on the right. Without `views` the list stands on the left (two columns); one column alone is not possible. The app names it (`name`), the widths are kept per person and device, and on a phone it goes one step at a time with the way back on top (`open`, `home`). With `support` (an address) "Support the project" stands at the bottom left, on a phone below the list; give it the same address as `sponsorUrl`.

![The work area of the showcase: floors, rooms, one room](../../docs/screenshots/workbench/work-area.png)

![The work area on the phone, "Support the project" below the list](../../docs/screenshots/workbench/work-area-phone-en.png)

## My account

**In an app, show it as a window**: `MyAccountDialog` takes the same options without `back`, plus `onClose`. `usePageBelow(router, isWindow, start)` keeps the page the person was on below it, also after a reload and when the address was opened directly ([guide](../../docs/guides/build-an-app.md#what-every-app-has)). `MyAccount` is what stands in it. `onAccount(answer)` tells the app of the account as loaded and after each change, for name and picture in the app bar.

**Picture**: chosen, cut in a circle and made small in the browser (256 pixels, without place and camera data); the server takes only PNG, JPEG and WebP and removes such data again. It shows where the server answers `picture` in `GET /api/account`.

![The initials beside the name, choosing a picture, the picture beside the name](../../docs/screenshots/workbench/account-picture.png)

One page that looks the same in every app, on the JSON routes of `@basis-app/server` (`accountRoutes`, the API key and passkey routes), in the three columns of the Workbench: groups on the left, their items in the middle, the chosen item on the right. **Account** (name, picture, language, e-mail address with the current password, my rights), **Security** (how I sign in myself: password, passkeys, second factor with QR code and recovery codes, my signed-in devices with "this device" and sign-out), right below it **Interfaces** (what programs may do in my name: connected apps, own API keys with the API documentation), **Display** (font size per device, the app's design, tips, reset columns), the app's own groups (a page, or `items` with a middle), and **About** (a page). Under Security's list: "1 active API key and 1 connected app may act in your name" with a link to Interfaces. On a phone one column at a time, with the way back on top. `hrefOf` makes groups and items links (they open without loading the page), `onSection(group, item)` keeps the choice in the address, `back` puts a way back above "My account", `hide` leaves out items the app does not serve (e.g. `["passkeys", "keys"]`). A step that needs a fresh sign-in (`code: "not-fresh"`) is confirmed in a window over the page (`ConfirmIdentity`), without one on `/signin/fresh?next=…` and back.

Packages each person connects for themselves (`code.instances: "user"`, e.g. their own calendar) appear under Interfaces, one item each, with the form of the package, "Connect", "Save" and "Disconnect"; only that person sees the details. Serve the routes with `accountPackagesRoutes` (`hide: ["packages"]` leaves them out):

```ts
import { accountPackagesRoutes } from "@basis-app/workbench/server";
import { userInstanceId } from "@basis-app/packages";
const own = accountPackagesRoutes({
  manager,
  actor: (r) => who(r),
  mayUse: (id, user) => rights.mayUse(user, id), // default: everyone
  // A first call soon, bundled (the event is one the package names in code.events):
  saved: (id, user) => runner.request(id, userInstanceId(user.id), "settings.saved", "saved"),
});
// handle: await own.handle(request) under /api/account/packages
```

![My account → Interfaces: a calendar of one's own](../../docs/screenshots/workbench/account-packages-de.png)

```tsx
import {
  MyAccount,
  MyLanguage,
  MyDesign,
  DeveloperModeSwitch,
  applyFontSize,
  readFontSize,
} from "@basis-app/workbench";
applyFontSize(readFontSize()); // once at start, on every page
<MyAccount
  texts={texts}
  language={<MyLanguage look={languages.look} choose={languages.choose} texts={texts} />}
  display={
    <>
      <MyDesign look={look.look} choose={look.choose} texts={texts} />
      <DeveloperModeSwitch texts={texts} />
    </>
  }
  discover={discover}
  apiDocs="/api/docs"
  section={group}
  item={item}
  hrefOf={(g, i) => `/account/${g}${i ? `/${i}` : ""}`}
  back={{ href: "/workbench", label: t("back-to-workbench") }}
  sections={[{ id: "absence", title: t("absence"), content: <Absence /> }]}
  about={{
    name: "Demo House",
    version,
    licence: "Apache-2.0",
    source: "https://example.org/demo/house",
  }}
/>;
// load @basis-app/workbench/account.css
```

"About" also opens as a window of its own, from the menu under the name (`about` of the app bar): `<AboutDialog texts={texts} app={about} logo={look.brand.logo} onClose={close} />`. It takes the same `about`, with `text`, `manual`, `releases`, `support` ("Support the project") and further `links` where the app has them.

![About the app](../../docs/screenshots/workbench/about-de.png)

![My account: Account → Name](../../docs/screenshots/workbench/account-de.png)

| Security                                                              | Interfaces                                                                | Phone                                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| ![Security](../../docs/screenshots/workbench/account-security-de.png) | ![Interfaces](../../docs/screenshots/workbench/account-interfaces-de.png) | ![My account on the phone](../../docs/screenshots/workbench/account-phone-en.png) |

## Rights

`RightsPage` is one table of who may do what ([why one table](../../docs/adr/0006-one-table-of-rights.md), `rightsRoutes` of `@basis-app/server` under `/api/rights`). Columns are the AI assistants, the API keys, the start of new ones and, on request, the people; rows are the packages with their connections, groups and tools, all folded at first, with sticky heads on both axes. Each cell has five marks: C create, R read, U update, D delete, X execute.

- `C` is allowed (an assistant asks first, except for reading), `C!` allowed without asking, a dashed `C 1/2` partly, `−C` not allowed. A dotted line under it: allowed here, but less holds in the end.
- A click is in effect at once and for everything below the row. Taking away and reading need no question; allowing a change asks once, names the tools, and offers "asks before each call" or "without asking". There is no save button.
- Every change is listed under "Last changes" and can be taken back.
- A tool that needs several rights at once (it does not say which it uses) has them together. A tool its package locks for AI assistants is allowed only on its own row.
- When an update of a package changes what a tool needs, its row shows old and new for each action, with "Accept".
- Allowing more needs a fresh sign-in; a window over the table asks for it, and the change then goes through.

`RIGHTS_AREA` places it under "settings", `createDemoRights()` (from `@basis-app/workbench/demo`) is a made-up home with a memory, and the styles are in `rights.css`. `moveToTable` on the server brings earlier read rules and levels into the table. `BlockCall` changes the same table.

```tsx
import { RIGHTS_AREA, RightsPage } from "@basis-app/workbench";
import "@basis-app/workbench/rights.css";

<RightsPage texts={texts} narrow={narrow} help="rights/" />;
```

![The table of rights](../../docs/screenshots/workbench/rights-en.png)

## Developer mode: timing

A switch for the own account (My account → Display) shows a panel at the bottom right: for every page and every request where the time went, from waiting in the browser, the line and the server phases (waiting, rights, store queries with their count, processing, JSON) to transfer, parsing and paint, summed per page and copied for support. The server sends `Server-Timing` only when the mode is on for the asking account; off, it costs one cached lookup per request. Store timing works with any store through `timedStore`.

```ts
// server
import { createTimer, createTimingServer, timedStore } from "@basis-app/workbench/server";
const timing = createTimingServer({ store, account: (r) => accountOf(r) }); // GET/PUT /api/account/developer-mode
const timer = createTimer({ enabled: timing.enabled });
const timedDb = timedStore(timer, appStore); // every call counts as a store query
const handler = timer.wrap(appHandler); // rights: timer.rights(() => check(...)); JSON: timer.json(value)

// browser
import { createMeasurement, TimingPanel, DeveloperModeSwitch } from "@basis-app/workbench";
const measurement = createMeasurement(); // use measurement.fetch for API calls, measurement.newPage() on navigation
{developerMode && <TimingPanel measurement={measurement} texts={texts} />}
<DeveloperModeSwitch texts={texts} onChange={setDeveloperMode} />
```

| Desktop                                                         | Phone                                                                              |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Timing panel](../../docs/screenshots/workbench/timing-de.png) | ![Timing panel on the phone](../../docs/screenshots/workbench/timing-phone-en.png) |

## Backup

The page "Keep data safe → Backup" on the routes of `@basis-app/server`'s backup part (`backupRoutes`, default `/api/backup`): back up now with progress and "What for?", the list with download, check and delete (several at once with one question), the notices, the test restore with its traffic light, schedule and retention (switching on only once the emergency sheet was downloaded), storage space and location, a slot for the off-site copy, and the restore on the running system with comparison and confirmation.

```ts
import { createBackupServer } from "@basis-app/workbench/server";

const backup = createBackupServer({
  state: async () => ({ status: await backups.status(), storage: await backups.storage() }),
  emergencySheetHref: "/workbench/encryption",
});
// rules: [...backup.rules], overview: [backup.overview]: notices and the test restore card
```

In the browser `<BackupPage texts={texts} emergencySheetHref="/workbench/encryption" />` with `@basis-app/workbench/backup.css`; `offsite={…}` fills the off-site slot. Demo answers: `demoBackupFetcher()` from `@basis-app/workbench/demo`.

## Demo data

`@basis-app/workbench/demo` holds the made-up answers of the demo house the Workbench's own tests and screenshots use: `DEMO_AREAS`, `DEMO_LOG`, `DEMO_VERSIONS`, `DEMO_HEALTH`, `DEMO_SERVICES`, `DEMO_ERRORS`, the tours and tips, and fetchers that answer the routes of a part (`demoPackagesFetcher()`, `demoAccountFetcher()`). For an app's tests, screenshots and previews; no real data.

```ts
import { DEMO_HEALTH, demoPackagesFetcher } from "@basis-app/workbench/demo";

<HealthPage texts={texts} fetcher={async () => Response.json(DEMO_HEALTH)} />;
<PackageList view={usePackages({ fetcher: demoPackagesFetcher() })} texts={texts} hrefOf={…} />;
```

The [showcase](../../examples/showcase/README.md) runs the server parts in the browser with these answers where a real machine is needed; how to build an app on the Workbench: [Build an app on basis-app](../../docs/guides/build-an-app.md).
