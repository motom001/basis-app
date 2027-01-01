# Eine App auf basis-app bauen

Diese Anleitung führt von einer leeren App zu einer mit der dreispaltigen Ansicht, der Werkbank, eigenen Bereichen, den Standardbereichen (Protokoll, Versionen, Fehler, Rundgänge, Designs, Region, Sprachen), den Statusleisten und, wenn du sie brauchst, Konten. Jeder Schritt zeigt auf den laufenden Code der [Vorführung](../../examples/showcase/README.de.md) und auf die README des Pakets, das die Einzelheiten erklärt.

[English](build-an-app.md) · **Deutsch**

Probier das Ergebnis zuerst aus: <https://basis-app.de/showcase/> (läuft in deinem Browser, ohne Server) oder `docker run --rm -p 8080:8080 ghcr.io/motom001/basis-app-showcase:next`.

Alle Namen und Daten hier sind ausgedacht.

## Die Idee in drei Sätzen

1. **Pakete, keine Kopie.** Deine App hängt von `@basis-app/*` ab und bekommt Korrekturen über neue Versionen; nichts wird kopiert ([README](../../README.de.md)).
2. **Ports statt Framework.** Jeder Serverteil nimmt einen Web-`Request` und gibt eine `Response` zurück; was er von deiner App braucht (wo gespeichert wird, wer was darf, das Protokoll), bekommt er über kleine Schnittstellen, die Ports ([ADR 0002](../adr/0002-workbench-from-ablago.de.md), Abschnitt 3). Einfaches `node:http`, Fastify oder ein Browser-Tab, alles geht.
3. **Überall dieselben Seiten.** Die Browserteile sind React-Komponenten (Preact über `preact/compat`); die Leute treffen in jeder App der Familie dieselbe Werkbank, Speicherleiste und Verbindungsleiste.

| Paket                  | Wofür                                                                                                             | Einzelheiten                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `@basis-app/ui`        | Gestaltungswerte, Bausteine, die dreispaltige Ansicht, die Verbindungsleiste                                      | [README](../../packages/ui/README.de.md)                                |
| `@basis-app/workbench` | Der Verwaltungsbereich: Bereiche, Übersicht, Anpassen, Designs, Region, Sprachen, Protokoll, Versionen, Rundgänge | [README](../../packages/workbench/README.de.md)                         |
| `@basis-app/server`    | Konten, Anmeldung, OAuth für KI-Konnektoren, Berechtigungen, Prüfprotokoll, Sicherung, Wartung                    | [Anleitung](server.de.md), [README](../../packages/server/README.de.md) |
| `@basis-app/packages`  | Pakete aus signierten Katalogen, der WebAssembly-Läufer, Werkzeuge für Kataloge                                   | [README](../../packages/packages/README.de.md)                          |

## 0. Mit einem Befehl anfangen

```sh
npm create @basis-app
```

Der Starter fragt nach dem Namen der App, dem Präfix ihrer Einstellungen (`PANTRY`) und einer Farbe und schreibt eine laufende App in einen neuen Ordner: Server mit Anmeldeseiten, den Einrichtungsassistenten für den [ersten Start](setup.de.md), die Werkbank mit ihren Standardbereichen, einen kleinen Arbeitsbereich mit ausgedachten Notizen, Mein Konto mit Passkeys, Texte auf Englisch und Deutsch, Tests, CI, ein Dockerfile mit Compose-Datei und dem Workflow für das Image, ein [Platzhalter-Logo](logo.de.md), Personas, Labels und die Formulare für Issues und Diskussionen.

```sh
cd demo-pantry
npm run dev      # http://localhost:3000, öffne die Adresse und richte die App ein
npm run check    # Format, Lint, Typen, Tests und Build, wie in der CI
```

![Die App, die der Starter schreibt: ihr Arbeitsbereich mit den Notizen und Mein Konto als Fenster](images/starter.png)

Ihre README sagt, was wo steht. Ersetze die Notizen (`shared/notes.ts`, `server/notes.ts`, `src/Notes.tsx`) durch das, worum es in deiner App geht, und geh auf GitHub die [Checkliste für ein neues Repository](../new-repository.de.md) durch. Was die Apps teilen, bleibt in den Paketen; in der neuen App steht also keine Kopie, die man zweimal korrigieren müsste. Optionen: [`@basis-app/create`](../../packages/create/README.de.md).

**Die Schritte darunter erklären, was der Starter zusammengesetzt hat,** und was es sonst noch gibt. In einer App, die es schon gibt, geh sie einzeln durch.

## 1. Installieren

```sh
npm install @basis-app/ui @basis-app/workbench react react-dom
```

Node 22 oder neuer auf dem Server. Versionen kommen in drei Kanälen (`next`, `beta`, `latest`; siehe [CI und Releases](ci.de.md)); `npm install @basis-app/workbench@next` holt den neuesten Stand von `main`.

Lade die Stile einmal, am Anfang deines Browsercodes:

```ts
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/parts.css";
import "@basis-app/ui/three-columns.css";
import "@basis-app/workbench/workbench.css";
// je Standardbereich eine Datei: log.css, versions.css, errors.css, discover.css, …
```

Vorführung: [`src/main.tsx`](../../examples/showcase/src/main.tsx).

## 2. Bereiche und Texte

Jede Seite der Werkbank ist ein **Bereich**. Sein Pfad ist zugleich seine Kennung und der Name des Rechts, ihn zu verwalten. Liste sie einmal auf; Browser und Server lesen dieselbe Liste.

```ts
import { createAreaList, standardAreas, TIPS_AREA, TOURS_AREA } from "@basis-app/workbench";

export const areas = createAreaList({
  groups: ["home", "build", "accounts", "settings", "maintenance"], // "home" ist deine eigene Gruppe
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

`standardAreas` bringt die Bereiche, die jede App hat. Ausgeblendet heißt nicht weg: Die Suche findet sie, und „Werkbank anpassen“ zeigt sie. Damit sie ausgeblendet starten, bekommt `createWorkbenchServer` ein `defaultLevel: "household"`.

`middle: true` gibt dem Bereich eine Liste in der Mitte (drei Spalten); ohne nimmt die Seite die ganze rechte Seite ein. Die Felder erklärt die [README der Werkbank](../../packages/workbench/README.de.md#bereiche).

Texte gibt es auf Deutsch und Englisch, immer beides. Die Werkbank bringt ihre eigenen Wörter mit; du ergänzt die Namen deiner Bereiche und Gruppen und die Texte deiner Seiten:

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

Schreib einen Test, dass beide Sprachen dieselben Schlüssel haben. Vorführung: [`areas.ts`](../../examples/showcase/src/app/areas.ts), [`texts.ts`](../../examples/showcase/src/app/texts.ts), [`server.test.ts`](../../examples/showcase/src/browser/server.test.ts).

## 3. Die Serverseite

Der Server der Werkbank beantwortet seine eigenen Routen und bewacht deine. Die Reihenfolge ist immer dieselbe: die Routen der Werkbank, die Prüfung der Berechtigungen, dann deine Routen und die Standardteile.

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
  rights: { managedAreas: async (request) => myAreasOf(request) }, // null = Voll-Admin, false = nichts
  store: myStore, // Port Store: get/set JSON, z. B. store.settings von @basis-app/server
  logger: log.module("workbench"),
  app: { name: "Meine App", version: "1.0.0", repository: "https://github.com/me/my-app" },
  counters: { rooms: async () => (await rooms.list()).length },
  overview: [
    {
      area: "rooms",
      cards: async () => [{ id: "rooms", area: "rooms", title: { key: "my.rooms" }, value: 5 }],
    },
  ],
  rules: [rule("*", "/api/rooms*", "rooms")], // jede deiner Routen gehört zu einem Bereich
});
const logServer = createLogServer({ log, store: myStore });

export async function handle(request: Request): Promise<Response> {
  const own = await workbench.handle(request); // /api/workbench/frame, /overview, /designs, /api/look …
  if (own) return own;
  const refused = await workbench.guard(request); // 401 / 403, bevor dein Code läuft
  if (refused) return refused;
  return (await rooms.handle(request)) ?? (await logServer.handle(request)) ?? notFound();
}
```

Ein Zähler gibt die Zahl neben seinem Bereich in der Navigation (eine Zahl oder eine Liste: grau). Er kann auch `{ todo: n }` liefern für noch Offenes (fett, bei 0 ausgeblendet) oder `{ hint: true }` für etwas Neues ohne Zahl (ein Punkt, z. B. `newerVersionCounter(version, latestVersion)` neben „Versionen“). Die Übersicht bekommt einen eigenen Zähler mit `overviewCount: { counter, area }` in `createAreaList`; `area` ist das Recht, das man braucht, um ihn zu sehen.

- **Rights** entscheiden, welche Bereiche jemand sieht und öffnen darf; eine Route ohne Regel ist nur für Voll-Admins offen. In deinen Tests muss `unboundRoutes(workbench.rules, routes)` leer sein.
- **Store** hält Einstellungen, Kenntnisnahmen, Designs, die Region, eigene Rundgänge und Tipps. Für Tests reicht `memoryStore()`.
- **Dein eigener Teil** hat dieselbe Form: `Request` rein, `Response` raus, Daten über einen Port, jede Änderung ins Protokoll. Vorführung: [`rooms.ts`](../../examples/showcase/src/browser/rooms.ts), zusammengesetzt in [`server.ts`](../../examples/showcase/src/browser/server.ts).

Unter Node machst du aus `node:http`-Anfragen Web-Anfragen mit `nodeListener` aus `@basis-app/server` ([Server-Anleitung](server.de.md)).

## 4. Die Ansicht im Browser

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
  const frame = useFrame(fetchFrame()); // Berechtigungen und Zähler in einer Anfrage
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

- Die Werkbank zeigt einfache Links. Dein Router entscheidet, wie sie sich öffnen; `createRouter()` aus dem Werkbank-Paket ändert die Adresse ohne Neuladen und reicht den meisten Apps.
- Unter 768 px zeigt die Werkbank eine Spalte nach der anderen, wie die Einstellungen eines Handys; du musst dafür nichts tun.
- Die Übersicht füllt die mittlere und die rechte Spalte, deshalb steht sie in `list`.

Vorführung: [`App.tsx`](../../examples/showcase/src/app/App.tsx).

## 5. Deine eigenen Seiten

Nimm die Bausteine statt eigenem Markup, dann sehen deine Seiten in jedem Design aus wie der Rest:

- `PageHead` (Überzeile, Titel, „?“ ins Handbuch, Einleitung), `ColumnHead`, `SectionTitle`
- `EntryList` und `ListEntry` für die mittlere Spalte, `Tag` und `Count` neben Einträgen
- `Notice` (gut, Info, Warnung, schlecht), `Facts`, `Disclosure`, `Card`, `Button` mit `busy`, `ActionButton` für eine Handlung mit Ergebnis oder eine Sperre mit Grund
- `Markdown` für Texte, die ein Paket oder die App mitbringt (README, CHANGELOG, Hilfe): Überschriften, Listen, Tabellen, Code und Links, nie HTML; Links nur zu http, https und mailto, Bilder werden nicht geladen
- Formulare enden mit `SaveBar` und `useDraft`: Sie zeigt, was sich geändert hat, fragt, bevor etwas verloren geht, und Esc verwirft

Nach dem Anlegen oder Entfernen rufst du `useWorkbench().reloadCounts()` auf, damit der Zähler in der Navigation folgt. Stellen, auf die ein Rundgang zeigen darf, markierst du mit `{...anchor("rooms.list")}`.

Vorführung: [`Rooms.tsx`](../../examples/showcase/src/app/Rooms.tsx), alle Bausteine auf einmal in [`Blocks.tsx`](../../examples/showcase/src/app/Blocks.tsx).

## 6. Die Standardbereiche

Jeder ist ein Serverteil plus eine Seite; nimm, was deine App braucht. Der Abschnitt der README erklärt die Optionen.

| Bereich             | Server                                         | Browser                                            | Abschnitt der README                                                 |
| ------------------- | ---------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| Übersicht, Anpassen | `createWorkbenchServer` (`overview`, `setUp`)  | `Overview`, `CustomisePage`, `HiddenNote`          | [Overview](../../packages/workbench/README.de.md#übersicht)          |
| Anmeldeschutz       | `accountRoutes`, `passkeyRoutes`, `oidcRoutes` | `SignInProtectionPage` (von selbst), `SetUpNotice` | [Anmeldeschutz](../../packages/workbench/README.de.md#anmeldeschutz) |
| Designs             | eingebaut (`DESIGNS_AREA`)                     | `useLook`, `DesignList`, `DesignEditor`            | [Designs](../../packages/workbench/README.de.md#designs)             |
| Region              | eingebaut (`REGION_AREA`)                      | `RegionPage`, `useRegionFormat`                    | [Region](../../packages/workbench/README.de.md#region)               |
| Sprachen            | eingebaut (`LANGUAGES_AREA`)                   | `LanguagesPage`, `useLanguage`                     | [Languages](../../packages/workbench/README.de.md#sprachen)          |
| Protokoll           | `createLog`, `createLogServer`, `startLog`     | `useLog`, `LogList`, `LogDetail`, `LoggingPage`    | [README der Werkbank](../../packages/workbench/README.de.md)         |
| Versionen           | `createVersionsServer`                         | `VersionsPage`                                     | [README der Werkbank](../../packages/workbench/README.de.md)         |
| Fehler              | `createErrorsServer`                           | `installErrorReporter`, `ErrorList`, `ErrorDetail` | [README der Werkbank](../../packages/workbench/README.de.md)         |
| Wartungsmodus       | `createMaintenance`                            | `MaintenancePage`, `MaintenanceBar`                | [Wartungsmodus](../manual/maintenance.de.md#für-entwickler)          |
| Rundgänge und Tipps | `createDiscoverServer`                         | `createDiscover`, `TourPlayer`, `TipOfTheDay`      | [Rundgänge und Tipps](../manual/tours-and-tips.de.md)                |
| Systemzustand       | `createSystemHealth`                           | `HealthPage`                                       | [System health](../../packages/workbench/README.de.md#systemzustand) |
| Pakete              | `createPackagesServer`                         | `usePackages`, `PackageList`, `PackagePage`        | [README der Pakete](../../packages/packages/README.de.md)            |

### Der Assistent unten rechts

Ein runder Knopf unten rechts auf jeder Seite öffnet ein kleines Fenster mit den Reitern **Fragen**, **Tipps** und **Handbuch**. Er öffnet sich nie von selbst und verdeckt nichts: Rollbare Spalten bekommen Platz, um über ihn hinaus zu rollen, und die Speicherleiste lässt ihm Platz. Deine App wählt die Reiter; ein Reiter ohne Inhalt fällt weg.

```tsx
import { Assistant, mkdocsManual } from "@basis-app/workbench";
import "@basis-app/workbench/assistant.css";

const manual = mkdocsManual({ base: "/help/user/", name: "Benutzerhandbuch" });

<Assistant
  texts={texts}
  discover={discover} // Tipps: der Tipp des Tages
  allTipsHref="/workbench/tours"
  manual={manual} // Handbuch: Suche beim Tippen, Link zum ganzen Handbuch
  ask={myAsk} // Fragen: nur, wenn deine App oder ein Paket einen Anbieter mitbringt
  tabs={["ask", "tips", "manual"]}
/>;
```

- **Handbuch** sucht ohne Netz im Suchverzeichnis des Handbuchs: `mkdocsManual` liest das `search/search_index.json`, das mkdocs baut; ohne mkdocs teilt `manualFromMarkdown` Markdown-Seiten an ihren Überschriften.
- **Fragen** ist nur ein Anschluss: basis-app bringt keinen KI-Dienst mit. `ask.ask(frage, vorher, signal)` liefert `{ text, sources, example }`; DomusVox kann seinen KI-Anschluss einstecken, laserlog eine Suche nach Werten. Ohne `ask` ist der Reiter ausgeblendet.
- Rundgänge und Tipps können mit den Ankern `assistant`, `assistant.tips`, `assistant.manual` und `assistant.ask` ins Fenster zeigen. Diese und die Anker der App-Leiste stehen in `@basis-app/workbench/anchors.yaml` und `@basis-app/ui/anchors.yaml`; die Registry der App nennt sie unter `anchors` in `registry.yaml`, neben der eigenen Liste der App.

Die Vorführung zeigt alle drei Reiter; ihr Reiter „Fragen“ antwortet aus der Handbuchsuche und kennzeichnet jede Antwort als Beispiel.

## 7. Statusleisten

Jede App beantwortet `GET /api/status` und zeigt die Verbindungsleiste: rot, solange der Server nicht erreichbar ist, grün, wenn er wieder da ist, blau, wenn eine neue Version läuft.

```tsx
import { browserReachability, ConnectionBar, CONNECTION_BAR_TEXTS_DE } from "@basis-app/ui";

const reachability = browserReachability({ clientVersion: "1.0.0" });
<ConnectionBar reachability={reachability} appName="Meine App" texts={CONNECTION_BAR_TEXTS_DE} />;
```

Startseite und Serverseite: [Startseite, Verbindungsleiste und Hinweis auf eine neue Version](status.de.md). Ausprobieren unter „Bausteine“ in der Vorführung.

## 8. Konten und Anmeldung

Wenn sich Leute anmelden, bringt `@basis-app/server` Konten, den zweiten Faktor, Passkeys, Sitzungen, OAuth 2.1 für KI-Konnektoren, Berechtigungen je Werkzeug und die Bestätigung vor einer Änderung. Seine Kontoseiten passen in die Werkbank (`MyAccountDialog`). Schritt für Schritt: [`@basis-app/server` in deine App einbauen](server.de.md); eine laufende App mit Docker-Image: [Demo-Vorratskammer](../../examples/demo/README.de.md).

Eine App, die alles im Browser hält, wie die Vorführung, braucht nichts davon: Gib einen `Rights`-Port mit, der die Person zum Voll-Admin macht.

## 9. Demodaten und Tests

`@basis-app/workbench/demo` enthält ausgedachte Antworten des Demo-Hauses für jeden Teil (`DEMO_LOG`, `DEMO_VERSIONS`, `DEMO_HEALTH`, `demoPackagesFetcher()`, `demoAccountFetcher()` …). Nimm sie für Tests, Bildschirmfotos und Vorschauen; niemals echte Adressen, Namen oder Schlüssel.

Teste deine Serverteile wie jede Funktion: `Request` bauen, `Response` prüfen. Die Tests der Vorführung rufen jede Route im Browser-Ersatz auf: [`server.test.ts`](../../examples/showcase/src/browser/server.test.ts).

## 10. Ohne Server laufen

Weil die Serverteile nur Ports sehen, laufen sie auch in einem Browser-Tab. Genau das macht die Vorführung: `fetch("/api/…")` wird im Tab beantwortet, der Store ist `localStorage`, das Protokoll geht in die Konsole. Nutze das für eine Vorführung, eine Vorschau eines Pull Requests oder eine App, die nie einen Server braucht. Anders ist nur eine Datei: [`main.tsx`](../../examples/showcase/src/main.tsx) und der Ordner [`src/browser`](../../examples/showcase/src/browser).

## Was jede App hat

Die [Regeln der Familie](../../AGENTS.de.md#was-jede-app-hat) nennen die Teile, die man in jeder App findet. Der Starter schreibt sie; in einer App, die es schon gibt, kommen sie so dazu:

| Teil                                    | Wie                                                                                                                                                                                                                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arbeitsbereich neben der Werkbank       | `AppBar` mit zwei `areas`: deiner, benannt wie es passt, und „Werkbank“ nur für Leute, die etwas verwalten                                                                                                                                                                       |
| Mindestens zwei Spalten                 | `WorkArea` mit `list`, besser auch mit `views`                                                                                                                                                                                                                                   |
| Mein Konto als Fenster                  | `usePageBelow` und `MyAccountDialog`; `accountHref` der Kopfleiste führt zu seiner Adresse                                                                                                                                                                                       |
| Bild beim Namen                         | `picture` und `id` im `account` der Kopfleiste, aus `GET /api/account`; `onAccount` von `MyAccountDialog` bringt ein neues                                                                                                                                                       |
| Fehler melden und sein Bereich          | `report: { onSelect }` im `account` der Kopfleiste öffnet `ReportDialog`; auf dem Server `createReportsServer` neben `createErrorsServer`, in der Werkbank `errorsArea` für den Bereich `errors`. Beides oder keines: Fehlt eine Seite, sagt das Protokoll beim Start, was fehlt |
| Über die App                            | `about: { onSelect }` im `account` der Kopfleiste öffnet `AboutDialog`; `MyAccountDialog` nimmt dasselbe `about`                                                                                                                                                                 |
| Standardbereiche der Werkbank           | `standardAreas({ … })` in der Liste der Bereiche und `defaultLevel` auf dem Server; zu jedem Bereich seine Seite ([Abschnitt 6](#6-die-standardbereiche))                                                                                                                        |
| Suche über die Werkbank                 | `useWorkbenchSearch({ areas, texts, managed })`, solange die Werkbank offen ist als `search` an die Kopfleiste; auf dem Server nennt `search` von `createWorkbenchServer` deine Einträge und dein Handbuch ([Suche](../../packages/workbench/README.de.md#suche))                |
| Einrichtungsassistent beim ersten Start | `firstSetupRoutes` als Erstes in der `chain` des Servers, `FirstSetup` unter `/setup` im Browser ([Der erste Start](setup.de.md))                                                                                                                                                |
| Passkeys                                | auf dem Server `new Passkeys(…).attach(flow)`, `passkeyRoutes` und `passkeys: true` für die Anmeldeseiten ([Server-Anleitung](server.de.md)); `passkeys` in Mein Konto nicht ausblenden                                                                                          |
| Anmeldeschutz neben den Benutzern       | `USERS_AREA` bringt den Bereich mit, und die Werkbank zeigt seine Seite von selbst; auf dem Server `accountRoutes`, `passkeyRoutes` und für die Anmeldung über einen Anbieter `Oidc` mit `oidcRoutes` und `provider` für die Anmeldeseiten ([Server-Anleitung](server.de.md))    |
| Kachel „Version“ führt zu den Versionen | der Bereich `versions` in deiner Liste; die Kachel verlinkt ihn von selbst                                                                                                                                                                                                       |
| Protokoll mit dem normalen Ablauf       | `createLog({ app, folder })`, `startLog`, `logRequests`, `audit.observe(auditToLog(log))`, der Bereich `LOGGING_AREA` mit `LoggingPage` ([unten](#was-ins-protokoll-gehört))                                                                                                     |
| Systemzustand                           | `createSystemHealth({ store, folders })` auf dem Server mit seinen `rules`, `overview` und `handle`, `HealthPage` im Browser ([Systemzustand](../../packages/workbench/README.de.md#systemzustand))                                                                              |
| Projekt unterstützen                    | eine Adresse an drei Stellen: `sponsorUrl` im `app` von `createWorkbenchServer` für die Werkbank, `support` von `WorkArea` für den Arbeitsbereich, `support` in `about` für „Über“; ohne sie gibt es keinen Link                                                                 |

```tsx
import { MyAccountDialog, WorkArea, usePageBelow } from "@basis-app/workbench";

// "My account" is a window with addresses of its own; the page below it stays.
const page = usePageBelow(router, (path) => path.startsWith("/account"), "/rooms");

<WorkArea
  name="Räume"
  texts={texts}
  views={<Floors />} // weglassen für zwei Spalten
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
      onAccount={setMe} // Name und Bild für die Kopfleiste
      about={{ name: "My app", version: "1.0.0", licence: "Apache-2.0" }}
    />
  );
}
```

Vorführung: [`App.tsx`](../../examples/showcase/src/app/App.tsx) und [`Home.tsx`](../../examples/showcase/src/app/Home.tsx).

### Was ins Protokoll gehört

Schreib so viel, wie hilft. Das Protokoll liest jemand, wenn etwas schiefging, oft Tage später, und eine Warnung allein sagt nicht, was davor war. Ein Eintrag kostet fast nichts, und im Bereich Protokollierung entscheidet der Admin, wie viel aufgehoben wird und wie lange. Ein Protokoll nur mit Warnungen ist ein Fehler der App.

Anmeldungen, Änderungen an Konten, jede Anfrage sowie Start und Ende schreibt basis-app, sobald die Teile aus der Tabelle oben verbunden sind. Was nur deine App weiß, schreibt sie selbst:

| Stufe   | Wofür                                                                | Beispiele                                                                                      |
| ------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `info`  | Alles, was passiert ist: jede Änderung, jede Arbeit, jede Verbindung | „Room added“, „Import done“ mit Anzahl und Dauer, „Wallbox connected“                          |
| `debug` | Die Schritte auf dem Weg, für die Fehlersuche                        | Die Frage an ein Gerät und wie lange sie dauerte, eine Regel, die nicht zutraf, und warum      |
| `warn`  | Es ging weiter, aber jemand sollte es wissen                         | „Wallbox does not answer, trying again in 30 s“, eine langsame Abfrage, ein abgelehnter Upload |
| `error` | Etwas Verlangtes ist nicht geschehen                                 | „Import failed“ mit dem Fehler                                                                 |

- **Eine Arbeit im Hintergrund** schreibt ihren Beginn als `debug` und ihr Ende als `info`, mit Ergebnis und Dauer, auch wenn es nichts zu tun gab.
- **Ein Satz und Angaben:** Der Text sagt, was passiert ist, und bleibt jedes Mal gleich; was sich ändert, kommt in die Angaben: `logger.info("Import done", { entries: 42, ms: 310 })`. So lässt sich suchen und filtern.
- **In der Sprache der Person:** Der Text bleibt englisch, für das Protokoll des Containers und den Log-Server. Der Schlüssel eines Textes als drittes Argument zeigt die Zeile in der Sprache dessen, der die Seite liest: `logger.info("Import done", { entries: 42 }, "imports.log.done")` mit `"imports.log.done": "Import fertig, {entries} Einträge"` in den deutschen Texten der App ([README der Werkbank](../../packages/workbench/README.de.md#protokoll)).
- **Was sich von selbst** alle paar Sekunden wiederholt, ist `debug`; `info` nur, wenn sich der Zustand ändert („out of reach“, „reached again“).
- **Nie** Passwörter, Token, Schlüssel oder die Inhalte der Leute (der Text einer Notiz, ein Dokument). Kennungen, Feldnamen und Anzahlen genügen. Geheimnisse in den Angaben werden am Namen ihres Feldes erkannt und verdeckt, im Text aber nicht.
- **Jeder Bereich der App hat sein Modul** (`createLog({ modules: ["rooms"] })`), mit seinem Namen als Text `workbench.log.module.rooms`.

### Versionen, die von selbst zählen

Der Starter beginnt bei `0.1.0` und bringt `.github/workflows/release.yml` mit: Jeden Montag sammelt release-please die Conventional Commits seit dem letzten Release in einem Pull Request, der die Version erhöht und `CHANGELOG.md` schreibt; er wird gemergt, sobald seine Prüfungen grün sind, dann bekommt das Release seinen Tag. Die Regel dahinter steht in [AGENTS.de.md](../../AGENTS.de.md#releases), was einmal einzurichten ist, in der README der neuen App. Eine App, die es schon gibt, übernimmt `release.yml`, `release-please-config.json` und `release-please-manifest.json` aus der [Vorlage](../../packages/create/template/.github) und trägt ihre jetzige Version in das Manifest ein.

`server/version.ts` des Starters nennt einen Build zwischen zwei Releases `0.4.0+1a2b3c4`, für Seite und Server gleich; so klappt der Hinweis „Eine neue Version ist da“ bei jedem Build ([Status](status.de.md)).

### Ein Image, das sagt, wer es ist

Der Starter bringt ein `Dockerfile`, eine `docker-compose.yml` und `.github/workflows/image.yml` mit: Jede Änderung auf `main` wird zum Image `next`. Vier [Etiketten](container-labels.de.md) im Dockerfile nennen die App, sodass DomusVigil sie zeigt, ohne selbst geändert zu werden. `server/launch.ts` startet den Container und gibt root ab ([Server-Anleitung](server.de.md#11-container-start)).

### Einstellungen in Home Assistant

`server/launch.ts` übernimmt auch die Optionen, die man in Home Assistant einstellt; die App braucht dafür keinen eigenen Code ([Server-Anleitung](server.de.md#einstellungen-aus-home-assistant)). Wie die App dorthin kommt: [homeassistant-apps](https://github.com/motom001/homeassistant-apps).

## Regeln für jede App

- Englisch und Deutsch für jeden Text, den jemand sieht; Code und Doku auf Englisch.
- Niemals personenbezogene Daten: keine echten Namen, Adressen, Geräte-IDs, Tokens oder Schlüssel, auch nicht auf Bildschirmfotos.
- Was mehr als eine App braucht, kommt als Paket nach basis-app; niemals Code zwischen Apps kopieren.
- Alle Regeln: [AGENTS.de.md](../../AGENTS.de.md).
