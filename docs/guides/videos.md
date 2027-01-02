# Videos

**English** · [Deutsch](videos.de.md)

Short videos show how something is done in an app. The app says what is to be seen, and basis-app records it, in German and English, and puts it on [cdn.basis-app.de](https://cdn.basis-app.de/en/), where all apps are found together. This guide is for Dana, whose app, or a package of it, is to be shown. No app needs videos, and [nothing stands only in a video](website-and-readme.md#videos).

## How it works

| Who       | Does what                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The app   | Keeps a folder with the list of its videos, the script and made-up data, and tries the recording in its pull requests              |
| basis-app | Looks every Tuesday which app has a new release, records its videos from that release and uploads them                             |
| Nobody    | Records by hand or needs the password of the web space. It is known only to the job that uploads, and no code of an app runs there |

When a video fails, the old one stays online, and the next week tries again. So that it does not come to that, the app tries its script whenever something on the screen changes.

## What the app brings

A folder, usually `docs/videos`:

```text
docs/videos/
  videos.json     which videos there are, with their texts
  script.mjs      what is clicked
  compose.yml     how the app starts for it, with made-up data
```

The [folder of the showcase](../../examples/showcase/videos) is a complete example.

### The list

```json
[
  {
    "id": "add-a-room",
    "area": "start",
    "since": "1.2.0",
    "manual": {
      "de": "https://example.org/handbuch/raeume.html",
      "en": "https://example.org/en/manual/rooms.html"
    },
    "de": {
      "title": "Einen Raum anlegen",
      "short": "Ein Raum kommt in die Liste.",
      "text": "Ausführlich, was zu sehen ist und wofür es gut ist.",
      "tags": ["Räume"],
      "steps": ["Den Bereich öffnen", "Den Raum anlegen"]
    },
    "en": {
      "title": "Add a room",
      "short": "A room gets into the list.",
      "text": "What is to be seen in detail, and what it is good for.",
      "tags": ["Rooms"],
      "steps": ["Open the area", "Add the room"]
    }
  }
]
```

| Field     | Meaning                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | Name of the file and end of the address. It stays, because people share it.                                                               |
| `area`    | `start` (getting started), `use`, `manage`, `connect` (other systems) or `packages`                                                       |
| `since`   | Version of the app from which on it works as shown                                                                                        |
| `device`  | Optional: `web` (the default), `phone` (a web page on a small screen), `ios`, `android` or `home-assistant`                               |
| `package` | Optional, for a video about a package of the app: `{ "id": "calendar", "de": "Kalender", "en": "Calendar" }`                              |
| `manual`  | Optional: the page of the manual that explains the same                                                                                   |
| `steps`   | What happens, one short sentence each. It stands above the picture, and on the page a click leads to it. Both languages have equally many |

### The script

```js
/** Once for each language, before the first video and without a recording: accounts, sign-in, data. */
export async function prepare({ page }) {
  await page.goto("/");
}

export const films = {
  async "add-a-room"({ page, t, step, click, type }) {
    await page.goto("/rooms");
    await step(1);
    await click(page.getByRole("link", { name: t("Räume", "Rooms") }));
    await step(2);
    await type(page.getByLabel(t("Name", "Name")), t("Werkstatt", "Workshop"));
  },
};
```

`page` is the page of [Playwright](https://playwright.dev/docs/api/class-page). With it come:

| Help                                 | Does                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `t(german, english)`                 | The text in the language that is being recorded                          |
| `step(n)`                            | Begins step `n`: its sentence stands above the picture from here on      |
| `click`, `type`, `select`            | Move the pointer there first, so that people see where something happens |
| `move(target)`, `scroll`, `pause(…)` | Only point at something, move the page, wait so many milliseconds        |
| `base`, `language`                   | Address of the app and `de` or `en`                                      |

- **The videos follow one after the other** in the order of the list and stay signed in. What one adds, the next one finds.
- **Waiting is cut out by itself.** A slow import needs no trick.
- **Only made-up data,** as everywhere in the family.

### The start

`compose.yml` starts the app in the image of its release. `VERSION` and `PORT` are given, and `build` is there for the trial in a pull request:

```yaml
services:
  app:
    image: ghcr.io/example/demo-pantry:${VERSION:-latest}
    build: ../..
    ports: ["${PORT}:8080"]
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:8080/api/status"]
      interval: 2s
      retries: 60
```

The app starts anew for each language and is thrown away afterwards. Keep no folders outside, and give every service a health check: the recording begins when all of them are well.

## Videos of phones and other systems

What runs in a browser is recorded. An app for iOS or Android, or the setup in Home Assistant, is recorded by you, and the finished file goes into the list. Add `file` and `times` to **both** languages:

```json
"file": "https://github.com/motom001/basis-app/releases/download/videos/setup-de.mp4",
"times": [0, 6.5, 14]
```

`file` is an `.mp4` in the folder beside the list, or better one at a release of a repository of ours, so that the repository stays small. `times` says at which second each step begins. The file is brought into the same form as the others: at most Full HD, and without what a phone writes into it, such as the place it was recorded at. Before you hand it over, look at it for names, messages and addresses.

## Try it

While you write the script, let it run against the app on your computer. You need Node.js and ffmpeg:

```sh
git clone https://github.com/motom001/basis-app && cd basis-app/scripts/videos
npm ci && npx playwright install chromium
VIDEOS_BASE=http://localhost:8080 node record.mjs ~/demo-pantry/docs/videos ~/videos --only add-a-room
node cut.mjs ~/videos ~/demo-pantry/docs/videos
```

The videos then lie in `~/videos/out`. Without `VIDEOS_BASE` the app starts from `compose.yml`, with `--build` from its sources.

**In the pull request** a workflow of the app does the same and keeps the videos at the run for a week. Nothing is uploaded:

```yaml
name: Videos
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, labeled]
    paths: ["docs/videos/**", ".github/workflows/videos.yml"]
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  videos:
    uses: motom001/basis-app/.github/workflows/videos.yml@<commit> # workflows/v2.5.0
    with:
      build: true
```

Add the folders of your screens to `paths`, so that a changed button is noticed here and not after the release.

## Take part

Add the app to [`scripts/videos/apps.json`](../../scripts/videos/apps.json) in basis-app, with its repository, its logo and its addresses. `tag` is what stands before the version in the tags of its releases (`v` when left out), `folder` the folder when it is not `docs/videos`. The next release with that folder brings the videos online.

If it is urgent, somebody who may write in basis-app starts [Publish videos](https://github.com/motom001/basis-app/actions/workflows/videos-publish.yml) by hand with the id of the app.

A video that leaves the list also leaves the overview. Its file stays on the web space, so that a link in an older manual keeps working.

## The page

[cdn.basis-app.de](https://cdn.basis-app.de/en/) is made from the lists of all apps, in German and English ([`scripts/videos/site`](../../scripts/videos/site)):

![The page of a video, with its steps on the right](../screenshots/videos/page-en.png)

- **Overview** with a search through titles, texts and steps, and filters for app, topic, device, keyword and the version somebody uses.
- **A page for each video**, `https://cdn.basis-app.de/en/<app>/<id>/`: steps to jump to, sharing from the current moment, a file to download, the way to the manual and a report that already names the video and the moment.
- **For other websites** the same address with `embed/` at the end, only the video in a frame.
- **Everybody may use the videos** under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with the name of the app and a link to its website. So a video shows nothing that belongs to somebody else.

Ablago records for itself and keeps its videos at [cdn.ablago.app](https://cdn.ablago.app/en/). Once a week the page takes over their list and shows them from there.

## The web space

For Mo: how the web space is connected. The repository has these values; each of the first two may be a variable or a secret:

| Name           | Holds                                                                                |
| -------------- | ------------------------------------------------------------------------------------ |
| `CDN_HOST`     | The FTP server by the name that stands in its certificate, not by `cdn.basis-app.de` |
| `CDN_USER`     | A user of its own, whose start folder is the folder of `cdn.basis-app.de`            |
| `CDN_PASSWORD` | The password, always a secret                                                        |

Below `videos/` each app has its folder with `videos.json`, `de/` and `en/`. An upload never deletes anything: the web space keeps files of its own there, among them those for its certificate.
