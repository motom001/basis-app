# Lizenzen, SBOM und Lizenzübersicht

[English](licenses.md) · **Deutsch**

Alle Repositories der Familie stehen unter Apache-2.0. Was wir von anderen übernehmen, muss dazu passen, und
wer unseren Code nutzt, soll sehen können, was darin steckt. Dafür sorgen drei Dinge:

| Was                        | Wann                                         | Wo                                                                              |
| -------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| Lizenzprüfung              | bei jedem Push und Pull Request mit Code     | `node-ci.yml`, Job „Licenses“, Teil von `CI / Gate`                             |
| Lizenzübersicht            | im selben Lauf; mit jedem Release            | Zusammenfassung des Jobs „Licenses“; `<paket>.licenses.md` am GitHub-Release    |
| Software-Stückliste (SBOM) | mit jedem Release; bei jedem gepushten Image | `<paket>.sbom.cdx.json` und `.sbom.spdx.json` am Release; Attestierung am Image |

## Lizenzprüfung

`scripts/licenses.mjs` liest `package-lock.json` (es muss nichts installiert sein) und prüft **jedes** Paket
darin, für die Laufzeit wie für den Build, gegen die Lizenzen, die zu Apache-2.0 passen. Ein SPDX-Ausdruck
besteht, wenn die Liste ihn erfüllt: `MIT OR GPL-3.0-only` besteht, `MIT AND GPL-3.0-only` nicht. Ein Paket
ohne angegebene Lizenz fällt durch.

| Lizenz                                                                 | Warum sie passt                                                                                                                                |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Apache-2.0                                                             | Unsere eigene Lizenz                                                                                                                           |
| MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, Zlib | Freizügig; Copyright-Hinweis behalten                                                                                                          |
| CC0-1.0, Unlicense                                                     | Gemeinfrei                                                                                                                                     |
| Python-2.0, PSF-2.0                                                    | Freizügig (einige JavaScript-Portierungen von Python-Code, etwa `argparse`)                                                                    |
| CC-BY-3.0, CC-BY-4.0                                                   | Nur Daten (etwa Browser-Tabellen); Namensnennung                                                                                               |
| MPL-2.0                                                                | Schwaches Copyleft je Datei: als unveränderte Abhängigkeit in Ordnung. Änderungen an ihren Dateien müssten unter MPL-2.0 veröffentlicht werden |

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
(Standard `.github/license-exceptions.json`). Die Prüfung kommt vom `main` der basis-app.

Lokal: `node scripts/licenses.mjs` (in einer App: `node ../basis-app/scripts/licenses.mjs`).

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

| Paket               | Angegeben                                                         | Ergebnis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json-schema-typed` | 8.0.2: BSD-2-Clause (package.json und LICENSE.md stimmen überein) | Passt. Kommt über `@modelcontextprotocol/sdk` 1.x, das nur seine TypeScript-Typen importiert (`import type`); von seinem Code läuft nichts. Unklar wirkte es aus zwei Gründen: npm zeigt für die neueste Version 9.0.0 BSD-3-Clause, und die Lizenzdatei nennt für die JSON-Schema-Beschreibungen in den Kommentaren zusätzlich den IETF Trust als Rechteinhaber; das sind unveränderte Auszüge mit Quellenangabe, was die IETF Trust Legal Provisions (Abschnitt 3.c) erlauben. Die 2.x-Pakete des MCP-SDK (`@modelcontextprotocol/server`) brauchen es nicht mehr. |
