# CI für eine App der Familie

[English](ci.md) · **Deutsch**

Die basis-app stellt wiederverwendbare Workflows bereit. Eine App ruft sie auf, statt sie zu kopieren; so
wird ein CI-Fix einmal in der basis-app gemacht und erreicht jede App. Die Regeln dahinter stehen in
`AGENTS.de.md`, Abschnitt „CI“. Eine App ruft sie an ein Release geheftet auf, nie mit `@main` (siehe
„Angeheftete Workflows“).

| Workflow                                                     | Was er tut                                                                                                                | Pflichtprüfung                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `motom001/basis-app/.github/workflows/node-ci.yml`           | Erkennt, was sich geändert hat, führt schnelle und langsame Prüfungen aus, meldet ein Gate                                | `CI / Gate`                    |
| `motom001/basis-app/.github/workflows/pr-title.yml`          | Prüft den PR-Titel nach Conventional Commits                                                                              | `Title / Conventional Commits` |
| `motom001/basis-app/.github/workflows/registry.yml`          | Prüft, baut, signiert und veröffentlicht eine Paket-Registry (siehe Kommentare darin)                                     | keine                          |
| `motom001/basis-app/.github/workflows/image.yml`             | Baut das Container-Image der App; auf main nach ghcr.io als `next`                                                        | keine                          |
| `motom001/basis-app/.github/workflows/debian.yml`            | Baut das [Debian-Paket](debian-package.de.md) der App, probiert es auf frischen Rechnern aus und legt es ans Release      | keine                          |
| `motom001/basis-app/.github/workflows/videos.yml`            | Nimmt die [Videos](videos.de.md) der App auf und hebt sie am Lauf auf; was die Leute sehen, wird in basis-app aufgenommen | keine                          |
| `motom001/basis-app/.github/workflows/codeql-scan.yml`       | Code Scanning mit CodeQL (JavaScript/TypeScript und Workflows); Vorlage zum Aufrufen in seinen Kommentaren                | keine                          |
| `motom001/basis-app/.github/workflows/labels-sync.yml`       | Gleicht die gemeinsamen Labels der Familie und die eigenen der App mit GitHub ab                                          | keine                          |
| `motom001/basis-app/.github/workflows/labels-exclusive.yml`  | Lässt an einem Issue nur ein Label je exklusiver Gruppe (type, size, severity, status …)                                  | keine                          |
| `motom001/basis-app/.github/workflows/labels-report.yml`     | Wöchentlich: ein Sammel-Issue mit allen offenen Issues ohne Persona, Art, Umfang oder Meilenstein                         | keine                          |
| `motom001/basis-app/.github/workflows/contributor-terms.yml` | Bittet neue Mitwirkende einmalig um die Zustimmung zu den Bedingungen für Beiträge (Abschnitt unten)                      | keine; zählt in `CI / Gate`    |
| `motom001/basis-app/.github/workflows/confirmation.yml`      | Fragt bei Issues von außen nach, ob es gelöst ist, erinnert und schließt                                                  | keine                          |

## Angeheftete Workflows

Die basis-app veröffentlicht ihre wiederverwendbaren Workflows mit ihrem wöchentlichen Release (`release.yml`):
release-please führt sie als Komponente `workflows` (Pfad `.`, ohne die npm-Pakete, `docs/`, `examples/` und
`registry/`). Ein Release mit Änderungen außerhalb davon (die Workflows, `scripts/`, `packages/tooling`, `.github/` …) bekommt das Tag
`workflows/v1.2.0` und ein GitHub-Release mit seinen Änderungen (`.github/workflows-release/CHANGELOG.md`). Die Version
folgt den Commits: `fix` ein Patch, `feat` ein Minor, eine inkompatible Änderung (`feat!`, ein neuer Pflicht-Input,
ein entfallener Input oder Output) ein Major.
Versionsdatei und Changelog liegen in `.github/workflows-release/`, nicht in `.github/workflows/`: Dort darf ein
Token Dateien nur mit der zusätzlichen Berechtigung Workflows ändern, und der Release-Token hat nur Contents und
Pull requests.

Eine App heftet jeden Aufruf eines Workflows der basis-app und jede Action an den vollen Commit eines Releases,
mit dem Tag als Kommentar. Alle Aufrufe einer App nutzen dasselbe Release:

```yaml
uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0
```

Der Commit zu einem Tag: `git ls-remote https://github.com/motom001/basis-app refs/tags/workflows/v1.2.0`, oder die
Release-Seite auf GitHub. **Kein `@main`:** eine Änderung auf `main` der basis-app macht keine App rot. Die eigenen
Aufrufe der basis-app nutzen die lokalen Dateien (`uses: ./.github/workflows/node-ci.yml`), so läuft jede Änderung
zuerst an der basis-app selbst.

**Nichts aus `main`.** Was ein Workflow aus der basis-app lädt (die `oxlint.json` der Familie im Job „Lint“,
`scripts/licenses.mjs` in „Licenses“, die gemeinsamen Labels und ihre Skripte), kommt aus demselben Commit wie der
Workflow selbst. GitHub nennt ihn im Job-Kontext: `job.workflow_sha` und `job.workflow_repository` sind Commit und
Repository der Workflow-Datei, die den laufenden Job definiert, in einem aufgerufenen Workflow also des
aufgerufenen (`github.workflow_sha` wäre der des Aufrufers). So muss kein Input mit dem Pin Schritt halten, und ein
Job bricht mit einem Fehler ab, statt auf `main` auszuweichen, wenn der Wert fehlt. actionlint 1.7.12 kennt die
beiden Eigenschaften noch nicht; `.github/actionlint.yaml` nimmt genau sie aus.

**Updates** bringt Dependabot (Abschnitt „Dependabot“): wöchentlich, alle Actions und Workflows der basis-app in
einem Pull Request, nach 7 Tagen Wartezeit. Über das Tag im Kommentar findet Dependabot das Release des
angehefteten Commits und geht zum neuesten Release desselben Namens. Darum `workflows/v1.2.0` und nicht
`workflows-v1.2.0`: an einem angehefteten Commit erkennt Dependabot nur `v1.2.3` oder `<pfad>/v1.2.3` als Version,
und release-please setzt die Tags aller gemeinsam veröffentlichten Komponenten auf denselben Commit.

**Ein Sicherheits-Fix** wartet nicht auf Montag: die basis-app startet Actions → Release → Run workflow, der
Release-Pull-Request wird gemergt, sobald seine Prüfungen grün sind, und das Tag folgt. Die Apps heben ihre Pins
dann sofort in einem eigenen Pull Request an, weil die Wartezeit Dependabot 7 Tage zurückhalten würde.

## CI mit Gate

`.github/workflows/ci.yml` in der App:

```yaml
name: CI
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, converted_to_draft, labeled]
  push:
    branches: [main]
permissions:
  contents: read
  issues: read # job Issues reads the linked issues
  pull-requests: write # job Issues puts a pull request back to draft
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  ci:
    name: CI
    uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0
    with:
      command: npm run check # schnelle Prüfungen, bei jedem Push mit Code-Änderung
      slow-command: npm run e2e # optional: nur wenn „ready“, mit Label „preview“ oder auf main
      checks-on-draft: false # schwere Jobs warten auf „Ready for review“ (Lebenslauf eines Issues)
```

Eingaben: `node-version` (Standard `22`), `command` (Standard `npm run check`), `slow-command` (Standard
keiner) und `ignore`, ein regulärer Ausdruck für Pfade, die kein Code sind (Standard: Markdown-Dateien,
`docs/`, `.github/labels.yml`).

`audit-level` (Standard `high`, leer für kein Audit) und `audit-exceptions` (Standard
`.github/audit-exceptions.json`) steuern das Audit. Eine Ausnahme sieht so aus; ist `until` vorbei, schlägt
das Audit fehl, bis jemand wieder hinschaut:

```json
[
  {
    "advisory": "GHSA-xxxx-xxxx-xxxx",
    "reason": "Warum sie hier nicht zutrifft",
    "until": "2027-01-31"
  }
]
```

`lint` (Standard `true`) und `oxlint-version` steuern den Lint-Job: [oxlint](https://oxc.rs) mit der
`.oxlintrc.json` des Repositorys, sonst der der Familie aus `@basis-app/tooling` (siehe „Gemeinsame Konfiguration“ unten). Befunde
erscheinen an den Zeilen des Pull Requests; auch Warnungen schlagen fehl. Die Regeln der Familie: die Kategorie
`correctness` (ESLint und typescript-eslint „recommended“ und React Hooks), dazu `prefer-const`, `eqeqeq`, `no-var`,
`no-explicit-any` (nicht in Tests) und `consistent-type-imports`. Bewusst aus: die Regeln für den React Compiler (wir
nutzen ihn nicht), `no-useless-spread` (Kopien vor dem Ändern einer Sammlung sind gewollt) und die vitest-Stilregeln,
die `expect` in Setup-Hooks oder Test-Servern und eine Meldung als zweites Argument ablehnen. Eine Ausnahme im Code
nennt Regel und Grund: `// oxlint-disable-next-line regel -- warum`. Lokal in der basis-app: `npm run lint`.

`actionlint` und `hadolint` (beide Standard `true`) steuern den Job „Workflows and Dockerfiles“. Er ist schnell,
deshalb läuft er auch in Entwürfen. [actionlint](https://github.com/rhysd/actionlint) prüft die Dateien in
`.github/workflows`, wenn sich eine davon geändert hat, mit [shellcheck](https://www.shellcheck.net) für die Skripte der
`run`-Schritte; [hadolint](https://github.com/hadolint/hadolint) prüft jedes Dockerfile des Repositorys, falls es eines
gibt. Beide laufen aus Images, die auf einen Digest festgelegt sind, und zeigen ihre Befunde an den Zeilen des Pull
Requests; jeder Befund lässt das Gate fehlschlagen. Eine Ausnahme nennt Regel und Grund: in einem Skript
`# shellcheck disable=SC2016 # warum` über der Zeile, in einem Dockerfile `# hadolint ignore=DL3018` über der Zeile mit
dem Grund im Kommentar davor, oder für das ganze Repository in `.hadolint.yaml`.

`license-check` (Standard `true`), `license-allow` und `license-exceptions` (Standard
`.github/license-exceptions.json`) steuern die Lizenzprüfung: Jedes Paket in `package-lock.json` muss eine Lizenz
tragen, die zu Apache-2.0 passt. Siehe [Lizenzen, SBOM und Lizenzübersicht](licenses.de.md).

Das Gate meldet sich immer. Hat sich nur Doku geändert, werden die Prüfungen übersprungen und das Gate ist
bestanden. Schlägt eine Prüfung fehl oder wird sie abgebrochen, schlägt das Gate fehl.

Ob ein Pull Request ein Entwurf ist, fragt der Lauf bei GitHub ab, statt seinem Ereignis zu glauben: Ein Push und
„Ready for review“ innerhalb weniger Sekunden starten zwei Läufe, und übrig bleiben kann der für den Entwurf. Antwortet
GitHub nicht, laufen die Prüfungen. Am Ende fragt das Gate noch einmal: Wurden Prüfungen wegen des Entwurfs übersprungen
und ist der Pull Request inzwischen fertig, schlägt es fehl und bittet um „Re-run all jobs“.

## Gemeinsame Konfiguration

Das Paket `@basis-app/tooling` enthält die Konfiguration der Familie. Eine App behält nur schlanke Dateien, die
darauf aufbauen (`extends`), so erreicht eine strengere Regel jede App über eine neue Version (Dependabot bringt
sie wie jedes andere Paket).

```sh
npm install --save-dev @basis-app/tooling
```

| Werkzeug           | Datei der App             | Inhalt                                                                                    |
| ------------------ | ------------------------- | ----------------------------------------------------------------------------------------- |
| oxlint             | `.oxlintrc.json`          | `{ "extends": ["./node_modules/@basis-app/tooling/oxlint.json"] }`                        |
| Prettier           | `.prettierrc.json`        | `"@basis-app/tooling/prettier"` (100 Zeichen, doppelte Anführungszeichen)                 |
| TypeScript         | `tsconfig.json`           | `{ "extends": "@basis-app/tooling/tsconfig.base.json", "include": ["src"] }`              |
| Vitest             | `vitest.config.ts`        | `testDefaults` oder `project(name, config)` aus `@basis-app/tooling/vitest`               |
| knip               | `knip.config.ts`          | `export default { ...base, entry: [...] }` mit `base` aus `@basis-app/tooling/knip.json`  |
| dependency-cruiser | `.dependency-cruiser.cjs` | `extends: "@basis-app/tooling/dependency-cruiser"`, dazu die Schichten der App (optional) |
| gitleaks           | `.gitleaks.toml`          | `[extend]` mit `path = "node_modules/@basis-app/tooling/gitleaks.toml"`                   |

Die TypeScript-Basis ist `strict` mit `noUncheckedIndexedAccess` und `exactOptionalPropertyTypes`. `extends` von
oxlint nimmt einen Pfad, keinen Paketnamen, daher `./node_modules/...`. Der Lint-Job von `node-ci.yml` installiert
genau dieses Paket in der Version der Lockfile, wenn die `.oxlintrc.json` der App darauf aufbaut; eine App ohne
`.oxlintrc.json` bekommt die Regeln des basis-app-Releases, an das ihr Aufruf geheftet ist. Die basis-app selbst nutzt dieselben Dateien:
ihre `.oxlintrc.json`, `.prettierrc.json` und `tsconfig.base.json` in der Wurzel bauen auf `packages/tooling` auf.

**Eine Regel übersteuern.** Die eigene Datei der App nennt die Regel und den Grund, direkt an der Regel, und das
Paket bleibt, wie es ist. Gilt der Grund für jede App, wird stattdessen das Paket geändert.

```jsonc
// .oxlintrc.json
{
  "extends": ["./node_modules/@basis-app/tooling/oxlint.json"],
  "rules": {
    // Aus, bis der alte Import ersetzt ist (#123): Er liest CSV-Zeilen ohne Typen.
    "typescript/no-explicit-any": "off",
  },
}
```

```jsonc
// tsconfig.json
{
  "extends": "@basis-app/tooling/tsconfig.base.json",
  "compilerOptions": {
    // Aus, bis die Ordner einer nach dem anderen umgestellt sind (#456).
    "noUncheckedIndexedAccess": false,
  },
}
```

Eine einzelne Stelle im Code wird im Code selbst ausgenommen: `// oxlint-disable-next-line regel -- warum`.

## Bestand alter Funde

Eine strengere Regel würde jedes Repository rot machen, in dem schon Code steht. Mit dem Bestand kann sie trotzdem
starten: Die Funde von heute stehen in `.github/findings-baseline.json`, neuer Code ist voll streng, und die Zahl darf
nie steigen. Ein Repository ohne Funde braucht die Datei nicht; dann schlägt wie bisher jeder Fund fehl.

**Anlegen.** Einmal, wenn die strengere Konfiguration steht, und die Datei committen:

```sh
npx basis-baseline write oxlint
```

Der Befehl kommt mit `@basis-app/tooling` und startet das oxlint, das im Repository installiert ist. Es sollte dieselbe
Version haben wie `oxlint-version`, damit beide dasselbe finden.

**Was darin steht.** Je Datei und Regel die Zahl der Funde:

```json
{
  "oxlint": {
    "src/import.ts": { "typescript/no-explicit-any": 3 }
  }
}
```

**Was der Job „Lint“ prüft,** sobald es die Datei gibt:

- Ein Fund, der nicht im Bestand steht, schlägt fehl, an seiner Zeile. Gibt es in einer Datei mehr Funde einer Regel
  als im Bestand, erscheinen alle, denn welcher davon neu ist, lässt sich nicht sagen.
- Ein behobener Fund muss im selben Pull Request aus dem Bestand: `npx basis-baseline write oxlint`.
- Die Zahl einer Regel darf nicht höher sein als im Zielbranch. Einträge dürfen in eine andere Datei wandern, etwa wenn
  Code umzieht.
- Ein Syntaxfehler kann nie im Bestand stehen.

**Eine neue oder strengere Regel** bringt Funde mit, die niemand gerade geschrieben hat. Nur dann darf eine Zahl steigen,
mit einer Begründung unter `raised`, neu im selben Pull Request (`"<Werkzeug> <Regel>"`). Sie gilt einmal; der nächste
Anstieg braucht eine neue:

```json
{
  "raised": { "oxlint eslint/complexity": "New limit of 20 (#123)" },
  "oxlint": {}
}
```

**Verkleinern.** Ein paar Funde beheben, wenn eine Datei ohnehin angefasst wird, den Bestand neu schreiben und beides
committen. Ist er leer, die Datei löschen.

## Toter Code und unbenutzte Pakete

Mit einer `knip.config.ts` im Hauptordner startet der Job „Lint“ auch [knip](https://knip.dev): Dateien, die niemand
einbindet, Exporte, die niemand nutzt, Pakete, die aufgeführt, aber unbenutzt sind oder umgekehrt. Ein Repository ohne
die Datei wird nicht geprüft; `knip: false` schaltet es ab, `knip-version` bestimmt die Version.

```ts
// knip.config.ts
import base from "@basis-app/tooling/knip.json" with { type: "json" };

export default {
  ...base,
  // Where the app starts; everything that cannot be reached from here is dead.
  entry: ["src/main.tsx", "server/main.ts", "src/**/*.test.{ts,tsx}"],
  project: ["src/**/*.{ts,tsx}", "server/**"],
};
```

- **In einem Paket, das andere installieren,** sind die Quellen hinter seinen `exports` die Einstiege: Was sie exportieren,
  gilt als benutzt.
- **Was schon vorher unbenutzt war,** kommt in den Bestand (siehe oben): `npx basis-baseline write knip`. Dort können nur
  Exporte, Typen und Enum-Mitglieder stehen, mit Namen. Unbenutzte Dateien und Pakete sind wenige und werden gleich
  behoben oder ausgenommen.
- **Eine Ausnahme** steht in der `knip.config.ts` mit einer Begründung daneben (`ignoreDependencies`, `ignoreBinaries`,
  `ignoreIssues`), etwa eine Datei, die nur ein Alias des Bundlers kennt.

Die eigene Konfiguration von basis-app ist ein Beispiel mit mehreren Paketen: [`knip.config.ts`](../../knip.config.ts),
lokal `npm run knip`.

## Geheimnisse und persönliche Daten

Der Job „Secrets and personal data“ sieht sich jede Datei des Repositorys an, auch bei Entwürfen und reinen
Doku-Änderungen: Was in einem öffentlichen Repository landet, ist öffentlich, egal wofür es gedacht war. Sein Bericht
nennt Stelle und Art, nie den Fund selbst.

**Geheimnisse.** [gitleaks](https://github.com/gitleaks/gitleaks) findet mit den Regeln aus `@basis-app/tooling` Tokens,
Schlüssel und Passwörter, und jeder Fund schlägt fehl. **Ein echtes:** zuerst sperren, dann entfernen. Ein ausgedachtes in
einem Test kommt in die eigene `.gitleaks.toml` des Repositorys, so eng wie möglich und mit Begründung;
`secret-scan: false` schaltet die Suche ab:

```toml
[extend]
path = "node_modules/@basis-app/tooling/gitleaks.toml"

[[allowlists]]
description = "Made-up key that the test of the import has to refuse."
paths = ['^src/import\.test\.ts$']
```

**Persönliche Daten.** `scripts/personal-data.mjs` findet Telefonnummern, IBANs mit gültiger Prüfziffer, E-Mail-Adressen
und deutsche Postanschriften. Diese Daten gehen von selbst durch:

| Art            | Ausgedacht und erlaubt                                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telefonnummer  | `+49 351 1234567`, die [Nummern für Filme](https://bundesnetzagentur.de/DE/Fachthemen/Telekommunikation/Nummerierung/DramaNumbers/artikel.html) wie `030 23125 000`, `+1 212 555 0123` |
| IBAN           | `DE89 3704 0044 0532 0130 00` und andere Beispiele der Banken, oder eine falsche Prüfziffer                                                                                            |
| E-Mail-Adresse | `anna@example.org`, `anna@shop.invalid`                                                                                                                                                |
| Postanschrift  | `Musterstraße 1, 12345 Musterstadt`                                                                                                                                                    |

Solange es `.github/personal-data-exceptions.json` nicht gibt, sind Funde nur Warnungen, damit ein Repository sie erst
ansehen kann. Danach die Datei anlegen (`[]` reicht), und sie schlagen fehl. Ausgedachte Daten, die trotzdem nötig sind,
kommen mit Begründung hinein, mit ihrem Text oder, bei einem Test voller Beispiele, mit Datei und Art:

```json
[
  { "text": "<the text as it stands in the file>", "reason": "Example of the notation" },
  {
    "file": "src/mail.test.ts",
    "kind": "e-mail address",
    "reason": "Made-up names at real providers"
  }
]
```

`personal-data: false` schaltet die Prüfung ab, `personal-data-exceptions` nennt eine andere Datei. Die Prüfung kennt nur
Muster: Namen, Fotos und Grundrisse findet sie nicht, also auch selbst hinsehen.

## Image

`image.yml` baut das Container-Image der App aus der Wurzel des Repositorys. Es übergibt drei Build-Argumente, die ein
Dockerfile deklarieren kann: `APP_VERSION`, den nächsten Patch der Version in `version-file` (Standard
`package.json`) plus `-next.<Datum und Uhrzeit>`, wie der npm-Kanal `next`; `APP_COMMIT`, den Commit; und `APP_BUILT`,
die Zeit des Builds. Die App übernimmt sie in ihre eigenen Variablen, zum Beispiel `ARG APP_VERSION` und
`ENV CUSTOSHOME_VERSION=$APP_VERSION`, damit ihre Workbench den Build nennt.

Eine App, bei der jedes Image ein Release ist, setzt `release: true` und ruft `image.yml` aus ihrem Release-Workflow
auf, nachdem release-please das Release gemacht hat: Das Image trägt dann genau die Version aus `version-file`, ohne
`-next…`, und bekommt sie neben `next` und `sha-<commit>` auch als Tag. DomusPagina macht es so.

Bevor etwas gepusht wird, prüft [Trivy](https://trivy.dev) das amd64-Image auf bekannte Schwachstellen in seinen
Betriebssystem- und npm-Paketen. Eine Schwachstelle der Stufe `scan-severity` (Standard `critical`) oder
schlimmer, für die es einen Fix gibt, lässt den Lauf fehlschlagen, das Image wird also nicht veröffentlicht. Eine, die
nicht zutrifft, kommt mit Grund und Enddatum in `scan-exceptions` (Standard `.github/image-exceptions.json`), wie die
Audit-Ausnahmen; ist `until` vorbei, schlägt der Lauf fehl, bis jemand erneut hinschaut:

```json
[
  {
    "vulnerability": "CVE-2026-0000",
    "reason": "Warum sie hier nicht zutrifft",
    "until": "2027-01-31"
  }
]
```

Die Anzahl je Stufe steht in der Zusammenfassung des Jobs. Die Funde gehen als SARIF nach **Security → Code scanning**
(Kategorie `image-<image>`), wenn der aufrufende Job `security-events: write` gewährt; `image.yml` deklariert keine
eigenen Rechte und übernimmt die seines Aufrufers, sodass ein Aufrufer ohne dieses Recht weiter funktioniert und nur
das Hochladen entfällt. `scan: false` schaltet die Prüfung ab. Mehrere Images eines Repositorys behalten ihren eigenen
Build-Cache (`cache-scope`, Standard der Name des Images).

## PR-Titel

`.github/workflows/title.yml` in der App:

```yaml
name: Title
on:
  pull_request:
    types: [opened, edited, synchronize, reopened]
permissions: {}
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  title:
    name: Title
    uses: motom001/basis-app/.github/workflows/pr-title.yml@<commit> # workflows/v1.2.0
```

## Labels

Ein Label-Satz für die Familie: die `.github/labels.yml` der basis-app enthält die gemeinsamen Gruppen (`type`,
`size`, `severity`, `status`, `confirmation`, `language`); die eigene `.github/labels.yml` einer App enthält nur ihre `persona:*`- und
`package:*`-Labels und eigene Gruppen. Eine Gruppe steht einmal in der Datei, vor ihren Labels:

```yaml
- { group: "size", exclusive: true, required: true }
- { name: "size:S", color: "e6f4ea", description: "Up to about a day" }
```

`exclusive` heißt, ein Issue behält nur das zuletzt gesetzte Label, `required`, dass die Wochenliste offene Issues
ohne eines nennt, `own`, dass jedes Repository seine eigenen Labels der Gruppe führt (`persona`, `package`). Eine
App benennt ihre alten Labels nur über Aliase in die gemeinsamen um, so behalten ihre Issues sie:
`- {name: "type:feature", aliases: ["Feature"]}`.

Drei wiederverwendbare Workflows nutzen die Dateien; keiner gehört zum Gate:

- `labels-sync.yml` gleicht beide Dateien mit GitHub ab (auf Pull Requests nur zur Probe), `labels-report.yml`
  pflegt ein Sammel-Issue „Issues with missing labels“, wöchentlich bearbeitet und geschlossen, wenn nichts fehlt.
  Ein Aufrufer, `.github/workflows/labels.yml`, startet beide: bei einem Push, der die Labels ändert, und am
  Montagmorgen (Vorlage im Kopf von `labels-sync.yml`).
- `labels-exclusive.yml` läuft, wenn ein Issue oder Pull Request ein Label bekommt, und nimmt die älteren Labels
  seiner Gruppe weg. Er checkt keinen Code des Pull Requests aus; sein Token startet keinen weiteren Lauf. Der
  Aufrufer nutzt `pull_request`, weil GitHub `pull_request_target` in öffentlichen Repositories sperrt, und lässt
  Pull Requests aus Forks aus, deren Token keine Labels ändern darf. Aufrufer
  `.github/workflows/exclusive.yml`, Vorlage im Kopf von `labels-exclusive.yml`.

## Bedingungen für Beiträge

Wer zum ersten Mal beiträgt, stimmt einmalig den [Bedingungen für Beiträge](../contributor-terms.de.md) zu (Apache-Lizenz 2.0 und Developer Certificate of Origin), mit einem Satz
als Kommentar. Zwei Teile arbeiten zusammen:

- **`contributor-terms.yml` fragt.** Der Workflow schreibt den Kommentar, legt die Zustimmung im Zweig `contributor-terms` des
  Repositorys ab und startet das Gate noch einmal. Er läuft mit Schreibrechten und fasst deshalb nie Code aus dem
  Pull Request an. Das Ende der Titel-Prüfung startet ihn, weil GitHub `pull_request_target` in öffentlichen
  Repositories sperrt. Der Aufrufer ist `.github/workflows/first-contribution.yml`, Vorlage im Kopf von `contributor-terms.yml`.
- **Das Gate wartet.** Mit `contributor-terms: true` schlägt der letzte Schritt von `CI / Gate` fehl, solange der Autor des Pull
  Requests oder eines Commits nicht zugestimmt hat. Er liest nur. Eine weitere Pflichtprüfung braucht es nicht, und
  ein Pull Request von Dependabot besteht.

Beide lesen die Zustimmungen aus jedem Repository, das in `.github/contributor-terms.json` der basis-app steht, darum reicht
einmal. Ein neues Repository wird dort eingetragen. In derselben Datei steht die Version: Ändert sich, was
bestätigt wird, steigt sie, und alle werden neu gefragt; ein verbesserter Tippfehler ändert nichts.

Die Läufe für neue Mitwirkende aus einem Fork hält GitHub zurück, bis der Maintainer sie freigibt. Der Kommentar
erscheint also erst dann.

## Beim Ersteller nachfragen

`confirmation.yml` fragt bei Issues von außen nach, ob das Problem gelöst ist, und schließt das Issue nach der
Antwort oder nach 14 Tagen ohne Antwort. Was wann geschieht und was der Maintainer tut, steht im
[Lebenslauf eines Issues](issue-lifecycle.de.md#issues-von-außen). Eine App braucht zwei Dinge:

- die Labels `confirmation:*` und `language:*`, die `labels-sync.yml` mitbringt,
- den Aufrufer `.github/workflows/ask-reporter.yml`, Vorlage im Kopf von `confirmation.yml`. Er gehört nicht zum
  Gate und belegt nur bei Issues von außen und einmal am Tag für die Fristen einen Runner.

## Ruleset

`.github/rulesets/main.json` aus der basis-app in die App kopieren und wie in
`.github/rulesets/README.de.md` beschrieben anwenden. Die Namen der aufrufenden Jobs (`CI`, `Title`) sind
Teil der Prüfungsnamen, also beibehalten.

## Releases

Die basis-app veröffentlicht ihre Pakete in drei npm-Kanälen (`AGENTS.de.md`, „Releases“):

| Kanal    | Wann                                     | Wie                                                                                            |
| -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `next`   | nachts, wenn sich ein Paket geändert hat | `publish.yml`, Job „Nightly next“: `<nächster Patch>-next.<Datum und Uhrzeit>`                 |
| `beta`   | wöchentlich, Montagmorgen                | `release.yml` öffnet den Release-PR mit Auto-Merge; `publish.yml` veröffentlicht               |
| `latest` | tägliche Prüfung, nach 7 Tagen in beta   | `publish.yml`, Job „Promote to latest“, angehalten durch jeden offenen `severity:critical`-Bug |

Braucht ein `next`-Paket ein anderes Paket von basis-app, bekommt es genau dessen neueste `next`-Version, denn ein
Bereich wie `^0.6.0` passt nie auf eine Vorabversion.

release-please liest die Conventional Commits seit dem letzten Release und schreibt die Versionen und das
`CHANGELOG.md` jedes Pakets (`.github/release-please-config.json`, `.github/release-please-manifest.json`). Deshalb
erhöhen Feature-PRs keine Versionen.

Einmal vom Maintainer einzurichten:

1. **Release-Token.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token:
   Resource owner `motom001`, nur das Repository `basis-app`, Berechtigungen Contents und Pull requests
   **Read and write**, Ablauf ein Jahr. In basis-app → Settings → Secrets and variables → Actions als
   `RELEASE_TOKEN` speichern. Der Release-PR kommt dann von dir, also laufen seine Prüfungen und zählen für
   das Ruleset; mit dem eigenen Token des Workflows starten sie nie.
2. **Auto-Merge.** basis-app → Settings → General → Pull Requests → „Allow auto-merge“. Vorher das Ruleset
   anwenden (`.github/rulesets/README.de.md`), sonst wartet Auto-Merge nicht auf die Prüfungen.
3. **npm-Dist-Tags.** Auf npmjs.com beim Trusted Publisher jedes Pakets (`@basis-app/ui`,
   `@basis-app/workbench`, `@basis-app/packages`, `@basis-app/server`) Dist-Tags erlauben, damit „Promote to
   latest“ das Tag `latest` versetzen darf.
4. **Ein neues Paket.** npm bietet den Trusted Publisher erst für ein Paket an, das es schon gibt. Die erste
   Veröffentlichung eines neuen Pakets (das nächtliche `next` oder Actions → Publish → Run workflow mit Kanal
   `next`) nutzt deshalb das Secret `NPM_TOKEN`. Danach auf npmjs.com den Trusted Publisher anlegen (Paket →
   Settings → Trusted publishing: GitHub Actions, Owner `motom001`, Repository `basis-app`, Workflow
   `publish.yml`, Dist-Tags erlaubt) und `NPM_TOKEN` wieder löschen. Ein Paket mit Version `0.0.0` wartet auf
   seinen ersten Release-Pull-Request, bevor es nach `beta` geht.

## Dependabot

`.github/dependabot.yml` aus der basis-app kopieren: gruppiert, 7 Tage Wartezeit, höchstens 3 offene Pull
Requests, Präfix `chore` (npm) und `ci` (Actions), damit seine Pull Requests die Titelprüfung bestehen. Das
Ökosystem `github-actions` hebt auch die angehefteten Aufrufe der Workflows der basis-app auf das neueste
`workflows/v…`-Release (siehe „Angeheftete Workflows“):

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    open-pull-requests-limit: 3
    commit-message:
      prefix: chore
      include: scope
    groups:
      dev:
        dependency-type: development
      prod:
        dependency-type: production
  # Actions und die wiederverwendbaren Workflows der basis-app, an einen Commit geheftet, mit dem Tag als Kommentar.
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    open-pull-requests-limit: 3
    commit-message:
      prefix: ci
      include: scope
    groups:
      actions:
        patterns: ["*"]
```
