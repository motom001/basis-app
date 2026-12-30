# Start page, connection bar and new-version hint

**English** · [Deutsch](status.de.md)

Three things every app of the family shows, so that people always know where they are and what happens next (taken over from Ablago). They share one path: `GET /api/status`.

| Moment                               | `/api/status` answers                                                  | What people see                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The container starts                 | `503` `{ state: "starting", starting: true, step, progress, version }` | The start page "… is starting" with the steps done, now and next; open pages show the bar "is starting" |
| The start failed                     | `503` `{ state: "failed", … }`                                         | The start page names the step in plain words; the error itself goes only to the log                     |
| The app runs                         | `200` `{ state: "running", version, maintenance, … }`                  | Nothing, or the maintenance banner                                                                      |
| Server unreachable (update, restart) | nothing, or a proxy's `502`/`503`/`504`                                | A red bar at the top: "can't be reached right now. Next try in 10 s." with "Try now"                    |
| Back again                           | `200`                                                                  | A green bar for 8 seconds: "is reachable again"                                                         |
| Another version runs                 | `200` with another `version`                                           | A blue bar: "A new version is there" with "Reload page"                                                 |

![Start page during the migrations](../screenshots/status/start-en.png)

![Red bar while the app is unreachable](../screenshots/status/bar-down-de.png)

![Hint at a new version](../screenshots/status/bar-new-de.png)

## Server: open the port first (#155)

```ts
import { Startup, listenEarly, nodeListener, Maintenance } from "@basis-app/server";

const startup = new Startup({
  appName: "Ablago",
  version,
  onError: (e, step) => log.error(step, e),
});
const early = await listenEarly(startup, { port: 3000, trust });

startup.step("database");
startup.step("migrations", { done: 0, total: migrations.length });
// … startup.progress(i, migrations.length) after each one
startup.step("services");

const maintenance = new Maintenance({ settings, endOtherSessions, version });
early.serve(nodeListener(appHandler)); // same port, no gap
```

- The built-in steps are `prepare`, `database`, `migrations`, `services`; pass `steps` with your own keys and titles (`{ en, de }`).
- The page has no script and reloads itself every 3 seconds (30 after a failure). Every API path, file and write answers `503` with `Retry-After`, so Docker, proxies and the connection bar wait.
- After `startup.fail(error)` keep the process running for a few minutes so the page can tell why, then exit with code 1 and let the container restart.
- Apps with their own server (Fastify): call `await early.close()` right before your own `listen`.
- Give `Maintenance` the same `version`: the running app then reports it in `/api/status`.

## Browser: the bar (#153, #154)

```tsx
import {
  browserReachability,
  watchedFetch,
  watchPage,
  ConnectionBar,
  CONNECTION_BAR_TEXTS_DE,
} from "@basis-app/ui";
import "@basis-app/ui/parts.css";

export const reachability = browserReachability({ clientVersion: import.meta.env.VITE_VERSION });
export const api = watchedFetch(reachability); // use it for every request of the page
watchPage(reachability); // every 30 seconds, focus, online, missing files under /assets/

<ConnectionBar reachability={reachability} appName="Ablago" texts={CONNECTION_BAR_TEXTS_DE} />;
```

- `watchedFetch` marks an outage at the first request without connection or with a proxy's `502`/`503`/`504`, instead of an error message. Maintenance mode's `503` brings its status and is no outage.
- `watchPage` asks for the status every 30 seconds while the page is visible (`pollMs`, 0 turns it off), so a lost server or a new version shows without a click. A status request without an answer counts as an outage after 10 seconds.
- **Every build needs its own version.** The hint compares versions, and `package.json` keeps the same one between two releases. Images of the `next` channel therefore take `APP_VERSION` from the image workflow ([build arguments](ci.md)) for the page (`clientVersion`) and for `/api/status`.
- The retry runs every 10 seconds; pass `retryMs: (attempt) => …` for another rhythm.
- Without `clientVersion`, the first version the status reports counts.
- `reloadOnce()` reloads without asking, at most once a minute, for pages where nothing gets lost (a wizard whose state lives in the browser).

## Workbench overview

Give the overview the same fetch and reachability, so a restart shows the bar instead of "The overview could not be loaded":

```tsx
const overview = useOverview(overviewApi("/api/workbench", api), open, { reachability });
```

- While the server is away, the overview does not reload on focus; once it is back it checks again by itself.
- A failed reload keeps what was shown and says why, in yellow: unreachable, maintenance, signed out, no right, or a server error. Red only when nothing could be shown at all.
- The version card says why the update state is unknown: updates are not checked, or the check failed.

![Overview while the server is away](../screenshots/status/overview-unreachable-de.png)
