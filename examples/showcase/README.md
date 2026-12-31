# Showcase

An app built on basis-app, to look at and try: the three-column frame, the Workbench with the app's own areas next to the standard ones, the building blocks of `@basis-app/ui`, tours and tips, the status banners, the log, versions with the update check, reported errors and packages. Made-up data only (a demo house).

**English** · [Deutsch](README.de.md)

![The showcase: overview of the Workbench](../../docs/screenshots/showcase/overview-de.png)

| Rooms, the app's own area                                                  | Connection bar while the server is away                                                        | Phone                                                        |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Rooms, the app's own area](../../docs/screenshots/showcase/rooms-en.png) | ![Connection bar while the server is away](../../docs/screenshots/showcase/blocks-down-en.png) | ![Phone](../../docs/screenshots/showcase/phone-rooms-de.png) |

## Open it

- **In the browser, nothing to install:** <https://motom001.github.io/basis-app/showcase/>
- **With Docker, with real users:** `docker run --rm -p 8080:8080 -v showcase-data:/data ghcr.io/motom001/basis-app-showcase:next`, then open <http://localhost:8080> and sign in as `demo@example.org` with the password the first start prints (`docker logs`).
- **From the sources:** `npm install`, then `npm run dev -w examples/showcase`.

On GitHub Pages there is no server behind it and no sign-in: whoever opens the page manages everything, and everything stays in that browser (`localStorage`); Workbench → Users shows made-up people. The Docker image adds a small server (`server/main.ts`, `@basis-app/server` with one SQLite file in `/data`): sign-in, users, rights to manage per area, absence, devices and system accounts are real there, so you see how they are set up. The rest still runs in the browser with made-up data. "Start again" in the bar on top removes it. The update check under "Versions" is the only thing that goes out, and only when you press the button: it asks GitHub, npm and endoflife.date, like an installed app would.

Connecting an AI assistant over OAuth is shown by the [demo pantry](../demo/README.md) (also as a Docker image).

## What to try

| Where                      | Try                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                   | Cards and notices of every area; acknowledge the yellow one, then undo it                                                              |
| Rooms                      | The app's own area: add, change and remove a room; the save bar, the count in the navigation, the log                                  |
| Building blocks            | Buttons, notices, tags, facts, the save bar; click through the setup of an app; play the server for the connection bar; throw an error |
| Assistant (bottom right)   | Tips, a search in the manual, and Ask with a canned answer marked as an example                                                        |
| Tours, Tips                | Start the tour "First look"; write your own tour or tip                                                                                |
| Designs, Region, Languages | Your own colours and logo, time zone and formats, the language                                                                         |
| Log                        | What the app did, with debug mode; every request in the tab goes through it                                                            |
| Versions                   | Version, components and licences; "Check for newer versions"                                                                           |
| Errors                     | The error you threw under Building blocks, grouped, as a GitHub issue                                                                  |
| Packages                   | Installed packages, catalogues, the install plan with its preview                                                                      |
| Phone                      | Narrow the window below 768 px: one column at a time, with the way back on top                                                         |

## How it is built

Everything below `<App>` is written as it would be against a real server: the pages call `fetch("/api/…")`. Only [`src/main.tsx`](src/main.tsx) differs. It puts the server parts of `@basis-app/workbench` into the tab, behind `fetch`, and gives them browser-side ports:

| Port      | On a real server                 | In the showcase                                             |
| --------- | -------------------------------- | ----------------------------------------------------------- |
| Store     | `store.settings` of the database | `localStorage` ([`store.ts`](src/browser/store.ts))         |
| Rights    | the signed-in account's areas    | everyone is full admin, no sign-in                          |
| Log       | ring buffer per process, stdout  | ring buffer in the tab, the browser console                 |
| Transport | HTTP                             | `fetch` inside the tab ([`fetch.ts`](src/browser/fetch.ts)) |

The composition is in [`src/browser/server.ts`](src/browser/server.ts): `createWorkbenchServer`, `createLogServer`, `createVersionsServer`, `createErrorsServer`, `createDiscoverServer` and the app's own part [`rooms.ts`](src/browser/rooms.ts), in the same order as on a server (the Workbench's own routes, the guard, then the parts). Health, connected services and packages need a real machine and come from the made-up answers in `@basis-app/workbench/demo`. The few Node.js imports of the server parts get stand-ins ([`node.ts`](src/browser/node.ts)) that fail loudly if they are ever called.

Log and reported errors live in the tab's memory, like in a server process: reloading the page empties them. Settings, designs, rooms, tours and tips stay.

How to build your own app this way: [Build an app on basis-app](../../docs/guides/build-an-app.md).

## Build

```sh
npm run build -w examples/showcase             # dist/ for the root of a host
BASE=/basis-app/showcase/ npm run build -w examples/showcase   # for GitHub Pages
docker build -f examples/showcase/Dockerfile -t basis-app-showcase .
npm run serve -w examples/showcase              # the image's server on dist/, port 8080 (build ui and server first)
```

Two workflows build it on ready pull requests and publish it from `main`: [`website.yml`](../../.github/workflows/website.yml) the site to GitHub Pages behind the [website of the family](../../website/README.md), [`showcase.yml`](../../.github/workflows/showcase.yml) the image to `ghcr.io/motom001/basis-app-showcase:next`.
