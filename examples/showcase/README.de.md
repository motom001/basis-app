# Vorführung

Eine App auf basis-app zum Anschauen und Ausprobieren: die dreispaltige Ansicht, die Werkbank mit den eigenen Bereichen der App neben den Standardbereichen, die Bausteine von `@basis-app/ui`, Rundgänge und Tipps, die Statusleisten, das Protokoll, Versionen mit der Update-Suche, gemeldete Fehler und Pakete. Nur ausgedachte Daten (ein Demo-Haus).

[English](README.md) · **Deutsch**

![Die Vorführung: Übersicht der Werkbank](../../docs/screenshots/showcase/overview-de.png)

| Räume, der eigene Bereich der App                                                  | Verbindungsleiste, solange der Server fehlt                                                        | Handy                                                        |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Räume, der eigene Bereich der App](../../docs/screenshots/showcase/rooms-en.png) | ![Verbindungsleiste, solange der Server fehlt](../../docs/screenshots/showcase/blocks-down-en.png) | ![Handy](../../docs/screenshots/showcase/phone-rooms-de.png) |

## Öffnen

- **Im Browser, ohne Installation:** <https://motom001.github.io/basis-app/showcase/>
- **Mit Docker, mit echten Benutzern:** `docker run --rm -p 8080:8080 -v showcase-data:/data ghcr.io/motom001/basis-app-showcase:next`, dann <http://localhost:8080> öffnen und als `demo@example.org` mit dem Passwort anmelden, das der erste Start ausgibt (`docker logs`).
- **Aus den Quellen:** `npm install`, dann `npm run dev -w examples/showcase`.

Auf GitHub Pages steht kein Server dahinter und es gibt keine Anmeldung: Wer die Seite öffnet, verwaltet alles, und alles bleibt in diesem Browser (`localStorage`); Werkbank → Benutzer zeigt ausgedachte Personen. Das Docker-Image bringt einen kleinen Server mit (`server/main.ts`, `@basis-app/server` mit einer SQLite-Datei in `/data`): Dort sind Anmeldung, Benutzer, Verwaltungsrechte je Bereich, Vertretung, Geräte und Systemkonten echt, damit du siehst, wie man sie einrichtet. Der Rest läuft weiter im Browser mit ausgedachten Daten. „Neu beginnen“ in der Leiste oben entfernt es. Nur die Update-Suche unter „Versionen“ fragt draußen nach, und nur, wenn du den Knopf drückst: bei GitHub, npm und endoflife.date, wie es eine installierte App auch tut.

Das Verbinden eines KI-Assistenten über OAuth zeigt die [Demo-Vorratskammer](../demo/README.de.md) (auch als Docker-Image).

## Was du ausprobieren kannst

| Wo                        | Ausprobieren                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Übersicht                 | Karten und Hinweise aller Bereiche; den gelben zur Kenntnis nehmen und wieder zurückholen                            |
| Räume                     | Der eigene Bereich der App: Raum anlegen, ändern, entfernen; Speicherleiste, Zähler in der Navigation, Protokoll     |
| Bausteine                 | Schaltflächen, Hinweise, Marken, Fakten, Speicherleiste; den Server für die Verbindungsleiste spielen; Fehler werfen |
| Assistent (unten rechts)  | Tipps, Suche im Handbuch und Fragen mit einer ausgedachten, als Beispiel gekennzeichneten Antwort                    |
| Rundgänge, Tipps          | Den Rundgang „Erster Blick“ starten; eigene Rundgänge und Tipps schreiben                                            |
| Designs, Region, Sprachen | Eigene Farben und Logo, Zeitzone und Formate, die Sprache                                                            |
| Protokoll                 | Was die App getan hat, mit Debug-Modus; jede Anfrage im Tab läuft hindurch                                           |
| Versionen                 | Version, Bestandteile und Lizenzen; „Nach neueren Versionen suchen“                                                  |
| Fehler                    | Der Fehler, den du unter Bausteine geworfen hast, gruppiert, als GitHub-Issue                                        |
| Pakete                    | Installierte Pakete, Kataloge, der Installationsplan mit seiner Vorschau                                             |
| Handy                     | Fenster schmaler als 768 px: eine Spalte nach der anderen, mit dem Weg zurück oben                                   |

## Wie sie gebaut ist

Alles unterhalb von `<App>` ist so geschrieben, wie es gegen einen echten Server wäre: Die Seiten rufen `fetch("/api/…")` auf. Nur [`src/main.tsx`](src/main.tsx) ist anders. Es setzt die Serverteile von `@basis-app/workbench` in den Tab, hinter `fetch`, und gibt ihnen Ports für den Browser:

| Port      | Auf einem echten Server              | In der Vorführung                                   |
| --------- | ------------------------------------ | --------------------------------------------------- |
| Store     | `store.settings` der Datenbank       | `localStorage` ([`store.ts`](src/browser/store.ts)) |
| Rights    | die Bereiche des angemeldeten Kontos | alle sind Voll-Admin, keine Anmeldung               |
| Log       | Ringpuffer je Prozess, stdout        | Ringpuffer im Tab, die Browser-Konsole              |
| Transport | HTTP                                 | `fetch` im Tab ([`fetch.ts`](src/browser/fetch.ts)) |

Zusammengesetzt wird in [`src/browser/server.ts`](src/browser/server.ts): `createWorkbenchServer`, `createLogServer`, `createVersionsServer`, `createErrorsServer`, `createDiscoverServer` und der eigene Teil der App, [`rooms.ts`](src/browser/rooms.ts), in derselben Reihenfolge wie auf einem Server (die Routen der Werkbank, die Prüfung der Rechte, dann die Teile). Systemzustand, verbundene Dienste und Pakete brauchen eine echte Maschine und kommen aus den ausgedachten Antworten in `@basis-app/workbench/demo`. Die wenigen Node.js-Importe der Serverteile bekommen Platzhalter ([`node.ts`](src/browser/node.ts)), die laut scheitern, falls sie je aufgerufen werden.

Protokoll und gemeldete Fehler liegen im Speicher des Tabs, wie in einem Serverprozess: Neu laden leert sie. Einstellungen, Designs, Räume, Rundgänge und Tipps bleiben.

Wie du deine eigene App so baust: [Eine App auf basis-app bauen](../../docs/guides/build-an-app.de.md).

## Bauen

```sh
npm run build -w examples/showcase             # dist/ für die Wurzel eines Hosts
BASE=/basis-app/showcase/ npm run build -w examples/showcase   # für GitHub Pages
docker build -f examples/showcase/Dockerfile -t basis-app-showcase .
npm run serve -w examples/showcase              # der Server des Images auf dist/, Port 8080 (vorher ui und server bauen)
```

Zwei Workflows bauen sie bei fertigen Pull Requests und veröffentlichen sie von `main` aus: [`website.yml`](../../.github/workflows/website.yml) die Seite auf GitHub Pages hinter der [Webseite der Familie](../../website/README.de.md), [`showcase.yml`](../../.github/workflows/showcase.yml) das Image als `ghcr.io/motom001/basis-app-showcase:next`.
