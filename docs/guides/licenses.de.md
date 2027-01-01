# Lizenzen, SBOM und Lizenzübersicht

[English](licenses.md) · **Deutsch**

Alle Repositories der Familie stehen unter Apache-2.0. Was wir von anderen übernehmen, muss dazu passen, und
wer unseren Code nutzt, soll sehen können, was darin steckt. Dafür sorgen:

| Was                        | Wann                                         | Wo                                                                              |
| -------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| Lizenzprüfung              | bei jedem Push und Pull Request mit Code     | `node-ci.yml`, Job „Licenses“, Teil von `CI / Gate`                             |
| Lizenzübersicht            | im selben Lauf; mit jedem Release            | Zusammenfassung des Jobs „Licenses“; `<paket>.licenses.md` am GitHub-Release    |
| Software-Stückliste (SBOM) | mit jedem Release; bei jedem gepushten Image | `<paket>.sbom.cdx.json` und `.sbom.spdx.json` am Release; Attestierung am Image |

## Die Regel

Entscheidend ist, wo eine Lizenz steht: in unserem eigenen Code oder als eigenes Programm daneben. Das ergibt sich aus
ihrer Art:

| Art                        | Lizenzen                                                                                                   | Was sie verlangt                                                                               | Bei uns                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Permissiv**              | Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause, ISC, Zlib, CC0-1.0, CC-BY, OFL-1.1 für Schriften und ähnliche | Die Hinweise behalten                                                                          | **Erlaubt,** überall, auch in unserem eigenen Code; die Hinweise gehen mit                       |
| **Sanftes Copyleft**       | LGPL, MPL-2.0, EPL, CDDL                                                                                   | Wer den Teil ändert, gibt dessen Quellcode unter derselben Lizenz weiter                       | **Nur daneben:** als eigenes Programm oder Bibliothek des Systems in einem Image, mit Begründung |
| **Hartes Copyleft**        | GPL                                                                                                        | Was daraus gebaut ist, fällt als Ganzes unter die GPL; der Quellcode geht mit                  | **Nur daneben,** genauso                                                                         |
| **Nie**                    | AGPL, SSPL, BUSL, Elastic, Commons Clause, CC-Lizenzen mit NC oder ND                                      | Quellcode sogar bei Nutzung über das Netz, oder keine freie Nutzung, etwa nicht in einer Firma | Gar nicht in dem, was wir weitergeben                                                            |
| **Keine Lizenz angegeben** |                                                                                                            | Niemand darf es einfach weitergeben                                                            | Muss sich erst jemand ansehen                                                                    |

Ein unverändertes npm-Paket unter MPL-2.0 darf auch in einer App stecken, denn diese Lizenz wirkt Datei für Datei.
Auch eine Lizenz, die die Regel nicht kennt, muss sich erst jemand ansehen.

BSD-4-Clause und BSD-3-Clause-Attribution sind permissiv, verlangen aber, die Urheber auch in Werbung oder neben dem
Hinweis zu nennen. Darum kommen sie nicht in unseren eigenen Code und stehen nur daneben.

### Warum wir so entschieden haben

- **Wer unsere Apps nutzt, geht kein Risiko ein,** zu Hause wie in einer Firma. Darum bleibt unser eigener Code unter
  Apache-2.0, und hinein kommen nur permissive Lizenzen.
- **GPL kommt nicht in unseren Code.** Die Free Software Foundation hält GPL-2.0 und Apache-2.0 für
  [nicht vereinbar](https://apache.org/licenses/GPL-compatibility).
- **Daneben ist GPL in Ordnung.** BusyBox oder die Paketverwaltung von Alpine laufen als eigene Programme und ändern die
  Lizenz der App nicht. Wer das Image weitergibt, gibt auch diese Teile weiter, mit ihren Lizenzen.
- **Wir nehmen sie bewusst an, statt sie zu vermeiden.** Images ohne Alpine haben wir probiert, und auch sie enthalten
  Teile unter GPL oder LGPL. Die Pflichten beginnen mit dem ersten Teil, darum machen drei oder zwölf keinen
  grundsätzlichen Unterschied. Dafür halten wir Lizenztexte und Quellcode für alle Apps an einer Stelle bereit.
- **Jede Ausnahme hat eine Begründung,** damit keine unbemerkt hineinkommt. Warum die gemeinsame Grundlage ihre Teile
  enthält, steht einmal für alle Apps in `packages/licenses/src/base.ts`.

Was in jeder App steckt, unter welcher Lizenz und warum, zeigt [licenses.basis-app.de](https://licenses.basis-app.de/),
mit der Stückliste zum Herunterladen. Eine neue App kommt mit einer Zeile in `site/apps.mjs` von
[basis-app-licenses](https://github.com/motom001/basis-app-licenses) dazu.

Das ist eine Festlegung des Projekts, keine Rechtsberatung. Regel, Begründungen und Werkzeuge sind das Paket
[`@basis-app/licenses`](../../packages/licenses/README.de.md).

## Lizenzprüfung

`scripts/licenses.mjs` liest `package-lock.json` (es muss nichts installiert sein) und prüft **jedes** Paket
darin, für die Laufzeit wie für den Build, gegen die Lizenzen, die zu Apache-2.0 passen. Ein SPDX-Ausdruck
besteht, wenn die Liste ihn erfüllt: `MIT OR GPL-3.0-only` besteht, `MIT AND GPL-3.0-only` nicht. Ein Paket
ohne angegebene Lizenz fällt durch.

| Lizenz                                                                 | Warum sie passt                                                                                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Apache-2.0                                                             | Unsere eigene Lizenz                                                                                                                         |
| MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, Zlib | Freizügig; Copyright-Hinweis behalten                                                                                                        |
| CC0-1.0, Unlicense                                                     | Gemeinfrei                                                                                                                                   |
| Python-2.0, PSF-2.0                                                    | Freizügig (einige JavaScript-Portierungen von Python-Code, etwa `argparse`)                                                                  |
| CC-BY-3.0, CC-BY-4.0                                                   | Nur Daten (etwa Browser-Tabellen); Namensnennung                                                                                             |
| MPL-2.0                                                                | Sanftes Copyleft je Datei: als unveränderte Abhängigkeit in Ordnung. Änderungen an ihren Dateien müssten unter MPL-2.0 veröffentlicht werden |

Die Liste ist dieselbe wie bei DomusVox. Alles andere (GPL, LGPL, AGPL, SSPL, „SEE LICENSE IN …“, keine)
lässt das Gate fehlschlagen, bis jemand draufgeschaut hat. Ist ein Paket wirklich in Ordnung, kommt es in
`.github/license-exceptions.json`, mit der Lizenz, die es angibt, und einer Begründung:

```json
[
  {
    "package": "some-package@1.2.3",
    "license": "LicenseRef-Custom",
    "reason": "Nur vom Testrunner genutzt, nie ausgeliefert; Lizenztext am 2026-12-13 gelesen"
  }
]
```

`package` ist ein Name oder `name@version`. Ändert sich die angegebene Lizenz, passt die Ausnahme nicht mehr und
die Prüfung schlägt wieder fehl; eine Ausnahme, die nicht mehr gebraucht wird, wird gemeldet, damit sie
entfernt werden kann.

Eine App braucht dafür nichts: `node-ci.yml` führt die Prüfung aus. Eingaben: `license-check` (Standard
`true`), `license-allow` (SPDX-Kennungen mit Komma getrennt, Standard die Liste oben) und `license-exceptions`
(Standard `.github/license-exceptions.json`). Die Prüfung kommt aus dem Commit der basis-app, auf den die App festgelegt ist.

Lokal: `node scripts/licenses.mjs` (in einer App: `node ../basis-app/scripts/licenses.mjs`).

## Gebündelter Code

Manche Pakete kopieren beim Bauen andere Pakete in ihre eigenen Dateien. Die Lockfile zeigt diese nicht, also
sähen weder die Lizenzprüfung noch `npm audit` sie. Sie stehen in `.github/license-bundled.json`, jeweils mit
dem tragenden Paket und seiner Version (`in`) und dem gebündelten Paket, seiner Version und Lizenz:

```json
[
  {
    "in": "@modelcontextprotocol/server@2.5.0",
    "package": "ajv",
    "version": "8.18.0",
    "license": "MIT"
  }
]
```

Die Prüfung behandelt sie wie jedes andere Paket, und die Übersicht führt sie mit „(bundled)“ für die Module,
die ihren Träger mitbringen. Wechselt der Träger die Version, schlägt die Prüfung fehl, bis jemand nachgesehen
hat, was die neue Version bündelt, und die Liste angepasst hat. Was ein Paket bündelt, zeigen Quellpfade wie
`node_modules/.pnpm/<name>@<version>` in seinen `dist`-Dateien und Source Maps.

## Lizenztexte in den Paketen

Jedes Paket auf npm enthält `LICENSE`, eine Kopie der Datei im Hauptordner des Repositorys, denn die Lizenz
verlangt, dass ihr Text mitgeht. Ein Paket mit Werken anderer enthält außerdem `THIRD-PARTY-NOTICES.txt` mit
Name, Lizenz, Copyright und Quelle:

| Paket                 | Enthält                                                                    |
| --------------------- | -------------------------------------------------------------------------- |
| `@basis-app/ui`       | Formen der Lucide-Symbole (ISC, Teile MIT)                                 |
| `@basis-app/packages` | Public Suffix List (MPL-2.0), Lucide-Symbole für die Webseite des Katalogs |

Wer Code, Symbole, Schriften oder Daten übernimmt, trägt sie im selben Pull Request dort ein. Ein Test
(`scripts/licence-texts.test.mjs`) prüft, dass die Texte da sind und mitgepackt werden.

## Lizenzen in einem Image

`image.yml` sieht in das fertige Image, für amd64: Jedes Paket von Alpine und jedes npm-Paket wird gegen die Regel
gehalten. Was nicht passt oder ohne Begründung dasteht, steht in der Zusammenfassung des Jobs und als Warnung. Es ist
ein Hinweis und lässt den Lauf nie scheitern; `licence-check: false` schaltet ihn ab.

Für das, was eine App selbst hinzufügt, gibt sie die Begründung in `.github/image-licenses.json`, in der Form von
`license-exceptions.json`:

```json
[
  {
    "package": "poppler-utils",
    "license": "GPL-2.0-or-later",
    "reason": "Macht Bilder aus PDF-Seiten; läuft als eigenes Programm"
  }
]
```

Nennt das Paket eine andere Lizenz, zählt die Begründung nicht mehr. AGPL und die anderen der letzten Gruppe lassen
sich nicht begründen.

## Das freigegebene Image

Die Basis-App baut und prüft die Grundlage aller Apps einmal: `ghcr.io/motom001/basis-app-node`, Node.js 26 auf Alpine
(`images/node`). Es ist aktualisiert, enthält keine Paketverwaltung für Node.js und liegt in einer Schicht, damit keine
ersetzte Version mitgeht. Die Lizenztexte und eine Liste seiner Pakete liegen in `/usr/share/licenses`, die Quellen in
[basis-app-licenses](https://github.com/motom001/basis-app-licenses/releases).

Einmal am Tag sieht `node-image.yml` nach, ob es bei Alpine oder Node.js etwas Neues gibt, und veröffentlicht nur dann
ein neues Image, nachdem Start, bekannte Lücken und Lizenzen geprüft sind. Der Tag `26` wandert mit, einer wie
`26-202701010341` bleibt.

Eine App nimmt es für die letzte Stufe ihres Dockerfiles und lässt ihr eigenes `apk upgrade` und das Entfernen von npm
weg. Die Build-Stufe bleibt bei `node:26-alpine`, denn sie braucht npm:

```dockerfile
FROM ghcr.io/motom001/basis-app-node:26@sha256:…
```

Mit dem Prüfwert bringt Dependabot (`docker`) jedes neue Image als Pull Request.

## Hinweise einer App

Ein Build für den Browser wirft die Kommentare mit den Lizenzen weg. Das Plugin `licenceNotices` aus
`@basis-app/licenses` schreibt sie in `third-party-notices.txt` neben die Seite: Name, Version, Lizenz, Quelle und
Lizenztext von allem, was darin steckt. `basis-notices` schreibt dasselbe für die npm-Pakete, die auf dem Server
installiert sind.

Die Vorlage für neue Apps hat das Plugin eingebaut, und `notices` von `AboutDialog` führt zu der Datei.

## Lizenzübersicht

`node scripts/licenses.mjs --overview LICENSES.md` schreibt die Übersicht als Markdown:

- **Lizenzen:** wie viele Pakete welche Lizenz tragen, zur Laufzeit und nur für den Build, und warum sie passt.
- **Module:** für jeden Workspace (jedes Paket, jede App), wie viele Pakete er zur Laufzeit mitbringt und unter
  welchen Lizenzen.
- **Pakete je Lizenz:** jedes Paket mit Version, Laufzeit oder Build, welches Paket es verlangt und welches
  Modul es über welche seiner direkten Abhängigkeiten braucht.

`--module <name>` beschränkt sie auf das, was ein Modul zur Laufzeit mitbringt; diese Fassung hängt an jedem
Release.

## Software-Stückliste (SBOM)

- **npm-Pakete der basis-app:** Jedes GitHub-Release bekommt `<paket>.sbom.cdx.json` (CycloneDX) und
  `<paket>.sbom.spdx.json` (SPDX), erzeugt mit `npm sbom` aus der Lockfile, nur Laufzeit-Abhängigkeiten
  (`release.yml`).
- **Container-Images** (`image.yml`, etwa CustosHome): Jedes gepushte Image trägt eine SPDX-SBOM aller npm-
  und Betriebssystem-Pakete darin und seinen Herkunftsnachweis als Attestierung:

  ```sh
  docker buildx imagetools inspect ghcr.io/motom001/custoshome:next --format "{{ json .SBOM }}"
  ```

## Geprüft

| Paket                              | Angegeben                                                                                   | Ergebnis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json-schema-typed`                | 8.0.2: BSD-2-Clause (package.json und LICENSE.md stimmen überein)                           | Passt. Unklar wirkte es aus zwei Gründen: npm zeigt für die neueste Version 9.0.0 BSD-3-Clause, und die Lizenzdatei nennt für die JSON-Schema-Beschreibungen in den Kommentaren zusätzlich den IETF Trust als Rechteinhaber; das sind unveränderte Auszüge mit Quellenangabe, was die IETF Trust Legal Provisions (Abschnitt 3.c) erlauben. Genutzt werden nur seine TypeScript-Typen; von seinem Code läuft nichts. `@modelcontextprotocol/server` 2.x bündelt diese Typen in seine eigenen `.d.ts`-Dateien (als gebündelt geführt); das 1.x-SDK, das es als Paket installierte, ist nur noch Entwicklungsabhängigkeit für den Test mit einem älteren Client. |
| `@modelcontextprotocol/server` 2.x | Apache-2.0, mit MIT für Code, dessen Autoren der Umlizenzierung noch nicht zugestimmt haben | Passt. Ersetzt das 1.x-SDK zur Laufzeit; dadurch fallen rund 90 Pakete (Express und seine Abhängigkeiten) aus `@basis-app/server` weg. Bündelt ajv, ajv-formats, @cfworker/json-schema, content-type, fast-deep-equal, json-schema-traverse (MIT), fast-uri (BSD-3-Clause) und die Typen von json-schema-typed; deren Lizenztexte liegen nicht im Paket, die Übersicht führt sie.                                                                                                                                                                                                                                                                              |
