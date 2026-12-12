# CI für eine App der Familie

[English](ci.md) · **Deutsch**

Die basis-app stellt wiederverwendbare Workflows bereit. Eine App ruft sie auf, statt sie zu kopieren; so
wird ein CI-Fix einmal in der basis-app gemacht und erreicht jede App. Die Regeln dahinter stehen in
`AGENTS.de.md`, Abschnitt „CI“.

| Workflow                                            | Was er tut                                                                                 | Pflichtprüfung                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------ |
| `motom001/basis-app/.github/workflows/node-ci.yml`  | Erkennt, was sich geändert hat, führt schnelle und langsame Prüfungen aus, meldet ein Gate | `CI / Gate`                    |
| `motom001/basis-app/.github/workflows/pr-title.yml` | Prüft den PR-Titel nach Conventional Commits                                               | `Title / Conventional Commits` |
| `motom001/basis-app/.github/workflows/registry.yml` | Prüft, baut, signiert und veröffentlicht eine Paket-Registry (siehe Kommentare darin)      | keine                          |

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

Das Gate meldet sich immer. Hat sich nur Doku geändert, werden die Prüfungen übersprungen und das Gate ist
bestanden. Schlägt eine Prüfung fehl oder wird sie abgebrochen, schlägt das Gate fehl.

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

## Ruleset

`.github/rulesets/main.json` aus der basis-app in die App kopieren und wie in
`.github/rulesets/README.de.md` beschrieben anwenden. Die Namen der aufrufenden Jobs (`CI`, `Title`) sind
Teil der Prüfungsnamen, also beibehalten.

## Dependabot

`.github/dependabot.yml` aus der basis-app kopieren: gruppiert, 7 Tage Wartezeit, höchstens 3 offene Pull
Requests, Präfix `chore` (npm) und `ci` (Actions), damit seine Pull Requests die Titelprüfung bestehen.
