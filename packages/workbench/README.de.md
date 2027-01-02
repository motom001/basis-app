# @basis-app/workbench

[English](README.de.md) · **Deutsch**

Die Werkbank aller Apps der Familie: ein Bereich für die Verwaltung, der in jeder App gleich aussieht und sich gleich verhält.

![Werkbank mit drei Spalten](../../docs/screenshots/workbench/desktop-de.png)

## Was steckt drin?

- **Der Rahmen der Werkbank:** Navigation mit Gruppen, Zahlen und Suche, die Übersicht mit ihren Hinweisen, „Werkbank anpassen“.
- **Fertige Bereiche:** Designs, Region, Sprachen, Pakete, Berechtigungen, KI-Assistenten, Freigaben, Sicherung, Wartungsmodus, Systemzustand, externe Dienste, Versionen, gemeldete Fehler, Protokoll, Rundgänge und Tipps.
- **Für alle, nicht nur für Admins:** „Mein Konto“ als Fenster und der Rahmen für den Arbeitsbereich (`WorkArea`).
- **Die passenden Serverteile** (`@basis-app/workbench/server`) und ausgedachte Daten für Tests und Bildschirmfotos (`@basis-app/workbench/demo`).

## Wofür ist es?

In der Werkbank wird eine App betreut: von dem Menschen, der sich um sie kümmert, nicht von denen, die sie jeden Tag benutzen. Sie sieht in jeder App gleich aus und funktioniert gleich. Eigene Bereiche fügst du hinzu; die fertigen schaltest du nur ein und verbindest sie mit deinem Server.

## Wann brauchst du es?

- **Immer, wenn sich jemand um deine App kümmern muss:** etwas einstellen, Benutzer verwalten, einem Fehler nachgehen.
- **Nimm die Bereiche, die du brauchst.** Jeder steht für sich. Für die Pakete braucht dein Server die Paketverwaltung aus [`@basis-app/packages`](../packages/README.de.md); Konten, Berechtigungen, Freigaben und Sicherung bekommen ihre Antworten von [`@basis-app/server`](../server/README.de.md).
- **Nicht** für die Seiten, auf denen täglich gearbeitet wird. Die stehen im Arbeitsbereich und entstehen aus [`@basis-app/ui`](../ui/README.de.md).

Fang mit [Bereiche](#bereiche), [Im Browser](#im-browser) und [Auf dem Server](#auf-dem-server) an. Die übrigen Abschnitte sind zum Nachschlagen, einer je Bereich.

## Bereiche

Jede Seite ist ein **Bereich**. Sein Pfad unter `/workbench` ist zugleich seine Kennung und die Kennung des Rechts, ihn zu verwalten.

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

| Feld           | Was es tut                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------- |
| `group`        | übliche Gruppen: `build`, `accounts`, `data`, `settings`, `maintenance`; Apps ergänzen eigene   |
| `from`         | Stufe, ab der der Bereich zu sehen ist (übliche Stufen `start`, `household`, `business`, `all`) |
| `middle`       | eine Liste in der Mitte (drei Spalten); ohne sie zwei Spalten                                   |
| `counter`      | Name der Zahl neben dem Bereich (Server: `counters`)                                            |
| `alsoWith`     | weitere Bereiche, deren Recht diese Seite ebenfalls öffnet                                      |
| `help`         | Schlüssel der Handbuchseite des Bereichs                                                        |
| `onTheGo`      | Platz unter den Bereichen „für unterwegs“ auf dem Handy                                         |
| `easierOnDesk` | das Handy zeigt ruhig „Am Rechner oder Tablet bequemer.“                                        |

Code, der im Browser und auf dem Server gleichermaßen läuft, importiert die Liste, die Ansicht (`forEveryone`, `viewFrom`, `navigationOrder` …), die Regeln für Hinweise (`arrange`, `checkAcceptance` …) und die Schritte auf dem Handy aus `@basis-app/workbench/areas`: Dieser Einstieg lädt weder React noch Node.js.

Texte kommen aus dem Port `Texts`: `createTexts(language, dictionaries)`. Für ihre eigenen Wörter bringt die Werkbank Deutsch und Englisch mit; die App ergänzt `workbench.area.<path>.name`, `.short`, `.when`, `.also` (frühere Namen, mit `|` getrennt) und `workbench.group.<id>`. Fehlt ein Text, gilt erst die Sprache der Person, dann Englisch, dann Deutsch.

### Standardbereiche

Benutzer, Region, Sprachen, Designs, Protokollierung, Protokoll, Fehler, Wartungsmodus, Systemzustand und Versionen gehören in jede App. `standardAreas` bringt sie mit Symbol, Name, Beschreibung und Suchwörtern mit; die App sagt zu jedem, ob er zu sehen ist:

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
// Server: eine Stufe unter der letzten, denn die letzte zeigt alles
createWorkbenchServer({ …, areas, defaultLevel: "household" });
```

![Eine neue App, ausgeblendete Bereiche kursiv gezeigt](../../docs/screenshots/workbench/standard-areas-de.png)

- `hidden`: nicht in der Navigation, aber da. Suche und Links erreichen ihn, „Ausgeblendete Bereiche anzeigen“ zeigt ihn für den Moment, [Werkbank anpassen](#werkbank-anpassen) dauerhaft.
- `none`: nur, wenn der Bereich in der App nicht funktionieren kann, etwa Benutzer in einer App ohne Konten.
- Jeder Bereich muss genannt werden. Bringt ein Update einen neuen mit, fragt die Typprüfung danach, und die App ergänzt seine Seite.
- Hat die App eigene `levels`, übergibt sie diese als zweites Argument.

## Übersicht

![Übersicht mit Karten und Hinweisen](../../docs/screenshots/workbench/overview-de.png)

Oben Karten, darunter Hinweise nach Stufe (rot → gelb → Hinweis), jeder mit dem Weg zu seinem Bereich. Jeder Bereich und jedes Paket trägt über eine gemeinsame Schnittstelle bei, auf dem Server:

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

- Eine Person sieht nur Hinweise und Karten der Bereiche, die sie verwalten darf; die Versionskarte sehen alle. Eine Quelle, die ausfällt, wird zu einem gelben Hinweis und reißt die Übersicht nicht mit.
- „Zur Kenntnis nehmen“ (auf Wunsch mit Grund) legt einen gelben oder einfachen Hinweis unten unter „Bewusst akzeptiert“ ab, mit Person und Zeitpunkt, und lässt sich zurücknehmen („Rückgängig“, „Wieder einblenden“). Rote Hinweise lassen sich nicht akzeptieren. Ein akzeptierter Hinweis kommt wieder, wenn es schlimmer wird oder wenn er behoben war und erneut auftritt.
- Ein Hinweis mit `done` ist eine Frage („Nein, danke“) und verschwindet dann für immer.
- **Gestörte Verbindungen**: Übergib in einer App mit dem Bereich Verbindungen `packages.connectionsOverview` aus `createPackagesServer` bei den Quellen. Jede Verbindung, die sich selbst abgeschaltet hat, gibt einen roten Hinweis, jede mit fehlgeschlagenem letzten Aufruf einen gelben, mit dem Grund und einem Knopf, der sie öffnet. Eine von einer Person deaktivierte gibt keinen.
- **Fehlgeschlagene Aufrufe**: `calls.overview` aus `createCallsServer` ist eine Karte mit den fehlgeschlagenen Aufrufen der letzten 24 Stunden; sie führt zu den Aufrufen mit dem Filter auf „Fehlgeschlagen“. Der Server liest das Protokoll dafür mit `plain: true`, `read` kann dann weglassen, was das Abfrageprotokoll aufgehoben hat.

![Übersicht mit gestörter Verbindung und fehlgeschlagenen Aufrufen](../../docs/screenshots/workbench/overview-trouble-de.png)

- **Vorschläge**: unter den Hinweisen höchstens drei Dinge, die passen könnten, jedes mit seinem Grund, „Ansehen“ und „Nicht jetzt“ (räumt es für immer weg, wie `done`). Eine Quelle liefert sie mit `suggestions()`. Die Pakete bringen eine mit: Übergib `packages.overview` aus `createPackagesServer` bei den Quellen, dann schlägt sie Pakete aus dem zuletzt abgerufenen offiziellen Katalog vor (ohne selbst einen abzurufen), die gut zu den installierten passen (`goes_with` im Manifest). Mit `hints: async (request) => [{ package: "heating", reason: { key: "app.found.thermostat" } }]` nennt die App Pakete, für die sie selbst Gründe hat, etwa was sie im Netz gefunden hat; die kommen zuerst.

![Vorschläge unter den Hinweisen](../../docs/screenshots/workbench/overview-suggestions-de.png)

- **Eine Karte allein neu laden:** Eine Karte mit `reload: true` ist eine [`InfoTile`](../ui/README.de.md) mit eigenem kleinen Neu-laden-Knopf. Er ruft `reload(request, cardId)` ihrer Quelle auf und zeigt danach die Übersicht, wie sie jetzt ist; `asOf` (ISO 8601) an der Karte sagt, von wann ihre Information ist. Gib `reload` nur denen, die das auslösen dürfen. Die Ursache eines Fehlers steht im Protokoll, nicht auf der Seite.
  ![Eine Karte, die für sich neu lädt](../../docs/screenshots/workbench/overview-reload-de.png)

- **Neu laden** prüft jede Karte noch einmal („Prüfe …“) und zeigt, wann zuletzt geprüft wurde. Die Übersicht lädt auch neu, wenn die Person in den Tab zurückkommt.

Im Browser: `const overview = useOverview(overviewApi())`, dann `<Overview state={overview} texts={texts} />` als Inhalt der Übersicht und `notices={overview.notices}` an `<Workbench>` für die gelben Zahlen in der Navigation.

Eine App mit einer eigenen Seite setzt die Teile dorthin, wo sie sie braucht: `<OverviewNotices state={overview} texts={texts} />` und `<AcceptedNotices …/>`. Beide nehmen, wie `<Overview>`:

| Eigenschaft                | Was sie tut                                                                                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `acknowledge="direct"`     | „Zur Kenntnis nehmen“ (bei einem einfachen Hinweis „Ausblenden“) wirkt sofort; 8 Sekunden lang lässt es sich zurücknehmen oder ein Grund ergänzen, und ein Grund kann später unter „Bewusst akzeptiert“ folgen |
| `show={(notice) => …}`     | `text`: der Hinweis, wie ihn die App schreibt, etwa mit einem fetten Wort; `act: { label, run }`: Die Hauptschaltfläche handelt gleich hier, danach lädt die Übersicht neu                                     |
| `errorText={(error) => …}` | was ein fehlgeschlagener Klick sagt                                                                                                                                                                            |

![Ein Hinweis, sofort zur Kenntnis genommen](../../docs/screenshots/workbench/overview-direct-de.png)

| Handy                                                                              |
| ---------------------------------------------------------------------------------- |
| ![Übersicht auf dem Handy](../../docs/screenshots/workbench/overview-phone-en.png) |

## Navigation

Was `<Workbench>` außer Zahlen und Hinweisen neben den Bereichen zeigen kann, jeweils nur, wenn die App es übergibt:

| Eigenschaft   | Was sie tut                                                                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notices`     | ein gelber Hinweis; mit `text` ein kurzes Wort statt der Zahl: `{ backup: { count: 1, text: "off", title: "Backup is off" } }`                                                                |
| `jobs`        | eine Marke für eine im Bereich gestartete Arbeit, die zu Ende ist: `{ packages: "done" }` oder `"failed"`; die App nimmt sie weg, sobald der Bereich geöffnet wird                            |
| `parts`       | Einträge unter einem Bereich, nach seinem Pfad: `{ connections: connectionParts(…) }`. Sie lassen sich wegklappen; die Werkbank merkt sich das je Person und Gerät (Handy: zuerst zugeklappt) |
| `search`      | die eigene Suche der App: `{ query, onQuery, results, onTab }`. `results` steht anstelle der Bereiche, solange etwas getippt ist; `onTab` kann das Wort ergänzen                              |
| `navHead`     | ein kurzer Text über der Suche, etwa wo man ist und der Weg zurück in die App                                                                                                                 |
| `phoneGroups` | `"tabs"`: auf dem Handy die Gruppen als eine Reihe von Reitern unter „Alle Bereiche“; `?areas=<group>` öffnet eine                                                                            |

![Gruppen als Reiter auf dem Handy](../../docs/screenshots/workbench/navigation-tabs-phone-de.png)

Ein Bereich, der umgezogen ist, behält seine alten Links: `createAreaList({ moved: { languages: "region#languages" } })` schickt `/workbench/languages?a=1` nach `/workbench/region?a=1#languages`. Für Rundgänge trägt die Navigation die Ankerpunkte `workbench.navigation`, `workbench.middle`, `workbench.customise` und `workbench.area:<path>`.

## Suche

`useWorkbenchSearch({ areas, texts, managed })` liefert das `search` der `AppBar`, solange die Werkbank offen ist. Sie findet Bereiche, die Einstellungen auf den Seiten der Standardbereiche mit ihren Werten, was die App ergänzt, und Abschnitte des Handbuchs: in Name, Pfad, Erklärung und Wert, in der Sprache der Person, ohne auf Akzente zu achten, und nur, was die Person öffnen darf. Kleine Wörter zählen nicht, „wo finde ich die Sicherung“ geht also auch. Wer eine Einstellung öffnet, landet direkt bei ihr, und sie leuchtet kurz auf.

Der Server bereitet vor, was es zu durchsuchen gibt; der Browser fragt beim ersten Buchstaben danach (`GET /api/workbench/search` und `/search/manual`) und sucht dann beim Tippen selbst.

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

| Das Handbuch kommt aus     | Mit                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Markdown-Seiten in der App | `manualFolder({ folder, href, leaveOut, path })`: `seite.md` auf Englisch, `seite.de.md` auf Deutsch; der Ordner muss im Image liegen                                                      |
| Einem Handbuch im Netz     | `manualIndex({ href })`: liest darunter `search/search_index.json`, wie mkdocs es schreibt; `{lang}` und `{version}` werden eingesetzt. Nur wenn jemand sucht, und höchstens einmal am Tag |
| Einer anderen Quelle       | `{ href, load(language) }` aus der App                                                                                                                                                     |

- **Nie ein Geheimnis:** Was `entries` nennt, wird gezeigt. Lass Passwörter, Tokens und Schlüssel weg, auch als `value`.
- **Ohne `href`** öffnet sich das Handbuch dort, wo das der App liegt (`manualUrl`, `manualOffline`).
- **Ein Bereich mit einem Fehler** fällt weg und steht im Protokoll; alles andere wird weiter gefunden.
- Was nur der Browser weiß, kommt in `entries` von `useWorkbenchSearch`.

Eine neue Einstellung auf einer Standardseite trägt ihren Textschlüssel in `STANDARD_SETTINGS` ein (`src/search.ts`) und ihren Wert in `src/server/search.ts`. Das Feld links filtert weiterhin nur die Navigation. Das Fenster selbst ist [`SearchResults`](../ui/README.de.md#searchresults) aus `@basis-app/ui`.

![Die Suche über die Werkbank: Einstellungen, Abschnitte des Handbuchs und eine Vorschau](../../docs/screenshots/workbench/search.png)

![Dasselbe auf dem Handy](../../docs/screenshots/workbench/search-phone-de.png)

## Werkbank anpassen

![Werkbank anpassen](../../docs/screenshots/workbench/customise-de.png)

Ausblenden betrifft nur die Navigation: Nichts wird abgeschaltet, Links und Suche erreichen einen ausgeblendeten Bereich weiterhin, und ein Bereich mit einem Hinweis ist trotzdem zu sehen. Die Installation hat eine Stufe (`createAreaList({ levels })`, `from` bei jedem Bereich) und dazu Bereiche, die für alle ein- oder ausgeblendet sind; das ändern nur Admins mit vollen Rechten. Jede Person kann ihre eigene Stufe wählen und weitere Bereiche nur für sich einblenden. Ohne eigene Stufe folgt sie der Installation, auch wenn sich diese später ändert.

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

Mit `sortable` an `CustomisePage` und `order={view.order}` an `<Workbench>` bringen Admins mit vollen Rechten auch die Gruppen und die Bereiche darin für alle in eine Reihenfolge: durch Ziehen am Griff oder mit den Pfeiltasten darauf. Gespeichert wird nur, was von der Reihenfolge der App abweicht; ein neuer Bereich erscheint also am Ende seiner Gruppe. `levelAs="select"` zeigt die Stufe als Auswahlliste. `useView(viewApi(), areas, { ownView: false })` gibt allen dieselbe Navigation, ohne „Meine Leiste“ und mit einem Schalter je Bereich.

![Ein Schalter je Bereich](../../docs/screenshots/workbench/customise-one-switch-de.png)

Eine App mit eigenem Seitenkopf nimmt `<CustomiseForm>`, dasselbe Formular ohne Kopf; seine `children` stehen oben. `recommended="household"` kennzeichnet die Stufe, die am besten passt, `levelHelp` steht neben dem Titel der Stufe, `saveBar={({ draft, busy, savable, message }) => …}` setzt die eigene Speicherleiste der App ein (die ungespeicherte Änderungen dann selbst bewacht), `ask` fragt, bevor Esc Änderungen verwirft, und `errorText` sagt, was beim Speichern schiefging.

![Reihenfolge von Gruppen und Bereichen](../../docs/screenshots/workbench/customise-order-de.png)

Am Fuß der Navigation zeigt eine Schaltfläche „27 ausgeblendete Bereiche anzeigen“ (3 davon eingerichtet) diese für den Moment, blass und kursiv, ohne eine Einstellung zu ändern; „Ausgeblendete verbergen“ räumt sie wieder weg. „Werkbank anpassen“ steht als Link darunter. Eine App, die ihren Zustand der Ansicht selbst hält, nimmt `<HiddenAreas count setUp open onToggle texts>` mit dem eigenen Link darin.

![Ausgeblendete Bereiche zeigen](../../docs/screenshots/workbench/hidden-areas-de.png)

## Fuß: Handbuch und Unterstützung

![Fuß der Navigation](../../docs/screenshots/workbench/foot-phone-en.png)

Am Fuß der Navigation zeigt die Werkbank „Handbuch für die Verwaltung“ und, nur wenn die App eine Adresse dafür hat, „Projekt unterstützen“. Beides kommt aus dem Port `AppInfo`; durch kommen nur http(s)-Links und Pfade der App selbst. Das Handbuch öffnet sich online (`manualUrl`; `{version}` und `{lang}` werden ausgefüllt, `{lang}` mit der Sprache der Oberfläche, „de“ oder „en“) oder eingebaut (`manualOffline`); ohne Auswahl ist es das eingebaute, wenn die App eines mitbringt. `help` jedes Bereichs ist eine Seite dieses Handbuchs, erreichbar über `useWorkbench().helpHref(area)`. `PageHead` zeigt sie von selbst als kleines „?“ direkt hinter dem Titel der offenen Seite (die Übersicht verlinkt den Anfang des Handbuchs); ein Abschnittskopf bekommt eines mit `manual="connections/#trusted"`, und `help={false}` lässt es weg.

```ts
// server
createWorkbenchServer({ …, app: { name: "Demo", version: "1.2.0",
  manualUrl: "https://manual.example.invalid/{version}/admin/", manualOffline: "/help/admin/",
  sponsorUrl: "https://sponsor.example.invalid/" } }); // PUT /api/workbench/help, full admins only

// browser: a settings page of the app
<HelpSetting help={frame.help} texts={texts} mayChange={frame.managed === null}
  save={async (mode) => { const help = await helpApi()(mode); frame.setHelp?.(help); return help; }} />
```

`navFoot` an `<Workbench>` ersetzt den Fuß. `<SupportLink href texts>` ist der Link allein, für einen eigenen Fuß.

## Designs

![Designs](../../docs/screenshots/workbench/designs-de.png)

Eingebaut sind automatisch (folgt dem Gerät), hell, dunkel und hoher Kontrast; ein Design ist die Vorgabe, jede Person kann ihr eigenes wählen. Ein eigenes Design hat eine Grundlage, eine Haupt- und eine Zweitfarbe; jede andere Farbe wird daraus abgeleitet und so weit heller oder dunkler gemacht, bis sie lesbar ist (WCAG 4,5:1, bei hohem Kontrast 7:1). Das Ergebnis ersetzt die Variablen `--ba-*` von `@basis-app/ui`. Jedes Design hat ein Logo (PNG, JPEG, WebP oder SVG bis 1 MB; ein SVG mit Skripten, Ereignissen oder Verweisen nach außen wird abgelehnt), einen Schriftzug (bis 30 Zeichen) und eigenes CSS (bis 50.000 Zeichen, kein `<`). Eine App bringt ihr eigenes Aussehen mit `createWorkbenchServer({ …, brand: { primary, secondary, logo } })` mit: Die eingebauten Designs, die niemand geändert hat, beginnen mit ihren Farben und ihrem Zeichen, und das Zeichen folgt den Aktualisierungen der App ([Anleitung](../../docs/guides/logo.de.md)). `?design=standard` in der Adresse lädt das Standarddesign ohne eigenes CSS.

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

Land und Bundesland, Zeitzone (Vorgabe Europe/Berlin) und Formate an einem Ort: Datum, 24 oder 12 Stunden, Trennzeichen für Zahlen, Währung davor oder dahinter, Standardwährung, Schreibweise von Telefonnummern und Standardvorwahl, Wochenbeginn und Arbeitstage, alles „Wie die Sprache“, solange nichts gewählt ist. Deutsche Feiertage sind als Regeln eingebaut (Osterregel, alle 16 Bundesländer, für 1990 bis 2100 mit Ablagos Rechner abgeglichen); Regionspakete bringen später in derselben Form Regeln für weitere Länder (Option `holidays`, `checkHolidayRules`).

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

## Sprachen

![Sprachen](../../docs/screenshots/workbench/languages-de.png)

Deutsch und Englisch sind eingebaut; Deutsch ist die Ausgangssprache und immer erlaubt, ebenso die Sprache der Installation. Jede Person wählt aus den erlaubten Sprachen; die Sprache der Installation gilt für alle anderen, für die Anmeldeseite (außer der Browser wünscht eine erlaubte) und für E-Mails. Wird eine Sprache weggenommen, die jemand gewählt hat, kommt erst eine Frage (409 `people-chose`, dann `confirm: true`); die Wahl bleibt gespeichert. Sprachpakete (eine Inhaltsart von `@basis-app/packages`) bringen Texte je Schlüssel: Was nicht mehr zu dieser Version passt (unbekannter Schlüssel, andere Platzhalter), fällt beim Laden weg, HTML und Steuerzeichen werden abgelehnt, und für fehlende Texte gilt Englisch, dann Deutsch.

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

## Im Browser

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

- Links die `SideNav` von `@basis-app/ui`: oben die Übersicht, dann Gruppen, vor jeder Gruppe und jedem Bereich ein Symbol (`icon` eines Bereichs, `groupIcons` der Liste, Namen aus dem Symbolsatz der Familie), neben jedem Bereich eine Zahl (graue Mengen, auch 0; gelbe Hinweise), Suche über Namen, „wann“ und frühere Namen.
- Zu sehen sind nur Bereiche, die die Person verwalten darf; die Seite eines anderen Bereichs sagt das statt ihres Inhalts.
- Zahlen erscheinen sofort; eine Seite ruft `useWorkbench().setCount(area, n)` oder `reloadCounts()` auf, wenn etwas dazukam oder wegfiel.
- Bis 767 px eine Spalte nach der anderen, wie in den Einstellungen eines Handys: die Bereiche (`/workbench?areas`, „für unterwegs“ zuerst) → Liste oder Seite → Eintrag, mit dem Weg zurück darüber (`PhoneHead`).
- `PageHead`: Oberzeile, Titel mit „?“ ins Handbuch, die Einleitung auf dem Handy auf eine Zeile gekürzt.
- Formulare enden mit der `SaveBar` von `@basis-app/ui`.

Bevor etwas verloren geht, fragen die Seiten im eigenen Fenster der App, mit einem Knopf, der sagt, was passiert („Löschen“). `<Workbench>` bringt dafür `<Questions />` aus `@basis-app/ui` mit. Eine App, die eine Seite außerhalb des Rahmens zeigt, setzt eins nahe an ihre Wurzel; sonst fragt der Browser. Seiten mit `ask` nehmen eine eigene Rückfrage der App: `ask(question, { yes, danger })`.

## Auf dem Server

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

Jede Route der Werkbank gehört zu einem Bereich; eine Route ohne Bereich steht nur Admins mit vollen Rechten offen. In den Tests der App muss `unboundRoutes(workbench.rules, router.routes)` leer sein; `areasWithoutRoute` und `unknownAreasInRules` finden vergessene Routen und Tippfehler.

| Handy: Bereiche                                                                | Handy: ein Eintrag                                                           |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| ![Bereiche auf dem Handy](../../docs/screenshots/workbench/phone-areas-de.png) | ![Eintrag auf dem Handy](../../docs/screenshots/workbench/phone-page-de.png) |

## Systemzustand

Wie es der App und ihrem Server geht, auf einer Seite:

- **Auslastung:** CPU, Arbeitsspeicher und Netzwerk des Containers (cgroup v2 / v1 und `/proc`), eine Messung je Minute, die letzte Stunde im Arbeitsspeicher.
- **Der ganze Server:** CPU und Arbeitsspeicher des Rechners, soweit der Container sie sieht.
- **Prozesse:** was im Container läuft, mit CPU und Arbeitsspeicher. Gelesen wird nur der Name eines Programms, nie seine Argumente, denn darin können Passwörter stehen.
- **Speicherplatz:** wie voll jeder Ordner ist, mit Warnschwelle und Grenze. In den Container eingebundene Ordner kommen von selbst dazu; sie werden angezeigt, aber nur die Ordner, die die App nennt, geben einen Hinweis oder halten sie an.
- **Im Hintergrund:** die Warteschlangen der App und der Pakete und, wenn der Speicher es messen kann, langsame Abfragen.

Was sich nicht messen lässt, sagt das; geschätzt wird nichts.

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

Im Browser der Bereich `health` aus [`standardAreas`](#standardbereiche) (eine eigene Liste nimmt `HEALTH_AREA`) und `<HealthPage texts={texts} />` mit `@basis-app/workbench/health.css`. Die Kurven, Tabellen und Balken sind [Bedienelemente aus `@basis-app/ui`](../../website/handbook/pages/measures.de.md), die auch deine eigenen Daten nehmen. Eine App, die anders misst, setzt `createLoadSampler`, `createStorageWatch` und `createHealthServer` selbst zusammen.

| Computer                                                         | Handy                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Systemzustand](../../docs/screenshots/workbench/health-de.png) | ![Systemzustand auf dem Handy](../../docs/screenshots/workbench/health-phone-en.png) |

## Externe Dienste

Jeder Aufruf der App und der Pakete nach außen wird gemessen: Dienst, Paket, Zweck, Konto, Zeitpunkt, Dauer bis zur ersten Antwort und insgesamt, Bytes hinaus und herein, Ergebnis. Nie Inhalte, Adressen oder Geheimnisse. Einzelne Aufrufe bleiben 35 Tage, danach Monatssummen für 24 Monate, im Arbeitsspeicher oder in SQLite (`sqliteCallStore(new DatabaseSync(path))`, eigene Tabellen); Ablago übergibt seinen Speicher auf PostgreSQL hinter demselben `CallStore`.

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

Im Browser `<ServicesPage texts={texts} />` (mit `package` für die Seite eines Pakets) und `@basis-app/workbench/services.css`.

| Computer                                                             | Handy                                                                                    |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Externe Dienste](../../docs/screenshots/workbench/services-de.png) | ![Externe Dienste auf dem Handy](../../docs/screenshots/workbench/services-phone-en.png) |

## KI-Assistenten

Ein Bereich, um einen KI-Assistenten ohne Handbuch zu verbinden und zu sehen, welche jetzt handeln dürfen. Oben die eine Adresse, die ein KI-Assistent braucht (der MCP-Endpunkt), zum Kopieren, mit einer Warnung, wenn sie nur im Heimnetz funktioniert; darunter eine Anleitung je KI-System (Claude im Browser und in den Apps, Claude Code, andere KI-Assistenten, die MCP mit OAuth sprechen); dann jeder zugelassene KI-Assistent jeder Person, mit der Person, wann er zugelassen und zuletzt benutzt wurde, und „Trennen“. Was jeder darf, steht weiterhin in der Tabelle der Berechtigungen.

In drei Spalten (`AiAssistantList`, `AiAssistantPage`) zeigt die Seite eines KI-Assistenten seine Berechtigungen in Kurzfassung: eine Zeile je Paket, in dem etwas erlaubt ist, getrennt nach dem, was er ohne und was er nach Rückfrage tut. Mit `rightsApi="/api/rights"` liest die Seite sie aus der Tabelle der Berechtigungen. `callsHref={(a) => callsOfHref("/workbench/calls", "assistant", a.id)}` führt zu seinen Aufrufen; bekommt `CallList` das `?who=` der Adresse als `who`, ist der Filter auf diesen KI-Assistenten gesetzt. Der Server sucht sie in allen aufgehobenen Aufrufen, nicht nur in den geladenen. `callsWithResultHref("/workbench/calls", "failed")` macht dasselbe für ein Ergebnis: Gib `CallList` das `?result=` der Adresse als `result`.

```ts
import { assistantsRoutes } from "@basis-app/server";

const assistants = assistantsRoutes({ oauth, store, authenticate }); // GET /api/assistants, DELETE /api/assistants/:id, PUT /api/assistants/pairing, admins only
```

**Anlernen.** Neue KI-Assistenten werden nur angenommen, solange das Anlernen offen ist, wie beim Anlernen eines Zigbee-Geräts. Der Abschnitt „Neue KI-Assistenten“ öffnet es für zwei Minuten mit Countdown (frische Anmeldung nötig) und schließt es vorzeitig; nach der ersten neuen Zulassung schließt es sich von selbst. Schon zugelassene KI-Assistenten verbinden sich weiterhin. Mit `pairing: "open"` am `OAuthServer` ist der Abschnitt nicht zu sehen.

Im Browser `<AiAssistantsPage texts={texts} app="CustosHome" rightsHref="/workbench/rights" />` und `@basis-app/workbench/ai-assistants.css`; `demoAiAssistants()` aus `@basis-app/workbench/demo` antwortet mit ausgedachten Daten.

| Computer                                                                                        | Handy                                                                                                |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ![KI-Assistenten](../../docs/screenshots/workbench/ai-assistants-de.png)                        | ![KI-Assistenten auf dem Handy](../../docs/screenshots/workbench/ai-assistants-phone-en.png)         |
| ![Anlernen offen, mit Countdown](../../docs/screenshots/workbench/ai-assistants-pairing-de.png) | ![Anlernen offen auf dem Handy](../../docs/screenshots/workbench/ai-assistants-pairing-phone-en.png) |

## Versionen, Aktualisierungen und Bestandteile

Version, Baudatum, Commit und Prüfsummen des Images mit einer Zusammenfassung zum Kopieren für den Support (nur Versionen, nie Passwörter oder Schlüssel); „Nach neueren Versionen suchen“ nur auf Knopfdruck (die Releases der App auf GitHub, Node.js und das Basis-Image auf endoflife.date, Bibliotheken auf npm); die Bestandteile des Baus (SBOM) mit den Änderungen gegenüber der vorigen Version, geänderte Lizenzen zuerst, und die Liste als CSV; installierte Pakete.

Die Bestandteile stehen in zwei Teilen: die App und wovon sie abhängt, und Betriebssystem und Laufzeit im Container. Ein Klick auf eine Lizenz oder auf „Alle Bestandteile“ öffnet die Liste. Sie lässt sich nach Name, Version, Lizenz und danach sortieren, wodurch ein Bestandteil dazukam, hat eine Suche und Filter und wird erst dann geladen (`GET <api>/versions/components`). Ein aufgeklappter Bestandteil zeigt, warum er dabei ist: den kürzesten Weg von der App oder dem Image durch jeden Bestandteil, der ihn braucht, und was er selbst mitbringt. Wo die Liste es nicht sagt, sagt die Seite das.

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

Die Liste entsteht beim Bau des Images, aus dem, was das Image wirklich enthält. `@basis-app/workbench` bringt dafür den Befehl `basis-components` mit; ruf ihn in der letzten Stufe des Dockerfiles auf, wenn die Pakete für den Betrieb an ihrem Platz sind:

```dockerfile
RUN node node_modules/@basis-app/workbench/dist/versions/components-cli.js \
      --app /app/server --root /app --bundled /app/license-bundled.json --apk \
      --name "Demo House" --version "$APP_VERSION" --out /app/components.csv
```

Er listet die App (Ebene 0), jedes npm-Paket, das die App über ihre `dependencies` erreicht (aufgelöst wie in Node, Ebene 1 für die von der App genannten, 2 und mehr für die mitgebrachten), Code, den andere Pakete in sich tragen (`--bundled`, die `.github/license-bundled.json` der Lizenzprüfung), Node.js und mit `--apk` die Systempakete eines Alpine-Images, gelesen aus der Datenbank von apk, mit dem Paket und dem Commit in aports, aus denen sie gebaut sind. Die Spalte `required-by` nennt, was einen Bestandteil direkt braucht, als `kind:name@version`, getrennt durch `|`; `app` ist die App, `image` das, was das Image selbst nennt (`/etc/apk/world`). Eine Liste ohne diese Spalte bleibt lesbar, nur ohne die Wege. Ohne die Datei (ein eigener Bau ohne diesen Schritt) sagt die Seite, dass der Bau keine Liste mitbringt. `componentsFromFile(path, { version, path })` liest auch die Liste der vorigen Version, für die Änderungen.

Eine App, die als Image des gemeinsamen Image-Workflows ausgeliefert wird, übergibt `latestVersion: registryLatestVersion({ image: "ghcr.io/owner/app", version })` an `createVersionsServer` und an `app` von `createWorkbenchServer`: Das liest mit einem anonymen Token die Versionsangabe am Image-Index des Kanals der laufenden Version (`next`, `beta` oder `latest`), merkt sich die Antwort 6 Stunden lang und lädt keine Schicht herunter. Die Karte der Übersicht sagt dann, ob es eine neuere Version gibt, statt „Updates werden nicht geprüft“.

`checkLicences(components, policy)` prüft einen Bau gegen die Regeln des Projekts (erlaubt, nur eigenständig, gesperrt, Ausnahmen mit Grund) und ist für die CI der App gedacht. Im Browser `<VersionsPage texts={texts} />` mit `@basis-app/workbench/versions.css`.

| Computer                                                                                    | Handy                                                                                        |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Versionen und Bestandteile](../../docs/screenshots/workbench/versions-de.png)             | ![Versionen auf dem Handy](../../docs/screenshots/workbench/versions-phone-en.png)           |
| ![Alle Bestandteile, einer aufgeklappt](../../docs/screenshots/workbench/components-de.png) | ![Alle Bestandteile auf dem Handy](../../docs/screenshots/workbench/components-phone-en.png) |

## Gemeldete Fehler

Fehler aus dem Browser und vom Server, nach Ursache zusammengefasst (Quelle, Name, Form der Meldung und erste Stelle im Code), mit Anzahl, erstem und letztem Zeitpunkt, Versionen und Bereichen. E-Mail-Adressen, Tokens, Schlüssel, Kennungen, Query-Strings und IP-Adressen werden entfernt, bevor etwas gespeichert wird. Die Liste steht in der Mitte, mit „Erledigte zeigen“; der gewählte Fehler bietet „Als erledigt markieren“ und „Auf GitHub melden“ an, ein vorausgefülltes Issue im Repository der App, das erst abgeht, wenn die Person es dort abschickt.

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

| Computer                                                            | Handy                                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![Gemeldete Fehler](../../docs/screenshots/workbench/errors-de.png) | ![Gemeldete Fehler auf dem Handy](../../docs/screenshots/workbench/errors-phone-en.png) |

## Fehler melden

Jede angemeldete Person kann aus dem Menü unter dem eigenen Namen einen Fehler melden (`report` der Kopfleiste), in einem Fenster über der Seite, auf der er auftrat: ein kurzer Text, bis zu zwei Bildschirmfotos (auch mit Strg+V eingefügt) und die technischen Angaben, ausgefüllt und vor dem Senden zu sehen: Versionen von App und Paketen, Browser, Gerät, Bildschirm, Sprache, Zeitzone, die letzten Seiten (ohne Kennungen und Query-Strings) und die letzten Fehler des Browsers. „In die Zwischenablage kopieren“ gibt dasselbe als Text für eine E-Mail. „Meine Meldungen“ zeigt, was die Person geschickt hat, offen oder erledigt. Schließt man das Fenster vor dem Senden, bleibt der Text erhalten. Die Admins finden die Meldungen im Bereich der gemeldeten Fehler, über den Fehlern, die die App selbst bemerkt hat, markieren sie als erledigt oder entfernen sie (der Person bleiben dann nur Datum und „erledigt“) und öffnen ein vorausgefülltes GitHub-Issue der App: Beschreibung, Version und Angaben, nie die Bilder oder das Konto, und abgeschickt wird es erst dort von Hand.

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

**Formular und Bereich sind nur zusammen sinnvoll.** Gibt es nur eines davon, schreibt `createWorkbenchServer` beim Start ins Protokoll, was fehlt (`reportHints`).

![Das Menü mit beiden Einträgen](../../docs/screenshots/workbench/account-menu-de.png)

| Werkbank                                                                  | Handy: das Formular der Person                                                       |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Meldungen von Personen](../../docs/screenshots/workbench/report-de.png) | ![Fehler melden auf dem Handy](../../docs/screenshots/workbench/report-phone-en.png) |

## Protokoll

Was die App getan hat, Schritt für Schritt: ein Logger mit Stufen (trace … fatal) und Modulen, wer gefragt hat aus dem Zusammenhang der Anfrage (Personen und Systemkonten von Paketen), Geheimnisse entfernt. Jeder Eintrag geht als lesbare Zeile nach stdout für die Protokolle des Containers und in einen Ringspeicher (höchstens 10.000 Einträge) für die Ansicht der Werkbank: live, gefiltert nach Stufe, Modul, Konto und Text, eine Anfrage durch alle Module verfolgt, zum Kopieren für den Support. Der Debug-Modus wird in der Werkbank für alle Prozesse oder mit `LOG_LEVEL=debug` beim Start eingeschaltet und endet nach 24 Stunden von selbst. Das Protokoll, wer was getan hat, bleibt davon getrennt; die Ansicht kann es öffnen.

**Das verbindet eine App einmal,** dann erzählt ihr Protokoll den normalen Ablauf von selbst ([was ins Protokoll gehört](../../docs/guides/build-an-app.de.md#was-ins-protokoll-gehört)):

- `startLog` hebt das Protokoll so auf, wie ein Admin es gewählt hat, in jedem Prozess, und schreibt Start und Ende.
- `logRequests` schreibt einen Eintrag je Anfrage mit Dauer und wer gefragt hat: Änderungen als Info, Lesen als Debug, Antworten ab 500 als Warnung. Keine Abfrageteile der Adresse, keine Token in Pfaden; `quiet` nennt, was Seiten immer wieder fragen.
- `auditToLog` wiederholt aus dem Prüfprotokoll, wer was getan hat, ohne dessen Angaben.

**Zeilen in der Sprache dessen, der sie liest:** Ein Eintrag wird auf Englisch geschrieben und kann den Schlüssel eines Textes mitbringen. Die Seite zeigt diesen Text in der Sprache der Person und die englische Zeile, wenn es ihn dort nicht gibt; das Protokoll des Containers, der Log-Server und „Eintrag kopieren“ bleiben englisch, damit sich eine Zeile überall wiederfinden lässt. Die Zeilen, die basis-app selbst schreibt, haben ihre Schlüssel (`workbench.log.line.…`, Aktionen des Prüfprotokolls `workbench.log.action.…`); eine App nimmt die Schlüssel ihrer eigenen Zeilen in ihre Texte auf:

```ts
logger.info("Check done", { entries: 18, changes: 0 }, "checks.log.done"); // the details fill the text
logger.info(
  "Check done",
  { ms: 310 },
  { key: "checks.log.done", values: { entries: 18, changes: 0 } },
);
// de: "checks.log.done": "Prüfung fertig, {entries} Einträge, {changes} Änderungen"
```

Ohne `values` füllen die Angaben den Text. Ein Wert darf selbst ein Text sein (`{ key }`), und Werte gehen durch dieselbe Prüfung auf Geheimnisse wie die Angaben. Mit `createLog({ texts })` findet die Suche der Seite auch die Zeilen der App so, wie die Person sie liest, auch auf dem Datenträger; ohne das nur die von basis-app. Eine eigene Aktion der App im Prüfprotokoll bekommt den Schlüssel `workbench.log.action.<Aktion>`.

**Im Bereich Protokollierung** (`LOGGING_AREA`, `LoggingPage`, mit derselben `log.css`) wählt ein Admin die Stufe, Arbeitsspeicher oder Datenträger, wie lange und wie viel, und einen Log-Server (Syslog, RFC 5424, über UDP, TCP oder TLS) mit Testzeile ([Handbuch](../../docs/manual/logging.de.md)). Den Datenträger gibt es, wenn `createLog` einen eigenen `folder` im Datenordner bekommt. `LOG_LEVEL` gilt, bis ein Admin eine Stufe wählt. Mit mehreren Prozessen bekommt jeder seinen eigenen Namen `process`, der nach einem Neustart gleich bleibt.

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

| Computer                                                  | Handy                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| ![Protokoll](../../docs/screenshots/workbench/log-de.png) | ![Ein Eintrag des Protokolls auf dem Handy](../../docs/screenshots/workbench/log-phone-en.png) |

![Protokollierung](../../docs/screenshots/workbench/logging-de.png)

## Rundgänge und Tipps

Kurze Rundgänge, die in der echten App Schritt für Schritt zeigen, wo etwas ist, und ein Tipp des Tages in einem Satz. Beides sind Daten, kein Code, im Format der Paketinhalte `tours` und `tips` (`@basis-app/packages`, `schema/contents/`), und kommt aus drei Quellen: der App selbst (sie darf einen Rundgang beim ersten Besuch einer Seite starten), installierten Paketen (ein Rundgang, der nach dem Installieren startet, wird 30 Tage lang als Tipp angeboten; vor den Schlüsseln steht die Kennung des Pakets) und Admins, die in der Werkbank eigene schreiben (`own:` davor). Geprüft wird wie in der Paket-Registry; was dort durchkommt, kommt auch hier durch. Ein Rundgang oder Tipp, dessen Ankerpunkt oder Ziel es nicht mehr gibt, ist rot markiert und läuft nicht.

Ein Rundgang oder Tipp zeigt nur auf Ankerpunkte, die die App anmeldet (`anchors`, dieselbe Liste, gegen die die Registry prüft); in der Seite trägt das Element `data-anchor="<name>"` (`anchor("rooms.new")`). Tipps sehen nur Personen, die die Seite ihres Ziels öffnen dürfen; Rundgänge und Tipps mit `for: admins` nur Personen, die etwas verwalten dürfen.

In der Werkbank listet der Bereich **Rundgänge** jeden Rundgang mit Herkunft, Start, Zielgruppe und Schritten. Eigene sind eine YAML-Datei zum Bearbeiten, mit der Liste der Ankerpunkte, „In der App zeigen“ (die App öffnet sich in einem neuen Fenster, ein Klick auf eine Stelle nimmt ihren Ankerpunkt), „Prüfen“ mit Zeile und Ursache und „Ausprobieren“ in einem neuen Fenster. Rundgänge der App und der Pakete lassen sich ansehen und als eigene kopieren. Im Bereich **Tipps** schreibst du eigene Tipps und passt die der App und der Pakete an: Die Anpassung liegt getrennt, übersteht Aktualisierungen, zeigt einen Vergleich, wenn sich das Original geändert hat, und geht mit einem Klick zurück. Jeder Rundgang und jeder Tipp hat einen Schalter für alle; Speichern überschreibt nie, was jemand anderes geändert hat. Jede Person kann einzelne Tipps ausblenden oder den Tipp des Tages abschalten.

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

| Werkbank: Rundgänge                                                            | Handy: ein Rundgang eines Pakets                                                              |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| ![Rundgänge](../../docs/screenshots/workbench/tours-de.png)                    | ![Ein Rundgang auf dem Handy](../../docs/screenshots/workbench/tours-phone-en.png)            |
| ![Tipps](../../docs/screenshots/workbench/tips-de.png)                         | ![Tipps auf dem Handy](../../docs/screenshots/workbench/tips-phone-en.png)                    |
| ![Ein laufender Rundgang](../../docs/screenshots/workbench/tour-player-de.png) | ![Tipp des Tages auf dem Handy](../../docs/screenshots/workbench/tip-of-the-day-phone-en.png) |
| ![Entdecken](../../docs/screenshots/workbench/discover-de.png)                 |                                                                                               |

## Pakete

Die Seiten der Paketverwaltung von `@basis-app/packages`. In der Mitte drei Reiter mit je einer Zahl, in jeder App gleich und auch in einer schmalen Spalte nebeneinander, mit Suche: **Installiert**, **Neue Versionen** (oben „Alle aktualisieren (n)“) und **Verfügbar** (was die Kataloge nach „Katalog abrufen“ anbieten, mit Kategorien und „für den Start“). Rechts ein Paket (Version, Herausgeber geprüft oder nicht, Herkunft, Inhalte, was sein Code darf, ältere Versionen, Beschreibung und Änderungen), sein Code bei der Arbeit (Zustand, Systemkonto, Aufrufe, letzte Zeilen, Aktionen zum Starten) und seine gespeicherten Daten. Mit `cataloguePageHref={(id, language) => …}` führt der Kopf eines Pakets, das der offizielle Katalog anbietet, zu dessen Seite auf der Website des Katalogs, auf der alles steht, was es kann. Abrufen und Suchen lassen den gewählten Reiter stehen; die Zahlen darin und eine Zeile darüber sagen, was gefunden wurde. Die Seiten holen ohne Klick nichts aus einem Katalog; eine App darf den offiziellen beim Öffnen des Bereichs selbst abrufen, mit `view.fetchCatalogues(false, { quiet: true })`: Der Knopf bleibt ruhig, und eine Zeile sagt es.

Jeder Schritt öffnet zuerst eine Vorschau, im großen Fenster von `@basis-app/ui` über der Seite (lade `@basis-app/ui/dialog.css`): Inhalte je Art, Berechtigungen des Codes mit markierten neuen, mitkommende Abhängigkeiten, Größe. Die Schaltflächen bleiben am Fuß des Fensters, während die Liste scrollt, und das Ergebnis steht im selben Fenster, ein Schritt je Paket. Ein Klick auf „Installieren“ bestätigt, was die Vorschau aufzählt; nur eine zweifelhafte Herkunft oder ein erstmals genannter Herausgeber verlangt ein eigenes Häkchen, als nummerierter Schritt im Fenster. Alles, was die App sonst schon erlaubt, läuft ohne Frage. Was der Code darf, ist für den Menschen formuliert, der es liest: Werkzeuge für KI-Assistenten, die nur lesen, in einer Zeile, eines, das etwas ändert, markiert, eine Adresse mit dem Namen ihrer Einstellung. Eine Vorschau, die nicht laufen kann, bietet nur „Schließen“ an, mit den Gründen darüber.

„Nach neuen Versionen suchen“ und „Alle aktualisieren (n)“ machen eine gemeinsame Vorschau; ein Fehler hält die anderen nicht auf. Neben der Liste: ein Paket oder eine Sammeldatei hochladen (für eine App ohne Internet), weitere Kataloge mit ihren Schlüsseln und der Verlauf. Ohne Klick wird nichts aus einem Katalog geholt; die tägliche Suche ist zunächst aus.

Ein installiertes Paket hat immer dieselben Reiter:

- **Übersicht:** Angaben, Links, was sein Code darf, der Code bei der Arbeit mit seinen Aktionen und was mitkommt.
- **Einstellungen**: ein Formular aus `code.settings` seines Manifests mit einer Prüfung je Feld, Geheimnisse nur als „gespeichert“, der Entwurf gilt auch im Reiter „Ausprobieren“; oder eine Zeile, dass es keine gibt; dazu seine gespeicherten Daten. Routen: `GET|PUT /item/<id>/settings` auf `PackageManager.settings` und `saveSettings`. Unter einer gespeicherten HTTPS-Adresse zeigt „Zertifikat prüfen“ Fingerabdruck, Aussteller und Gültigkeit, und „Diesem Zertifikat vertrauen“ legt sich auf genau dieses fest, für Geräte zu Hause mit selbst ausgestelltem Zertifikat (Routen `GET|PUT|DELETE /item/<id>/settings/certificate/<key>`).
- **Verlauf**: eine Karte zur Nutzung für heute, 7 oder 30 Tage mit Aufrufen, Fehlschlägen, Dauer, höchstem Speicher, erreichten Grenzen und den Grenzen des Paket-Läufers, dann eine Liste aus Aufrufen, Protokollzeilen, Installationen, Aktualisierungen und Entfernungen mit Suche und „Nur Fehler zeigen“. Ein Aufruf klappt auf zu seiner Art, dem betroffenen Eintrag und seinem Ergebnis. Der Paket-Läufer hält Dauer, Speicher und Grenze je Aufruf fest und schreibt den Verlauf in den Speicher (`packages.history.<id>`), 30 Tage lang (`keepDays`).
- **Ausprobieren**, nur wenn ein Paket `code.test` nennt: eine Beispieldatei wählen, der Paket-Läufer ruft das Paket nur lesend auf (`PackageRunner.tryOut`, Route `POST /item/<id>/test`), und die Seite zeigt ok oder Fehler, Zeit und Speicher, Notizen je Seite, Protokollzeilen und die erzeugten Dateien zum Ansehen oder Herunterladen. Behalten wird nichts. Das Demo-Paket „Clean scans“ zeigt es.

Der offene Reiter steht in der Adresse als `?tab=settings`, `?tab=test` oder `?tab=history`. Die Reiter sind `Tabs` und `TabPanel` von `@basis-app/ui`.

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

Ein Paket, das jede Person in ihrem eigenen Konto verbindet (`code.instances: "user"`), zeigt im Reiter „Einstellungen“ keine Verbindungen: Der Admin sieht, wer es seit wann verbunden hat, und nennt die **erlaubten Hosts im Heimnetz** (Route `GET|PUT /item/<id>/users`; `personName(id)` nennt die Personen). Ihre eigenen Angaben tragen die Personen unter Mein Konto → Schnittstellen ein.

![Einstellungen zu den Benutzern eines Pakets](../../docs/screenshots/workbench/packages-users-de.png)

`@basis-app/packages` ist eine Abhängigkeit: Die Prüfungen von Rundgängen, Tipps und Versionsbereichen kommen daher, auch in einer App ohne Paketverwaltung. Gib dem `PackageManager` die erlaubten Sprachen (`languages: () => allowed`), dann warnt die Vorschau, wenn Rundgänge und Tipps eines Pakets eine davon nicht mitbringen.

| Ein Paket                                                   | Vorschau von „Alle aktualisieren“                                     | Handy                                                                                      |
| ----------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![Pakete](../../docs/screenshots/workbench/packages-de.png) | ![Vorschau](../../docs/screenshots/workbench/packages-preview-de.png) | ![Verfügbare Pakete auf dem Handy](../../docs/screenshots/workbench/packages-phone-en.png) |

## Anmeldeschutz

Der Bereich **Anmeldeschutz** kommt mit `USERS_AREA` mit, und die Werkbank zeigt seine Seite `SignInProtectionPage` von selbst: Die App muss dafür keinen Inhalt liefern. Er enthält

- **Fehlversuche:** wie viele erlaubt sind und wie lange eine Sperre dauert, je Person und Adresse und je Adresse über alle Personen, dazu die Adressen oder Netze, die nie gesperrt werden,
- **Zwei-Faktor-Anmeldung und Passkeys:** von wem sie verlangt werden, von allen, die verwalten dürfen, und von allen anderen,
- **Anmeldung über einen Anbieter** (OpenID Connect), deren Felder mit dem Schalter aufgehen,
- **Gesperrte Anmeldungen**, jede mit „Freigeben“.

Wer von Admins etwas verlangt, das er oder sie selbst noch nicht eingerichtet hat, wird vorher gefragt. Wer schon angemeldet war, sieht `SetUpNotice` über der App (`needs` ist `setUp` aus `GET /api/account`); ab der nächsten Anmeldung setzt der Server die Pflicht durch ([Server-Anleitung](../../docs/guides/server.de.md)).

Den Schutz lockern, etwas zur Pflicht machen und den Anbieter ändern braucht eine frische Anmeldung; die Seite sagt das, bevor jemand zu tippen beginnt. Den Anbieter speichert nur, wer die gesamte Verwaltung hat. Die Routen sind in `@basis-app/server` (`accountRoutes`, `passkeyRoutes`, `oidcRoutes`); ein Teil, dessen Routen die App nicht anbietet, fehlt. Wer die Benutzer verwaltet, verwaltet auch diesen Bereich. Eine App, deren Routen woanders liegen oder die eine eigene Seite hat, gibt sie als Inhalt von `sign-in-protection` zurück. Die Teile `SignInProtection` und `SignInProvider` gibt es auch einzeln.

| Auf Deutsch                                                                  | Auf Englisch                                                                              | Auf dem Handy                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Anmeldeschutz](../../docs/screenshots/workbench/sign-in-protection-de.png) | ![Anmeldeschutz auf Englisch](../../docs/screenshots/workbench/sign-in-protection-en.png) | ![Auf dem Handy](../../docs/screenshots/workbench/sign-in-protection-phone-de.png) |

Die Anmeldung über einen Anbieter, eingeschaltet:

![Anmeldung über einen Anbieter](../../docs/screenshots/workbench/sign-in-provider-de.png)

Die Seite Benutzer, bevor eine Person gewählt ist, mit dem Schalter für das Passwort:

![Benutzer und Passwort](../../docs/screenshots/workbench/users-lead-de.png)

## Freigaben

`APPROVALS_AREA`, `<ApprovalsPage texts={texts} />` und `@basis-app/workbench/approvals.css`: Was ein KI-Assistent ändern möchte, wartet hier, bis die Person es erlaubt oder ablehnt, dazu Freigaben für kurze Zeit und die Mitteilungen dieses Geräts. Die Seite spricht mit `approvalRoutes` aus `@basis-app/server` (`api`, Vorgabe `/api/approvals`; `pushApi`, Vorgabe `/api/push`). Jeder antwortet nur für sich, deshalb zeigt eine App sie auch auf einer eigenen Seite für Personen ohne Werkbank; eine Mitteilung öffnet sie mit `#<id>` der Rückfrage. Der Zähler `approvals` bekommt die Anfrage der Person, die fragt: `approvals: async (request) => ({ todo: … })`. Wie man es verbindet: [Anleitung zum Server](../../docs/guides/server.de.md#7a-die-app-fragt-die-person-selbst).

| Auf Deutsch                                                     | Auf Englisch                                                                 | Handy, nach einer Freigabe                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Freigaben](../../docs/screenshots/workbench/approvals-de.png) | ![Freigaben auf Englisch](../../docs/screenshots/workbench/approvals-en.png) | ![Auf dem Handy](../../docs/screenshots/workbench/approvals-phone-de.png) |

Unter Mitteilungen steht bei jedem Gerät, wann die letzte verschickt wurde oder scheiterte; Geräte, die ihre verloren haben, stehen in einer eigenen Liste. Ein Browser, der sie verloren hat, schaltet sie beim Öffnen der Seite von selbst wieder ein; damit das überall geschieht, ruft eine App beim Start `renewPush(browserPush(), send)` auf.

| Auf Deutsch                                                                      | Auf Englisch                                                                                  |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![Mitteilungen](../../docs/screenshots/workbench/approvals-notifications-de.png) | ![Mitteilungen auf Englisch](../../docs/screenshots/workbench/approvals-notifications-en.png) |

## Abfrageprotokoll

`CALL_LOG_AREA` und `<CallsSettingsPage view={useCalls({ visible })} texts={texts} here={href("call-log")} />` mit `@basis-app/workbench/calls.css`: was von jedem Aufruf neben seiner Zeile aufbewahrt wird, wo, wie lange und für wen, dazu der Debug-Modus, der eine Weile alles behält. Die Seite braucht `createCallsServer({ requests })`; dessen Regeln binden die Einstellungen an den Bereich `call-log`, das Recht für Aufrufe allein öffnet sie nicht. Mit `logHref` an `CallPage` führt ein Aufruf, dessen Antwort nicht aufbewahrt wurde, hierher.

Die Seite eines fehlgeschlagenen Aufrufs sagt in den Worten des Pakets, warum er scheiterte, und was man tun kann. Der Grund steht in der Zeile des Protokolls selbst (höchstens 300 Zeichen, Geheimnisse unkenntlich), also unabhängig davon, was das Abfrageprotokoll aufbewahrt. Ob die Verbindung seitdem wieder funktioniert, liest die Seite aus den geladenen Aufrufen. Mit `connectionHref={(pkg, connection) => …}` an `CallPage` führt der Rat zur Verbindung. Einzelheiten, die vor einem Neustart nur im Arbeitsspeicher lagen oder älter sind, als sie aufbewahrt werden, nennt die Seite als nicht mehr da (`RequestLog.join` sagt es in `details.gone`).

![Abfrageprotokoll](../../docs/screenshots/workbench/calls-settings-de.png)

## Wartungsmodus

`MAINTENANCE_AREA`, `<MaintenancePage texts={texts} />` und `@basis-app/workbench/maintenance.css`: eine Wartung mit Text, Beginn und voraussichtlichem Ende ankündigen, sofort sperren, alle abmelden, sie beenden und sehen, wer angemeldet ist. Die Seite spricht mit `maintenanceRoutes` aus `@basis-app/server` (`api`, Vorgabe `/api/maintenance`). `<MaintenanceBar>` von `@basis-app/ui` zeigt allen den Countdown. Wie man es verbindet: [Handbuch zum Wartungsmodus](../../docs/manual/maintenance.de.md#für-entwickler).

| Aus                                                                   | Angekündigt                                                                                   | Handy                                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Wartungsmodus](../../docs/screenshots/workbench/maintenance-de.png) | ![Angekündigt, mit der Leiste](../../docs/screenshots/workbench/maintenance-announced-de.png) | ![Auf dem Handy](../../docs/screenshots/workbench/maintenance-phone-en.png) |

## Arbeitsbereich

`WorkArea` ist der Ort neben der Werkbank, an dem Menschen jeden Tag arbeiten: `views` links, `list` in der Mitte, `page` rechts. Ohne `views` steht die Liste links (zwei Spalten); eine einzelne Spalte ist nicht möglich. Die App gibt ihm seinen Namen (`name`), die Breiten gelten je Person und Gerät, und auf dem Handy geht es Schritt für Schritt mit dem Weg zurück darüber (`open`, `home`). Mit `support` (einer Adresse) steht „Projekt unterstützen“ links unten, auf dem Handy unter der Liste; nimm dieselbe Adresse wie für `sponsorUrl`.

![Der Arbeitsbereich des Schaufensters: Stockwerke, Räume, ein Raum](../../docs/screenshots/workbench/work-area.png)

![Der Arbeitsbereich auf dem Handy, „Projekt unterstützen“ unter der Liste](../../docs/screenshots/workbench/work-area-phone-en.png)

## Mein Konto

**In einer App zeigst du es als Fenster**: `MyAccountDialog` nimmt dieselben Optionen ohne `back`, dazu `onClose`. `usePageBelow(router, isWindow, start)` hält die Seite, auf der die Person war, darunter, auch nach dem Neuladen und wenn die Adresse direkt geöffnet wurde ([Anleitung](../../docs/guides/build-an-app.de.md#was-jede-app-hat)). `MyAccount` ist, was darin steht. `onAccount(answer)` meldet der App das Konto nach dem Laden und nach jeder Änderung, für Name und Bild in der App-Leiste.

**Bild**: im Browser gewählt, rund zugeschnitten und verkleinert (256 Pixel, ohne Orts- und Kameradaten); der Server nimmt nur PNG, JPEG und WebP und entfernt solche Daten noch einmal. Zu sehen ist es, wo der Server in `GET /api/account` ein `picture` nennt.

![Die Initialen neben dem Namen, ein Bild wählen, das Bild neben dem Namen](../../docs/screenshots/workbench/account-picture.png)

Eine Seite, die in jeder App gleich aussieht, auf den JSON-Routen von `@basis-app/server` (`accountRoutes`, die Routen für API-Schlüssel und Passkeys), in den drei Spalten der Werkbank: links Gruppen, in der Mitte ihre Einträge, rechts der gewählte Eintrag.

- **Konto:** Name, Bild, Sprache, E-Mail-Adresse mit dem jetzigen Passwort, meine Rechte.
- **Sicherheit:** wie ich mich selbst anmelde, also Passwort, Passkeys, zweiter Faktor mit QR-Code und Wiederherstellungscodes, meine angemeldeten Geräte mit „dieses Gerät“ und Abmelden.
- **Schnittstellen,** direkt darunter: was Programme in meinem Namen dürfen, also verbundene Apps und eigene API-Schlüssel mit der Dokumentation der API.
- **Anzeige:** Schriftgröße je Gerät, das Design der App, Tipps, Spalten zurücksetzen.
- Die eigenen Gruppen der App (eine Seite, oder `items` mit einer Mitte) und **Über** (eine Seite).

Unter der Liste von „Sicherheit“ steht „1 aktiver API-Schlüssel und 1 verbundene App dürfen in deinem Namen handeln“ mit einem Link zu den Schnittstellen. Auf dem Handy eine Spalte nach der anderen, mit dem Weg zurück darüber. `hrefOf` macht Gruppen und Einträge zu Links (sie öffnen sich, ohne die Seite neu zu laden), `onSection(group, item)` hält die Wahl in der Adresse, `back` setzt einen Weg zurück über „Mein Konto“, `hide` lässt Einträge weg, die die App nicht anbietet (etwa `["passkeys", "keys"]`). Ein Schritt, der eine frische Anmeldung braucht (`code: "not-fresh"`), wird in einem Fenster über der Seite bestätigt (`ConfirmIdentity`), ohne es unter `/signin/fresh?next=…` und zurück.

Pakete, die jede Person für sich verbindet (`code.instances: "user"`, etwa der eigene Kalender), stehen unter „Schnittstellen“, jedes als ein Eintrag, mit dem Formular des Pakets, „Verbinden“, „Speichern“ und „Trennen“; die Angaben sieht nur diese Person. Die Routen dazu liefert `accountPackagesRoutes` (`hide: ["packages"]` lässt sie weg):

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

![Mein Konto → Schnittstellen: ein eigener Kalender](../../docs/screenshots/workbench/account-packages-de.png)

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

„Über“ gibt es auch als eigenes Fenster, aus dem Menü unter dem Namen (`about` der Kopfleiste): `<AboutDialog texts={texts} app={about} logo={look.brand.logo} onClose={close} />`. Es nimmt dasselbe `about`, mit `text`, `manual`, `releases`, `support` („Projekt unterstützen“) und weiteren `links`, wo die App sie hat.

![Über die App](../../docs/screenshots/workbench/about-de.png)

![Mein Konto: Konto → Name](../../docs/screenshots/workbench/account-de.png)

| Sicherheit                                                              | Schnittstellen                                                                | Handy                                                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Sicherheit](../../docs/screenshots/workbench/account-security-de.png) | ![Schnittstellen](../../docs/screenshots/workbench/account-interfaces-de.png) | ![Mein Konto auf dem Handy](../../docs/screenshots/workbench/account-phone-en.png) |

## Berechtigungen

`RightsPage` ist eine einzige Tabelle, wer was darf ([warum eine Tabelle](../../docs/adr/0006-one-table-of-rights.de.md), `rightsRoutes` aus `@basis-app/server` unter `/api/rights`). Spalten sind die KI-Assistenten, die API-Schlüssel, der Anfang für neue und auf Wunsch die Personen; Zeilen sind die Pakete mit ihren Verbindungen, Gruppen und Werkzeugen, zuerst alle zugeklappt, mit Köpfen, die in beiden Richtungen stehen bleiben. Jede Zelle hat fünf Zeichen: C anlegen, R lesen, U ändern, D löschen, X ausführen.

- `C` ist erlaubt (ein KI-Assistent fragt erst nach, außer beim Lesen), `C!` ohne Rückfrage erlaubt, ein gestricheltes `C 1/2` teilweise, `−C` nicht erlaubt. Eine gepunktete Linie darunter: hier erlaubt, am Ende gilt aber weniger.
- Ein Klick gilt sofort und für alles unter der Zeile. Wegnehmen und Lesen brauchen keine Frage; wer eine Änderung erlaubt, wird einmal gefragt, mit den Namen der Werkzeuge und der Wahl zwischen „fragt vor jedem Aufruf“ und „ohne Rückfrage“. Eine Schaltfläche zum Speichern gibt es nicht.
- Jede Änderung steht unter „Letzte Änderungen“ und lässt sich zurücknehmen.
- Ein Werkzeug, das mehrere Rechte auf einmal braucht (es sagt nicht, welches es benutzt), hat sie gemeinsam. Ein Werkzeug, das sein Paket für KI-Assistenten sperrt, wird nur in seiner eigenen Zeile erlaubt.
- Ändert die neue Version eines Pakets, was ein Werkzeug braucht, zeigt seine Zeile je Aktion Alt und Neu, mit „Übernehmen“.
- Mehr zu erlauben braucht eine frische Anmeldung; ein Fenster über der Tabelle fragt danach, und die Änderung gilt dann.

`RIGHTS_AREA` setzt die Seite unter „settings“, `createDemoRights()` (aus `@basis-app/workbench/demo`) ist ein ausgedachtes Zuhause mit Gedächtnis, und die Stile stehen in `rights.css`. `moveToTable` auf dem Server übernimmt frühere Leseregeln und Stufen in die Tabelle. `BlockCall` ändert dieselbe Tabelle.

```tsx
import { RIGHTS_AREA, RightsPage } from "@basis-app/workbench";
import "@basis-app/workbench/rights.css";

<RightsPage texts={texts} narrow={narrow} help="rights/" />;
```

![Die Tabelle der Berechtigungen](../../docs/screenshots/workbench/rights-de.png)

## Entwicklermodus: Zeitmessung

Ein Schalter für das eigene Konto (Mein Konto → Anzeige) zeigt unten rechts ein Feld: für jede Seite und jede Anfrage, wo die Zeit blieb, vom Warten im Browser über die Leitung und die Abschnitte auf dem Server (Warten, Rechte, Abfragen des Speichers mit ihrer Anzahl, Verarbeitung, JSON) bis zu Übertragung, Einlesen und Zeichnen, je Seite zusammengezählt und zum Kopieren für den Support. Der Server schickt `Server-Timing` nur, wenn der Modus für das fragende Konto an ist; aus kostet er einen gepufferten Blick je Anfrage. Den Speicher misst `timedStore`, bei jeder Art von Speicher.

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

| Computer                                                                    | Handy                                                                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![Feld mit der Zeitmessung](../../docs/screenshots/workbench/timing-de.png) | ![Feld mit der Zeitmessung auf dem Handy](../../docs/screenshots/workbench/timing-phone-en.png) |

## Sicherung

Die Seite „Daten sichern → Sicherung“ auf den Routen der Sicherung in `@basis-app/server` (`backupRoutes`, Vorgabe `/api/backup`): jetzt sichern mit Fortschritt und „Wofür?“, die Liste mit Herunterladen, Prüfen und Löschen (mehrere zugleich mit einer Frage), die Hinweise, die Probe-Wiederherstellung mit ihrer Ampel, Zeitplan und Aufbewahrung (einschalten erst, wenn das Notfallblatt heruntergeladen ist), Speicherplatz und Ort, ein Platz für die Kopie außer Haus und die Wiederherstellung im laufenden System mit Vergleich und Bestätigung.

```ts
import { createBackupServer } from "@basis-app/workbench/server";

const backup = createBackupServer({
  state: async () => ({ status: await backups.status(), storage: await backups.storage() }),
  emergencySheetHref: "/workbench/encryption",
});
// rules: [...backup.rules], overview: [backup.overview]: notices and the test restore card
```

Im Browser `<BackupPage texts={texts} emergencySheetHref="/workbench/encryption" />` mit `@basis-app/workbench/backup.css`; `offsite={…}` füllt den Platz für die Kopie außer Haus. Demo-Antworten: `demoBackupFetcher()` aus `@basis-app/workbench/demo`.

## Demodaten

`@basis-app/workbench/demo` enthält die ausgedachten Antworten des Demo-Hauses, mit denen auch die Tests und Bildschirmfotos der Werkbank arbeiten: `DEMO_AREAS`, `DEMO_LOG`, `DEMO_VERSIONS`, `DEMO_HEALTH`, `DEMO_SERVICES`, `DEMO_ERRORS`, die Rundgänge und Tipps und Funktionen, die die Routen eines Teils beantworten (`demoPackagesFetcher()`, `demoAccountFetcher()`). Für Tests, Bildschirmfotos und Vorschauen einer App; keine echten Daten.

```ts
import { DEMO_HEALTH, demoPackagesFetcher } from "@basis-app/workbench/demo";

<HealthPage texts={texts} fetcher={async () => Response.json(DEMO_HEALTH)} />;
<PackageList view={usePackages({ fetcher: demoPackagesFetcher() })} texts={texts} hrefOf={…} />;
```

Das [Schaufenster](../../examples/showcase/README.de.md) führt die Serverteile im Browser mit diesen Antworten aus, wo sonst eine echte Maschine nötig wäre. Wie du eine App auf der Werkbank baust: [Eine App auf basis-app bauen](../../docs/guides/build-an-app.de.md).
