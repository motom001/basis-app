# @basis-app/packages

[English](README.de.md) · **Deutsch**

Die Paketverwaltung auf dem Server, gemeinsam für alle Apps der Familie.

## Was steckt drin?

- **Die Paketverwaltung:** liest signierte Kataloge, zeigt eine Vorschau, installiert, aktualisiert und entfernt.
- **Der Paket-Läufer:** führt den Code von Paketen als WebAssembly in einem eigenen Prozess aus, mit Grenzen für Speicher und Zeit und nur mit den Berechtigungen, die ein Mensch bestätigt hat.
- **Sammeldateien** für Apps ohne Internet.
- **Werkzeuge für Paketautoren:** Der Befehl `basis-registry` prüft, baut und signiert einen Katalog und macht dessen Webseite; der Baukasten hilft beim Schreiben von Paketcode.
- **Einzelne Prüfungen** zum Mitnehmen: Adressen, Archive, Downloads, Signaturen.

## Wofür ist es?

Mit Paketen lernt eine App etwas Neues, ohne dass sie selbst eine neue Version braucht, etwa mit einem weiteren Gerät zu sprechen. Schreiben können sie auch andere. Darum prüft die Verwaltung, woher ein Paket kommt, sagt, was es darf, und hält seinen Code von der App getrennt.

Ein Paket ist hier etwas, das ein Mensch **in der laufenden App** installiert. Die npm-Pakete `@basis-app/*`, um die es auf diesen Seiten geht, sind etwas anderes: Die baut ein Entwickler ein.

## Wann brauchst du es?

- **Wenn Leute deine App selbst erweitern sollen** oder du Zusätze unabhängig von der App veröffentlichen willst.
- **Wenn du einen Katalog betreibst:** Dann brauchst du die Werkzeuge für Registries.
- **Nicht,** wenn deine App alles mitbringt, was sie kann. Die Werkbank installiert dieses Paket mit, weil sie seine Prüfungen für Rundgänge und Tipps nutzt; dafür musst du nichts tun.

Die Seiten dazu, mit Katalog, Vorschau und Einstellungen, stecken in [`@basis-app/workbench`](../workbench/README.de.md#pakete).

## Den Katalog abrufen

```ts
import { Catalogues, packageTexts } from "@basis-app/packages";

const catalogues = new Catalogues({
  store, // Store port: get/set of JSON values
  logger, // Logger port
  texts: packageTexts("de"),
  app: {
    name: "CustosHome",
    version: "0.3.0",
    catalogueUrl: "https://catalogue.example.org/catalogue.json",
    catalogueKeys: [{ role: "signing", pem: "-----BEGIN PUBLIC KEY-----…" }],
    publisher: "org.example",
  },
});

// Only on a button press ("Fetch catalogue"); nothing is fetched in the background.
const { catalogue, check } = await catalogues.fetchCatalogue();
```

## Kataloge und Signaturen

- `catalogue.json` (Schema in `schema/catalogue.schema.json`) listet jedes Paket mit allen Versionen, der nötigen App-Version, den Abhängigkeiten, einer Übersicht der Inhalte je Art, ob es Code mitbringt, dem Archiv mit SHA-256 und Größe und den Links. Auch Ablagos deutsche `katalog.json` wird gelesen.
- Ein Katalog kann außerdem sagen, für welche Länder ein Paket gemacht ist (`countries`), seine `badges` (Pflege, passt zur neuesten App-Version, Tests) und je Version seinen `access` (Hosts, einzutragende Adressen, eingebaute Helfer), wobei es helfen kann (`help`) und mit welchem Dienst es spricht (`service`), mit Anbieter, Kosten und Datenschutzerklärung. Alles davon ist freiwillig; was nicht gültig ist, gilt als nicht vorhanden.
- `catalogue.sig` enthält eine Ed25519-Signatur über genau die Bytes des Katalogs. Geprüft wird sie allein mit `node:crypto`.
- Der offizielle Katalog gilt nur dann als offiziell, wenn ihn einer der Projektschlüssel der App signiert hat (`AppInfo.catalogueKeys`, fest in der App, nie aus den Einstellungen). Ist er unsigniert, ungültig oder nicht abrufbar, muss die Herkunft bestätigt werden.
- Weitere Kataloge kommen über ihre Adresse dazu. Veröffentlicht einer `catalogue.key`, bestätigt der Admin zuerst den Fingerabdruck. Ein neuer Schlüssel zählt nur, wenn `catalogue.key.sig` ihn mit dem vorigen Schlüssel signiert; sonst ist der Katalog gesperrt, bis ein Admin den neuen Schlüssel bestätigt.
- Ein signierter Katalog, der älter ist als der neueste von derselben Adresse, wird abgelehnt.

## Pakete, die passen könnten

Ein Paket nennt in seinem Manifest die Pakete, zu denen es gut passt (`goes_with: [weather, heating]`, höchstens zehn Kennungen, nicht die eigene); im Katalog stehen sie als `goesWith`. `suggestPackages(catalogue, { installed, hints, dismissed })` wählt aus einem Katalog die noch nicht installierten Pakete, die passen könnten, mit dem stärksten Grund zuerst: ein Hinweis der App (etwa ein gefundenes System), eine Beziehung zu einem installierten Paket (in beide Richtungen gelesen), die Pakete „für den Start“, solange wenig installiert ist. Zusatzpakete ohne ihr Hauptpaket und Sprachpakete bleiben draußen; abgerufen wird nichts. `catalogues.suggest(options)` macht dasselbe mit dem zuletzt abgerufenen offiziellen Katalog und liefert vor dem ersten Abruf nichts. Die Werkbank zeigt die Vorschläge auf der Übersicht (`createPackagesServer(…).overview`).

## Adressprüfung für eigene Aufrufe der App

Die Adressprüfung des Paket-Läufers gibt es auch für eigene Aufrufe der App (ein Webhook, ein Bild von einer eingetippten Adresse), ohne die Paketverwaltung zu laden:

```ts
import { AddressBlocked, checkingLookup } from "@basis-app/packages/addresses";
import { registrableDomain } from "@basis-app/packages/public-suffix";

// `false`: public addresses only. Checked on connect, so DNS rebinding does not work.
https.request(url, { agent: false, lookup: checkingLookup(false) });
```

- `lookup` läuft nur für Hostnamen. Steht in der Adresse schon eine IP, frag zuerst `addressAllowed(ip, home)`.
- `AddressBlocked` nennt den `host`, damit die App ihre Meldung selbst formuliert. Versuch es dann nicht noch einmal.
- `registrableDomain("p42-caldav.icloud.com")` ist `icloud.com`, nach der eingebauten Public Suffix List (`scripts/public-suffix.mjs` erneuert sie).

## Archiv, Download und Signatur einzeln

Eine App mit eigener Paketverwaltung (Ablago) nutzt dieselben Prüfungen, ohne diese hier zu laden:

```ts
import { PACKAGE_ZIP_LIMITS, readZip, ZipError } from "@basis-app/packages/archive";
import { fetchBytes, FetchError } from "@basis-app/packages/download";
import { readPublicKey, verifySignature } from "@basis-app/packages/signature";

const data = await fetchBytes(url, { max, userAgent: "garden (https://example.org)" });
const files = readZip(data); // at most 500 files, 20 MB, and 128 MB under code/
```

- Mit `limits.parts` zählen Dateien gegen eine eigene Grenze: `{ path: /^samples\//, max, key }`. Ohne `parts` zählt jede Datei zu `unpacked`. Deine Teile ersetzen die Vorgaben; nenne `code/` also noch einmal, wenn es seine eigene Grenze behalten soll.
- Fehler tragen einen `key` und `values`; die App formuliert ihre Meldung selbst oder nimmt `packageTexts(language)` aus `@basis-app/packages/texts`.

## Modulprüfung und Worker einzeln

Eine App, die Paketcode in einem eigenen Prozess ausführt (Ablago), nutzt dort dieselbe Prüfung und denselben Worker:

```ts
import { CallStopped, runInWorker } from "@basis-app/packages/call";
import { loadModule } from "@basis-app/packages/module";

const { module, check } = loadModule(bytes, { abi: "dms" }); // throws a ModuleError with key and values
const r = await runInWorker({
  module,
  check,
  input: { kind: "event", json },
  limits: { memoryMB: 256, seconds: 120, stackMB: 32 },
  host: async (request) => answer(request), // decides everything the package may do
});
if (!r.ok) show(r.reason ? texts(r.reason.key, r.reason.values) : r.error);
```

- Ein Modul bringt keinen eigenen Speicher mit, und seine Tabellen haben eine Obergrenze (zusammen 100.000 Einträge).
- Lass `execArgv` weg, außer der Worker braucht andere Node-Optionen als der Prozess.
- Der Worker erlaubt nichts. Jeder Wunsch des Moduls kommt bei `host` an; ein dort geworfenes `CallStopped` beendet den Aufruf.
- Eine App, die ihren Server bündelt, baut eine zweite Datei, deren Einstieg `import "@basis-app/packages/worker"` ist, und übergibt deren Adresse als `workerUrl`.

## Der Prozess der Pakete

`PackageRunner` führt den Code der Pakete in einem eigenen Prozess aus (`ProcessEngine`). Mit dem Berechtigungsmodell von Node liest dieser nur seine eigenen Dateien und darf Worker-Threads starten: kein Schreiben, keine weiteren Prozesse, keine Schlüssel und Daten der App und seit Node 25 auch kein Netz. Er entscheidet nichts: Jede Anfrage eines Moduls (API, Netz, Speicher, Dateien) kommt bei der App an, die sie wie bisher beantwortet. Bei einem Absturz schlagen nur die gerade laufenden Aufrufe fehl; der Prozess startet mit denselben Paketen neu, mit wachsenden Pausen von 1 bis 60 Sekunden. Ein Prozess, der hängt, wird 10 Sekunden nach dem Zeitlimit des Aufrufs ersetzt.

Eine App, die das installierte Paket startet, muss nichts weiter tun. Eine App, die ihren Server **bündelt**, baut zwei weitere Dateien in einen Ordner und nennt die erste:

```ts
// package-process.ts → dist/packages/process.mjs
import "@basis-app/packages/process";
// package-worker.ts → dist/packages/worker.mjs
import "@basis-app/packages/worker";
```

```ts
import { PackageRunner, ProcessEngine } from "@basis-app/packages";

const engine = new ProcessEngine({
  file: new URL("./packages/process.mjs", import.meta.url), // the process may read only this folder
  logger,
  started: (pid) => os.setPriority(pid, 10), // optional
});
const runner = new PackageRunner({ ...options, engine });
```

Ohne diese Dateien startet die App, aber der Code der Pakete läuft nicht, und im Protokoll steht ein Fehler. `LocalEngine` führt den Code stattdessen in Worker-Threads der App aus, für Tests aus dem Quellcode. Ruf `runner.stop()` auf, wenn die App endet.

`IsolatedProcess` (`@basis-app/packages/isolated`) ist der Teil, der so einen Prozess startet, einschränkt, neu startet und beendet, für eine App mit einer eigenen Datei.

## Herausgeber

- Ein installiertes Paket wird nie durch eines mit derselben Kennung von einem anderen Herausgeber ersetzt.
- Die Herausgeber-Kennung der App selbst zählt nur aus dem signierten offiziellen Katalog; bei anderen steht „Herausgeber laut Paket, nicht geprüft“.
- Ein Zusatzpaket mit Punkt in der Kennung (`garden.herbs`) muss denselben Herausgeber haben wie sein Hauptpaket.

## Ports

| Port       | Wofür                                                                             |
| ---------- | --------------------------------------------------------------------------------- |
| `Store`    | Quellen der Kataloge und der Zeitpunkt des neuesten gesehenen Katalogs            |
| `Logger`   | wer eine Quelle hinzugefügt, geschaltet oder entfernt hat; Wechsel von Schlüsseln |
| `Texts`    | Meldungen; `packageTexts("de")` bringt Deutsch und Englisch                       |
| `AppInfo`  | offizieller Katalog, Projektschlüssel, eigene Herausgeber-Kennung                 |
| `Rights`   | danach fragen die Routen in `@basis-app/workbench`                                |
| `Contents` | die eigenen Inhaltsarten der App                                                  |

`memoryStore()` und `memoryLogger()` sind für Tests.

## Installieren, aktualisieren, entfernen

Erst planen, dann ausführen. Ein Plan ist eine Vorschau mit allem, was bestätigt werden muss; `run` nimmt genau die Archive, die der Plan geholt und geprüft hat.

```ts
import { PackageManager, memoryBlobs } from "@basis-app/packages";

const manager = new PackageManager({
  store,
  blobs,
  logger,
  app,
  catalogues,
  contents,
  runnerApp,
  runner,
});

const plan = await manager.planInstall([{ id: "garden" }], actor); // or planUpload(file, actor), planRemove(ids, actor)
// plan.items: per package what comes, changes and goes per content kind, rights of its code, dependencies, size.
// plan.confirm: ids whose origin, code rights or first publisher the person must confirm.
const result = await manager.run(plan.id, { origin: true, rights: true }, actor);
```

- Mehrere Pakete in einem Schritt; Abhängigkeiten kommen mit, außer eine passende Version ist schon da. Reihenfolge: Abhängigkeiten zuerst.
- Prüfungen des Archivs: Größe und Grenzen der ZIP-Datei, Pfade, SHA-256 und Größe laut Katalog, Manifest, nötige App-Version, jede Inhaltsdatei gelesen und nach ihrer Art geprüft, dazu der Code-Abschnitt mit seinem Modul.
- Hochladen: ein einzelnes Paket oder eine Sammeldatei. Steht die Prüfsumme einer Datei nicht im offiziellen Katalog (oder im signierten Katalog der Sammeldatei), muss ihre Herkunft bestätigt werden; ein hochgeladenes Paket bekommt nie den Herausgeber der App selbst.
- Jedes Paket kommt ganz oder gar nicht an (in der `transaction` der App, wenn sie eine übergibt, sonst durch erneutes Anwenden der früheren Inhalte). Schlägt eines fehl, laufen die anderen weiter; übersprungen werden nur die, die davon abhängen.
- Entfernen: Vorschau, was geht und was bleibt; mit einem Paket erzeugte Daten bleiben, außer die Person entscheidet anders (`keepData: false`). Ein Paket, das andere brauchen, lässt sich nicht allein entfernen.
- Verlauf je Paket (installiert, aktualisiert, entfernt, von wem) im Speicher und im Protokoll.
- Erweitern lässt sich das über die Inhaltsarten: Der Port `Contents` der App nennt ihre Arten mit `check`, `preview`, `apply` und `kept`. Eingebaute Arten (Rundgänge, Tipps, Sprache, Region) werden hier geprüft und im Speicher gehalten, wo die App sie liest (`manager.contents(id)`).

## Neue Versionen

```ts
import { PackageUpdates } from "@basis-app/packages";

const updates = new PackageUpdates({ manager, catalogues, store, logger, app });
const { updates: found } = await updates.search(); // "Search for new versions": every enabled catalogue
const plan = await updates.planAll(actor); // "Update all (3)": one shared preview, then manager.run(plan.id, …)
updates.startDaily(); // the daily check does nothing until an admin switches it on
```

- Ein installiertes Paket wird markiert, wenn der Katalog, aus dem es kam, eine neuere Version hat, die zur App passt. In `no_update` festgehaltene Versionen werden nie angeboten, und auch ein Paket, das eine neue Kennung bekommen hat (`replaces`), zählt.
- „Alle aktualisieren“ plant jedes markierte Paket in einer gemeinsamen Vorschau; sie bleibt gesperrt (`plan.confirm`), bis neue Berechtigungen, eine neue Herkunft oder ein erstmals genannter Herausgeber bestätigt sind. Ein fehlgeschlagenes Paket hält die anderen nicht auf; übersprungen werden nur Pakete, die davon abhängen, und das Ergebnis nennt jedes.
- Die tägliche Suche ist zunächst aus (`setDaily(true, actor)` schaltet sie ein). Sie ruft nur Kataloge ab und hinterlässt einen Hinweis für die Übersicht (`notice()`); aktualisiert wird weiterhin mit einem Klick.

## Sammeldatei

Eine App ohne Internet bekommt ihre Pakete aus einer einzigen Datei, die man auf der Webseite des Katalogs zusammenstellt: `bundle.json` (Schema in `schema/bundle.schema.json`, dasselbe wie bei den Werkzeugen für Registries), die unveränderten Archive unter `packages/` und die signierte `catalogue.json` mit `catalogue.sig`.

```ts
import { isBundle, readBundle } from "@basis-app/packages";

if (isBundle(upload)) {
  const bundle = readBundle(upload, {
    keys: app.catalogueKeys,
    official: catalogues.officialCatalogue(),
  });
  // bundle.packages: checked archives in install order; bundle.check.confirm is false with a valid signature.
}
```

Ganz oder gar nicht: Fremde Dateien werden abgelehnt; jedes Archiv wird mit Größe und SHA-256 gegen das Verzeichnis geprüft, gegen den signierten Katalog darin und gegen den offiziellen Katalog, wenn er abgerufen wurde. Installiert wird hier nichts; das Installieren nimmt jedes Paket mit denselben Prüfungen wie beim einzelnen Hochladen. Auch Ablagos `sammeldatei.json` wird gelesen.

## Eine Verbindung eine Weile abschalten

`manager.enableInstance(id, instance, false, actor)` schaltet eine Verbindung ab, `true` schaltet sie wieder ein; bei einem Paket mit nur einer Verbindung heißt sie `default`. Einstellungen, versiegelte Geheimnisse und Name bleiben, `instances(id)` kennzeichnet sie mit `disabled: { at, by }`. Der Paket-Läufer bietet ihre Werkzeuge nicht an und ruft nichts auf. Eine App, die sich mit den Einstellungen eines Pakets ohne Code selbst verbindet (`onSettings`), liest `disabled` und schließt ihre eigene Verbindung.

## Verbindungen einzelner Benutzer

Ein Paket mit `code.instances: "user"` hat je Person, die es verbunden hat, eine eigene Verbindung, etwa zum eigenen Kalender. Seine Einstellungen mit `scope: "public"` (nur Adressen) nehmen öffentliche https-Adressen; eine im Heimnetz nur, wenn der Admin ihren Host erlaubt (`setHomeHosts`). Jede Person liest und speichert nur ihre eigenen (`userSettings`, `saveUserSettings`, `disconnectUser`); der Admin sieht, wer verbunden ist (`connectedUsers`), aber nie die Angaben. Der Paket-Läufer schickt Ereignisse an die Verbindung jeder Person und bündelt Aufrufe: `runner.request(id, instance, event, reason)` ruft frühestens 2 Minuten nach der letzten Anfrage auf, höchstens alle 10 Minuten. Werkzeuge solcher Pakete werden KI-Assistenten nicht angeboten.

## MCP-Werkzeuge von Paketen

Ein Paket kann Werkzeuge für KI-Assistenten mitbringen (`code.tools`, siehe [ABI.md](ABI.md#mcp-tools)). Der Paket-Läufer bietet die Werkzeuge aller geladenen Pakete als `runner.tools()` an, jedes in der Form, die `McpTools.add` aus `@basis-app/server` erwartet, mit dem vollen Namen `<package>.<tool>`, `run` und bei ändernden Werkzeugen `preview` auf einem Host, der nur liest. Nach jedem Laden und Entladen übergibt `onTools` die ganze Liste; `toolSync` hält damit ein `McpTools` aktuell und entfernt nie die eigenen Werkzeuge der App:

```ts
import { toolSync } from "@basis-app/packages";

runner.onTools(toolSync(mcpTools)); // mcpTools = new McpTools(rights) of @basis-app/server
```

Berechtigungen, Bestätigung und Protokoll gelten dann für Werkzeuge von Paketen genauso wie für die der App. Die Vorschau beim Installieren nennt jedes Werkzeug und ob es liest oder etwas ändert.

## Baukasten für Code

`kit/` enthält C-Quellen, die ein Paket in sein eigenes Modul übersetzt: JSON, Text mit Grenze, Protokoll, Ergebnis und Antwort, für ABI 1 und mit `-DKIT_DMS` für Ablagos Namen. `basis-registry build` übergibt den Ordner als `BASIS_KIT`; andere Bauwerkzeuge bekommen ihn mit `codeKit()` aus `@basis-app/packages/registry`. Anleitung: [Pakete mit Code](../../docs/guides/code-kit.de.md); fang mit `kit/example/` an.

## Werkzeuge für Registries

Eine Registry (ein Repository mit einem Ordner je Paket) nutzt denselben Code wie die App, über `@basis-app/packages/registry` und den Befehl `basis-registry`:

```sh
basis-registry check                     # every folder under packages/
basis-registry build --out built --unpublished   # package code from source (WASI SDK), checked against the ABI
basis-registry catalogue --out site --built built  # catalogue.json and deterministic archives
basis-registry website --out site        # catalogue website in German and English
BASIS_REGISTRY_KEY="$(cat key.pem)" basis-registry sign site/catalogue.json
basis-registry bundle --site site --out garden.zip garden   # offline bundle with dependencies
```

- Geprüft werden die nötigen Dateien (`manifest.yaml`, `README.md`, `LICENSE`, `CHANGELOG.md`, `tests/`), dass keine fertigen Programmdateien dabei sind, Größen, das Manifest (Schema in `schema/manifest.schema.json`, Name und Beschreibung auf Deutsch, Kennung = Ordner; `README.de.md` und `CHANGELOG.de.md` kommen als `de` in den Katalog), der Lizenztext, der Code-Abschnitt und dass in Inhalten und Beispielen nur ausgedachte Adressen stehen. Apps ergänzen Prüfungen für ihre Inhaltsarten (`kindChecks`).
- Eingebaute Inhaltsarten haben Schemas in `schema/contents/` (Rundgänge, Tipps, Sprache, Region) und Prüfungen in `kinds.ts`. Rundgänge und Tipps zeigen nur auf Ankerpunkte, die die App veröffentlicht (`anchors` in `registry.yaml`, am Element das Attribut `data-anchor`): eine Datei oder mehrere, die sich ergänzen; ein Name mit `@` am Anfang ist eine Datei eines installierten npm-Pakets. `@basis-app/ui` und `@basis-app/workbench` veröffentlichen die Anker ihrer Teile als `anchors.yaml` (ein Test hält jede Liste passend zum Code); Muster wie `settings.section:<key>` sind erlaubt. Kategorien kommen aus einer festen Liste in `registry.yaml`.
- Paketcode wird mit `code/build.sh` aus dem Quellcode gebaut (Umgebung: `WASI_SDK`, `BUILD`, `BASIS_KIT`). Modul und `code/data/` landen im Ausgabeordner, nicht im Ordner des Pakets, und das Modul wird gegen die ABI geprüft. `scripts/wasi-sdk.sh` holt das WASI SDK in fester Version mit geprüfter Prüfsumme.
- Eine veröffentlichte Version ändert sich nie: Ein neuer Bau mit anderem Inhalt unter derselben Version schlägt fehl. Bei Paketen mit Code werden die Quellen mit dem veröffentlichten Archiv verglichen, weil ein Modul beim zweiten Bauen nicht dieselben Bytes ergeben muss.
- Die Webseite des Katalogs (`website.ts`, Browserdateien in `site/`) hat eine Übersicht mit „für den Start“, Filter nach Kategorien und Suche, eine Seite je Paket mit „in meiner App installieren“ und eine Seite, die eine Sammeldatei im Browser zusammenstellt. Jede Seite gibt es auf Deutsch und Englisch, und sie ist ohne JavaScript lesbar. Die Seite eines Pakets nennt die Inhalte jeder Art mit Namen, auf Deutsch, wo der Eintrag einen deutschen hat (`de: { name }` oder `title.de`), und gleiche Namen einmal mit ihrer Anzahl („AVM-Netzwerkkarte (39-mal)“). Die App-Version steht nur im Fragment der Adresse (`#app=X.Y.Z`); die Adresse der App bleibt im Browser.
- Eine App mit eigener Webseite kann dem Katalog denselben Kopf und Fuß geben: `website.frame` in `registry.yaml` nennt einen Ordner mit `header.de.html`, `header.en.html`, `footer.de.html` und `footer.en.html` und daneben den Stilen und Bildern, die sie benutzen. Diese Dateien werden in `frame/` veröffentlicht, und jede `.css` wird auf allen Seiten eingebunden, in der Reihenfolge ihrer Namen. Im HTML wird `{{ROOT}}` zum Weg an den Anfang des Katalogs (`{{ROOT}}frame/logo.svg`), `{{DE}}` und `{{EN}}` zur selben Seite in der anderen Sprache und `{{EXTRA}}` (für den Fuß) zu den Links auf die Regeln, `catalogue.json` und die Lizenz der Symbole. Die eigenen Links des Katalogs (Sammeldatei, Registry, Adresse der App) stehen dann in einer Zeile über dem Fuß, `.site-links`, die die App gestaltet; `home` und `manual` erscheinen nicht, die verlinkt der Kopf der App. Ohne `frame` behält der Katalog seinen eingebauten Kopf und Fuß.
- Der private Schlüssel kommt nur aus der Umgebungsvariable `BASIS_REGISTRY_KEY`, nie aus einem Argument oder einer Datei in der Registry.
- Der gemeinsame Workflow `.github/workflows/registry.yml` prüft Pull Requests und baut, signiert und veröffentlicht auf dem Hauptzweig nach GitHub Pages. Eine Vorlage für eine neue Registry mit ihren Regeln liegt in `registry/` dieses Repositorys.
