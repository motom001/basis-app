# Maintenance mode

**English** · [Deutsch](maintenance.de.md)

Before an update or a restore, nobody should be working at the same time – otherwise changes get lost. Maintenance mode takes care of this in two stages. It comes from Ablago; `@basis-app/server` holds the logic and the routes, `@basis-app/workbench` the page and `@basis-app/ui` the notice bar.

![Maintenance mode in the Workbench](../screenshots/workbench/maintenance-en.png)

## Switching on

1. Optionally enter a **text for everyone** (at most 200 characters), e.g. "Update to the new version".
2. Choose the **start** – template is _now + 30 minutes_; **+15 min**, **+30 min** and **+1 hr** set it quickly from now. At this time everyone else is signed out. It may not be in the past and at most 24 hours in the future, because from the announcement onwards only people who may administer can sign in.
3. Optionally the **expected end** – it must be after the start.
4. **Announce maintenance**.

## Lock right now

For emergencies, e.g. a **security incident** (a password or device has fallen into the wrong hands, you see unknown sign-ins): **Lock right now** skips the announcement.

- All other sessions end at once, including those of other admins.
- The interface answers with **503**.
- You yourself stay signed in.

Text and expected end are taken over if you filled them in. The log says `maintenance.locked`, the state `lockedNow` – so you can tell it apart from an announced maintenance. Then tidy up calmly and **End maintenance**.

## Stage 1: announced

- Everyone signed in sees a banner with a countdown and can still save.
- Only people who may administer can sign in anew; the sign-in page shows the notice.

![Announced: the bar with the countdown](../screenshots/workbench/maintenance-announced-en.png)

![The notice on the sign-in page](../screenshots/workbench/maintenance-signin-de.png)

## Stage 2: active

At the chosen start – or at once with **Sign everyone out now** or **Lock right now**:

- All sessions except yours end (others who administer can sign in again).
- AI assistants (`/mcp`), also those already connected, the REST API (`/rest/v1`) and an app's own interface (`/api/v1/`) answer with **503** and `Retry-After` (seconds until the expected end, otherwise 15 minutes). Signed-in people who may not administer get the same answer. Connected AI assistants stay approved and go on after maintenance. A call that already runs is still finished.
- Background work that the app or its packages registered pauses, and resumes after switching off.

## Signal to other systems

`GET /api/status` is readable without signing in, so Home Assistant, monitoring or an MCP client can tell planned maintenance from a fault:

```json
{
  "maintenance": "announced",
  "start": "2026-10-29T10:30:00.000Z",
  "end": "2026-10-29T12:00:00.000Z",
  "text": "Update",
  "secondsUntilStart": 1800
}
```

`maintenance` is `off`, `announced` or `active`. The MCP endpoint answers with the same body plus a readable `message`, status 503 and `Retry-After`.

## Switching off

**End maintenance** switches the mode off; everyone can sign in again and background work continues. The mode survives a restart – after an update it is still on until you end it.

> **Automatically:** An app may switch maintenance mode on by itself, e.g. Ablago when free storage reaches the set limit (5 minutes' notice, text "Storage space limit reached"). It only does so while maintenance is off and never ends it by itself.

On, off and signing out are recorded in the log (`maintenance.*`).

> **Before every update:** Back up first. Then announce maintenance, update from the start, check briefly, then **End maintenance**.

## For developers

```ts
import { chain, createMaintenance, pageRoutes } from "@basis-app/server";

const maintenance = createMaintenance({
  store,
  sessions,
  log: audit,
  clock: Date.now,
  site: "Demo",
  brand: true, // the app's colours and mark on the page for those turned away
  version,
  timeZone: async () => (await workbench.region()).timeZone,
});
await maintenance.start(); // before the port opens: a maintenance from before a restart holds from the first request
maintenance.maintenance.registerPausable({ name: "mail fetch", pause, resume });

const pages = pageRoutes({ …, notice: maintenance.notice }); // the notice on the sign-in page
const handler = chain(maintenance.gate, pages, oauthRoutes(oauth), mcp, api /* … */); // the gate first
// in `api`, after `workbench.guard(request)`: maintenance.routes(request, info)
```

`gate` answers `/api/status`, turns programs away while maintenance is active, and signs out again whoever may not administer and signed in after the announcement, by password, passkey or provider. They read why on a page; a request of a script gets the 503 answer. An app with accounts of its own puts the parts together itself: `Maintenance`, `maintenanceRoutes` and `maintenanceSessions`.

```tsx
import { MaintenanceBar, MAINTENANCE_BAR_TEXTS_DE } from "@basis-app/ui";
import { MAINTENANCE_AREA, MaintenancePage } from "@basis-app/workbench";
import "@basis-app/workbench/maintenance.css";

// above everything, for everyone signed in
<MaintenanceBar
  admin={isAdmin}
  href="/workbench/maintenance-mode"
  onSignedOut={() => location.assign("/signin")}
  texts={MAINTENANCE_BAR_TEXTS_DE}
/>;
// the area: MAINTENANCE_AREA in the list of areas, rule("*", "/api/maintenance*", "maintenance-mode") on the server
<MaintenancePage texts={texts} narrow={narrow} />;
```

`apiPrefixes` names other paths of the machine interface; they are locked for admins too. The state is kept under the settings key `maintenance.state` and read again on every check, so several processes agree.
