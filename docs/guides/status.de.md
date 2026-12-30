# Startseite, Verbindungsbalken und Hinweis auf eine neue Version

[English](status.md) · **Deutsch**

Drei Dinge, die jede App der Familie zeigt, damit man immer weiß, woran man ist und was als Nächstes passiert (übernommen aus Ablago). Sie teilen sich einen Pfad: `GET /api/status`.

| Moment                                     | `/api/status` antwortet                                                | Was man sieht                                                                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Der Container startet                      | `503` `{ state: "starting", starting: true, step, progress, version }` | Die Startseite „… startet“ mit erledigten, laufenden und nächsten Schritten; offene Seiten zeigen den Balken „startet gerade“ |
| Der Start ist gescheitert                  | `503` `{ state: "failed", … }`                                         | Die Startseite nennt den Schritt in Klartext; der Fehler selbst steht nur im Protokoll                                        |
| Die App läuft                              | `200` `{ state: "running", version, maintenance, … }`                  | Nichts, oder das Wartungsbanner                                                                                               |
| Server nicht erreichbar (Update, Neustart) | nichts, oder `502`/`503`/`504` vom Proxy                               | Ein roter Balken oben: „ist gerade nicht erreichbar. Nächster Versuch in 10 s.“ mit „Jetzt prüfen“                            |
| Wieder da                                  | `200`                                                                  | Ein grüner Balken für 8 Sekunden: „ist wieder erreichbar“                                                                     |
| Eine andere Version läuft                  | `200` mit anderer `version`                                            | Ein blauer Balken: „Eine neue Version ist da“ mit „Seite neu laden“                                                           |

![Startseite während der Migrationen](../screenshots/status/start-de.png)

![Roter Balken, wenn die App nicht erreichbar ist](../screenshots/status/bar-down-de.png)

![Hinweis auf eine neue Version](../screenshots/status/bar-new-de.png)

## Server: zuerst den Port öffnen (#155)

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
// … startup.progress(i, migrations.length) nach jeder einzelnen
startup.step("services");

const maintenance = new Maintenance({ settings, endOtherSessions, version });
early.serve(nodeListener(appHandler)); // derselbe Port, ohne Lücke
```

- Eingebaute Schritte sind `prepare`, `database`, `migrations`, `services`; mit `steps` kommen eigene Schlüssel und Titel (`{ en, de }`) dazu.
- Die Seite hat kein Skript und lädt sich alle 3 Sekunden neu (30 nach einem Fehler). Jeder API-Pfad, jede Datei und jedes Schreiben bekommt `503` mit `Retry-After`; so warten Docker, Proxy und der Verbindungsbalken.
- Nach `startup.fail(error)` den Prozess noch einige Minuten laufen lassen, damit die Seite den Grund zeigen kann, dann mit Code 1 beenden und den Container neu starten lassen.
- Apps mit eigenem Server (Fastify): direkt vor dem eigenen `listen` `await early.close()` aufrufen.
- `Maintenance` dieselbe `version` geben: Die laufende App meldet sie dann in `/api/status`.

## Browser: der Balken (#153, #154)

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
export const api = watchedFetch(reachability); // für jede Anfrage der Seite
watchPage(reachability); // alle 30 Sekunden, Fokus, wieder online, fehlende Dateien unter /assets/

<ConnectionBar reachability={reachability} appName="Ablago" texts={CONNECTION_BAR_TEXTS_DE} />;
```

- `watchedFetch` meldet einen Ausfall schon bei der ersten Anfrage ohne Verbindung oder mit `502`/`503`/`504` vom Proxy, statt einer Fehlermeldung. Die `503` des Wartungsmodus bringt ihren Status mit und zählt nicht als Ausfall.
- `watchPage` fragt alle 30 Sekunden nach dem Status, solange die Seite sichtbar ist (`pollMs`, 0 schaltet es aus). So zeigt sich ein verlorener Server oder eine neue Version auch ohne Klick. Kommt auf die Statusabfrage 10 Sekunden lang keine Antwort, zählt das als Ausfall.
- **Jeder Build braucht seine eigene Version.** Der Hinweis vergleicht Versionen, und in `package.json` bleibt sie zwischen zwei Releases gleich. Images des Kanals `next` übernehmen deshalb `APP_VERSION` aus dem Image-Workflow ([Build-Argumente](ci.de.md)) für die Seite (`clientVersion`) und für `/api/status`.
- Neu versucht wird alle 10 Sekunden; mit `retryMs: (versuch) => …` geht ein anderer Takt.
- Ohne `clientVersion` gilt die erste Version, die der Status meldet.
- `reloadOnce()` lädt ohne Rückfrage neu, höchstens einmal je Minute, für Seiten, auf denen nichts verloren geht (ein Assistent, dessen Stand im Browser liegt).

## Übersicht der Werkbank

Die Übersicht bekommt dasselbe Fetch und dieselbe Erreichbarkeit, damit ein Neustart den Balken zeigt statt „Die Übersicht ließ sich nicht laden“:

```tsx
const overview = useOverview(overviewApi("/api/workbench", api), open, { reachability });
```

- Solange der Server weg ist, lädt die Übersicht beim Zurückkehren ins Fenster nicht neu; ist er wieder da, prüft sie von selbst.
- Scheitert ein Neuladen, bleibt das Gezeigte stehen, und gelb steht dabei, warum: nicht erreichbar, Wartung, abgemeldet, keine Berechtigung oder ein Fehler des Servers. Rot nur, wenn noch gar nichts gezeigt werden konnte.
- Die Versionskarte sagt, warum der Update-Stand unbekannt ist: Updates werden nicht geprüft, oder die Prüfung ist gescheitert.

![Übersicht, während der Server weg ist](../screenshots/status/overview-unreachable-de.png)
