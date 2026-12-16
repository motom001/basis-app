# CI für eine App der Familie

[English](ci.md) · **Deutsch**

Die basis-app stellt wiederverwendbare Workflows bereit. Eine App ruft sie auf, statt sie zu kopieren; so
wird ein CI-Fix einmal in der basis-app gemacht und erreicht jede App. Die Regeln dahinter stehen in
`AGENTS.de.md`, Abschnitt „CI“.

| Workflow                                               | Was er tut                                                                                                 | Pflichtprüfung                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `motom001/basis-app/.github/workflows/node-ci.yml`     | Erkennt, was sich geändert hat, führt schnelle und langsame Prüfungen aus, meldet ein Gate                 | `CI / Gate`                    |
| `motom001/basis-app/.github/workflows/pr-title.yml`    | Prüft den PR-Titel nach Conventional Commits                                                               | `Title / Conventional Commits` |
| `motom001/basis-app/.github/workflows/registry.yml`    | Prüft, baut, signiert und veröffentlicht eine Paket-Registry (siehe Kommentare darin)                      | keine                          |
| `motom001/basis-app/.github/workflows/image.yml`       | Baut das Container-Image der App; auf main nach ghcr.io als `next`                                         | keine                          |
| `motom001/basis-app/.github/workflows/codeql-scan.yml` | Code Scanning mit CodeQL (JavaScript/TypeScript und Workflows); Vorlage zum Aufrufen in seinen Kommentaren | keine                          |

## CI mit Gate

`.github/workflows/ci.yml` in der App:

```yaml
name: CI
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, labeled]
  push:
    branches: [main]
permissions:
  contents: read
  pull-requests: read
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  ci:
    name: CI
    uses: motom001/basis-app/.github/workflows/node-ci.yml@main
    with:
      command: npm run check # schnelle Prüfungen, bei jedem Push mit Code-Änderung
      slow-command: npm run e2e # optional: nur wenn „ready“, mit Label „preview“ oder auf main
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
`.oxlintrc.json` des Repositorys, sonst der der Familie aus der basis-app (`.oxlintrc.json` in deren Wurzel). Befunde
erscheinen an den Zeilen des Pull Requests; auch Warnungen schlagen fehl. Die Regeln der Familie: die Kategorie
`correctness` (ESLint und typescript-eslint „recommended“ und React Hooks), dazu `prefer-const`, `eqeqeq`, `no-var`,
`no-explicit-any` (nicht in Tests) und `consistent-type-imports`. Bewusst aus: die Regeln für den React Compiler (wir
nutzen ihn nicht), `no-useless-spread` (Kopien vor dem Ändern einer Sammlung sind gewollt) und die vitest-Stilregeln,
die `expect` in Setup-Hooks oder Test-Servern und eine Meldung als zweites Argument ablehnen. Eine Ausnahme im Code
nennt Regel und Grund: `// oxlint-disable-next-line regel -- warum`. Lokal in der basis-app: `npm run lint`.

`license-check` (Standard `true`), `license-allow` und `license-exceptions` (Standard
`.github/license-exceptions.json`) steuern die Lizenzprüfung: Jedes Paket in `package-lock.json` muss eine Lizenz
tragen, die zu Apache-2.0 passt. Siehe [Lizenzen, SBOM und Lizenzübersicht](licenses.de.md).

Das Gate meldet sich immer. Hat sich nur Doku geändert, werden die Prüfungen übersprungen und das Gate ist
bestanden. Schlägt eine Prüfung fehl oder wird sie abgebrochen, schlägt das Gate fehl.

## Image

`image.yml` baut das Container-Image der App aus der Wurzel des Repositorys. Es übergibt drei Build-Argumente, die ein
Dockerfile deklarieren kann (#245): `APP_VERSION`, den nächsten Patch der Version in `version-file` (Standard
`package.json`) plus `-next.<Datum und Uhrzeit>`, wie der npm-Kanal `next`; `APP_COMMIT`, den Commit; und `APP_BUILT`,
die Zeit des Builds. Die App übernimmt sie in ihre eigenen Variablen, zum Beispiel `ARG APP_VERSION` und
`ENV CUSTOSHOME_VERSION=$APP_VERSION`, damit ihre Workbench den Build nennt.

Bevor etwas gepusht wird, prüft [Trivy](https://trivy.dev) das amd64-Image auf bekannte Schwachstellen in seinen
Betriebssystem- und npm-Paketen (#366). Eine Schwachstelle der Stufe `scan-severity` (Standard `critical`) oder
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
    uses: motom001/basis-app/.github/workflows/pr-title.yml@main
```

## Issue-Status

`.github/workflows/status.yml` in der App schiebt die Status-Labels ihrer Issues
([Lebenslauf eines Issues](issue-lifecycle.de.md)); die Vorlage steht im Kopf von `issue-status.yml`. Sein Job
gehört nicht zum Gate.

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
Requests, Präfix `chore` (npm) und `ci` (Actions), damit seine Pull Requests die Titelprüfung bestehen.
