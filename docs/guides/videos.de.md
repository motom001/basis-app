# Videos

[English](videos.md) · **Deutsch**

Kurze Videos zeigen, wie etwas in einer App geht. Die App sagt, was zu sehen sein soll, und basis-app nimmt es auf, in Deutsch und Englisch, und legt es auf [cdn.basis-app.de](https://cdn.basis-app.de/), wo die Videos aller Apps zusammen zu finden sind. Diese Anleitung ist für Dana, wenn die eigene App oder ein Paket davon gezeigt werden soll. Keine App braucht Videos, und [nichts steht nur in einem Video](website-and-readme.de.md#videos).

## So läuft es

| Wer       | Macht was                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Die App   | Hat einen Ordner mit der Liste ihrer Videos, dem Skript und ausgedachten Daten und probiert die Aufnahme in ihren Pull Requests    |
| basis-app | Schaut jeden Dienstag, welche App eine neue Version hat, nimmt deren Videos mit dieser Version auf und lädt sie hoch               |
| Niemand   | Nimmt von Hand auf oder braucht das Passwort des Webspace. Das kennt nur der Job, der hochlädt, und dort läuft kein Code einer App |

Wenn ein Video misslingt, bleibt das alte online, und die nächste Woche versucht es wieder. Damit es nicht so weit kommt, probiert die App ihr Skript immer, wenn sich etwas auf dem Bildschirm ändert.

## Was die App mitbringt

Einen Ordner, üblicherweise `docs/videos`:

```text
docs/videos/
  videos.json     welche Videos es gibt, mit ihren Texten
  script.mjs      was angeklickt wird
  compose.yml     wie die App dafür startet, mit ausgedachten Daten
```

Der [Ordner der Vorführung](../../examples/showcase/videos) ist ein vollständiges Beispiel.

### Die Liste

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

| Feld      | Bedeutung                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | Name der Datei und Ende der Adresse. Sie bleibt, denn die Leute teilen sie.                                                            |
| `area`    | `start` (erste Schritte), `use` (benutzen), `manage` (verwalten), `connect` (andere Systeme) oder `packages` (Pakete)                  |
| `since`   | Version der App, ab der es so geht wie gezeigt                                                                                         |
| `device`  | Freiwillig: `web` (die Vorgabe), `phone` (eine Webseite auf kleinem Bildschirm), `ios`, `android` oder `home-assistant`                |
| `package` | Freiwillig, für ein Video über ein Paket der App: `{ "id": "calendar", "de": "Kalender", "en": "Calendar" }`                           |
| `manual`  | Freiwillig: die Seite im Handbuch, die dasselbe erklärt                                                                                |
| `steps`   | Was passiert, je ein kurzer Satz. Er steht über dem Bild, und auf der Seite führt ein Klick dorthin. Beide Sprachen haben gleich viele |

### Das Skript

```js
/** Einmal je Sprache, vor dem ersten Video und ohne Aufnahme: Konten, Anmeldung, Daten. */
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

`page` ist die Seite von [Playwright](https://playwright.dev/docs/api/class-page). Dazu kommen:

| Hilfe                              | Macht                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `t(deutsch, englisch)`             | Der Text in der Sprache, die gerade aufgenommen wird                   |
| `step(n)`                          | Beginnt Schritt `n`: Ab hier steht sein Satz über dem Bild             |
| `click`, `type`, `select`          | Bewegen erst den Zeiger dorthin, damit man sieht, wo etwas passiert    |
| `move(ziel)`, `scroll`, `pause(…)` | Nur auf etwas zeigen, die Seite bewegen, so viele Millisekunden warten |
| `base`, `language`                 | Adresse der App und `de` oder `en`                                     |

- **Die Videos folgen aufeinander,** in der Reihenfolge der Liste, und bleiben angemeldet. Was eines anlegt, findet das nächste vor.
- **Wartezeit wird von selbst herausgeschnitten.** Ein langsamer Import braucht keinen Trick.
- **Nur ausgedachte Daten,** wie überall in der Familie.

### Der Start

`compose.yml` startet die App im Image ihrer Version. `VERSION` und `PORT` werden mitgegeben, und `build` ist für die Probe im Pull Request da:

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

Die App startet für jede Sprache neu und wird danach weggeworfen. Binde keine Ordner von außen ein und gib jedem Dienst einen Healthcheck: Die Aufnahme beginnt, wenn alle gesund sind.

## Videos von Handys und anderen Systemen

Was im Browser läuft, wird aufgenommen. Eine App für iOS oder Android oder die Einrichtung in Home Assistant nimmst du selbst auf, und die fertige Datei kommt in die Liste. Ergänze in **beiden** Sprachen `file` und `times`:

```json
"file": "https://github.com/motom001/basis-app/releases/download/videos/setup-de.mp4",
"times": [0, 6.5, 14]
```

`file` ist eine `.mp4` im Ordner neben der Liste, oder besser eine an einem Release eines unserer Repositorys, damit das Repository klein bleibt. `times` sagt, bei welcher Sekunde jeder Schritt beginnt. Die Datei bekommt dieselbe Form wie die anderen: höchstens Full HD und ohne das, was ein Handy hineinschreibt, zum Beispiel den Ort der Aufnahme. Bevor du sie abgibst, schau sie auf Namen, Nachrichten und Adressen durch.

## Ausprobieren

Solange du am Skript schreibst, lass es gegen die App auf deinem Rechner laufen. Du brauchst Node.js und ffmpeg:

```sh
git clone https://github.com/motom001/basis-app && cd basis-app/scripts/videos
npm ci && npx playwright install chromium
VIDEOS_BASE=http://localhost:8080 node record.mjs ~/demo-pantry/docs/videos ~/videos --only add-a-room
node cut.mjs ~/videos ~/demo-pantry/docs/videos
```

Die Videos liegen dann in `~/videos/out`. Ohne `VIDEOS_BASE` startet die App aus `compose.yml`, mit `--build` aus ihren Quellen.

**Im Pull Request** macht ein Workflow der App dasselbe und hebt die Videos eine Woche am Lauf auf. Hochgeladen wird nichts:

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

Nimm die Ordner deiner Oberfläche mit in `paths` auf, damit ein geänderter Knopf hier auffällt und nicht erst nach der Veröffentlichung.

## Mitmachen

Trag die App in basis-app in [`scripts/videos/apps.json`](../../scripts/videos/apps.json) ein, mit Repository, Logo und Adressen. `tag` ist das, was in den Tags ihrer Releases vor der Version steht (ohne Angabe `v`), `folder` der Ordner, wenn er nicht `docs/videos` heißt. Das nächste Release mit diesem Ordner bringt die Videos online.

Wenn es eilt, startet jemand mit Schreibrecht in basis-app [Publish videos](https://github.com/motom001/basis-app/actions/workflows/videos-publish.yml) von Hand, mit der ID der App.

Ein Video, das aus der Liste verschwindet, verschwindet auch aus der Übersicht. Seine Datei bleibt auf dem Webspace, damit ein Link in einem älteren Handbuch weiter funktioniert.

## Die Seite

[cdn.basis-app.de](https://cdn.basis-app.de/) entsteht aus den Listen aller Apps, in Deutsch und Englisch ([`scripts/videos/site`](../../scripts/videos/site)):

![Die Seite eines Videos, rechts seine Schritte](../screenshots/videos/page-de.png)

- **Übersicht** mit einer Suche in Titeln, Texten und Schritten und mit Filtern für App, Thema, Gerät, Stichwort und die Version, die jemand benutzt.
- **Eine Seite für jedes Video**, `https://cdn.basis-app.de/<app>/<id>/`: Schritte zum Anspringen, Teilen ab der aktuellen Stelle, die Datei zum Herunterladen, der Weg ins Handbuch und eine Meldung, die Video und Stelle schon nennt.
- **Für andere Webseiten** dieselbe Adresse mit `embed/` am Ende, nur das Video in einem Rahmen.
- **Alle dürfen die Videos verwenden,** unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), mit dem Namen der App und einem Link auf ihre Webseite. Deshalb zeigt ein Video nichts, was jemand anderem gehört.

Ablago nimmt selbst auf und hat seine Videos auf [cdn.ablago.app](https://cdn.ablago.app/). Einmal in der Woche übernimmt die Seite deren Liste und zeigt sie von dort.

## Der Webspace

Für Mo: So ist der Webspace angebunden. Das Repository hat diese Werte; die ersten beiden dürfen Variable oder Secret sein:

| Name           | Enthält                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------ |
| `CDN_HOST`     | Den FTP-Server mit dem Namen, der in seinem Zertifikat steht, nicht mit `cdn.basis-app.de` |
| `CDN_USER`     | Einen eigenen Benutzer, dessen Startordner der Ordner von `cdn.basis-app.de` ist           |
| `CDN_PASSWORD` | Das Passwort, immer als Secret                                                             |

Unter `videos/` hat jede App ihren Ordner mit `videos.json`, `de/` und `en/`. Ein Hochladen löscht nie etwas: Der Webspace hat dort eigene Dateien, darunter die für sein Zertifikat.
