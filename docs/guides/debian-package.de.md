# Debian-Paket

[English](debian-package.md) · **Deutsch**

Mit einem Debian-Paket installiert man eine App mit `apt`, ohne Docker: auf einem kleinen Server zu Hause, einem Raspberry Pi mit 64-Bit-System oder jedem anderen Rechner mit Debian oder Ubuntu. Diese Anleitung ist für Dana, deren App eines bekommen soll. Das Werkzeug passt für jede App, die Node.js und einen Datenordner braucht. Eine App mit eigenem Datenbankserver, wie Ablago, braucht einen eigenen Paketbau.

## Was die Leute bekommen

| Ort                        | Was es ist                                                                        |
| -------------------------- | --------------------------------------------------------------------------------- |
| `/usr/lib/<paket>`         | Die App und ein eigenes Node.js, damit das des Systems keine Rolle spielt         |
| `/etc/<paket>/<paket>.env` | Einstellungen des Admins; ein Update lässt sie, wie sie sind                      |
| `/var/lib/<paket>`         | Die Daten, nur für die App lesbar; sie bleiben, auch wenn das Paket entfernt wird |
| Dienst `<paket>`           | Startet mit dem Rechner: `systemctl status <paket>`, `journalctl -u <paket>`      |

Der Dienst hält sich an die [Regeln der Familie](../../AGENTS.de.md#betrieb-und-sicherheit): Er läuft als eigener Benutzer, nie als root, ohne weitere Rechte, und kann nur in seinen Datenordner schreiben. Hat ein Admin den Dienst abgeschaltet, bleibt er auch nach einem Update aus.

## Was die App mitbringt

**Eine Datei,** `.github/debian.json`:

```json
{
  "package": "demo-pantry",
  "name": "Demo pantry",
  "prefix": "DEMO_PANTRY",
  "port": 8080,
  "manual": "https://example.org/demo-pantry/manual",
  "files": ["dist", "public", "server", "shared"],
  "start": "server/launch.ts"
}
```

| Feld          | Bedeutung                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `package`     | Name für `apt`, den Benutzer und die Ordner. Er ändert sich nach dem ersten Release nie mehr.                                    |
| `name`        | Name für Menschen.                                                                                                               |
| `prefix`      | Anfang der Einstellungen der App. Der Dienst setzt damit `_PORT`, `_DATA_DIR`, `_VERSION`, `_COMMIT` und `_BUILT`.               |
| `port`        | Port der Seite, ab 1024. Nimm einen, den keine andere App der Familie benutzt, denn auf einem Rechner können mehrere laufen.     |
| `manual`      | Seite, die die Einstellungen erklärt.                                                                                            |
| `files`       | Was die App zum Laufen braucht, auch die gebaute Seite. Die Pakete von npm kommen von selbst dazu, Tests bleiben draußen.        |
| `start`       | Datei, die Node.js startet, dieselbe wie im Image.                                                                               |
| `environment` | Freiwillig: weitere Einstellungen, etwa `{ "DEMO_PANTRY_BACKUP_DIR": "/var/lib/demo-pantry/backups" }`. Nimm vollständige Pfade. |
| `depends`     | Freiwillig: Debian-Pakete, die die App außerdem braucht, etwa `["qpdf"]`. Es muss sie in Debian 13 und in Ubuntu 24.04 geben.    |

Die Beschreibung in einer Zeile kommt aus `description` in der `package.json`.

**Was die App können muss:** Sie hat eine `package-lock.json`, antwortet unter `/api/status` mit `"state": "running"`, sobald sie bereit ist, hebt alles in ihrem Datenordner auf und beendet sich bei `SIGTERM`. Eine App aus dem Starter macht das alles. Pakete von npm werden ohne ihre Installationsskripte installiert, denn was eines davon kompiliert, passt nur zu dem Rechner, auf dem gebaut wurde; Pakete, die für jedes System etwas Fertiges mitbringen, funktionieren.

## Mit jedem Release bauen

Ein Pull Request baut das Paket und probiert es aus. `.github/workflows/debian.yml`:

```yaml
name: Debian package
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, labeled]
    paths:
      - ".github/debian.json"
      - ".github/workflows/debian.yml"
      - "package-lock.json"
      - "server/launch.ts"
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  debian:
    name: Debian
    uses: motom001/basis-app/.github/workflows/debian.yml@<commit> # workflows/v2.2.0
```

Der Release-Workflow ruft denselben mit dem Tag auf. Der Job mit release-please bekommt die Ausgaben, darunter kommt der Job `debian`:

```yaml
jobs:
  release:
    outputs:
      created: ${{ steps.please.outputs.release_created }}
      tag: ${{ steps.please.outputs.tag_name }}
    # … wie bisher
  debian:
    name: Debian
    needs: release
    if: needs.release.outputs.created == 'true'
    uses: motom001/basis-app/.github/workflows/debian.yml@<commit> # workflows/v2.2.0
    with:
      tag: ${{ needs.release.outputs.tag }}
    permissions:
      contents: write
```

Danach liegen die Pakete für amd64 und arm64 am Release. Geht das schief, holt „Re-run failed jobs“ es nach; eine Datei, die schon dort liegt, wird nie ausgetauscht.

Weitere Eingaben: `build` (Vorgabe `npm run build`; die Version steht in `APP_VERSION`), `node-version` (Vorgabe `26`) und `folder`.

## Was die Probe prüft

Kein Paket kommt an ein Release, bevor es auf einem frischen Debian 13 und einem frischen Ubuntu 24.04 ausprobiert wurde:

1. Das Paket des letzten Releases installieren; die App läuft als eigener Benutzer ohne weitere Rechte.
2. Eine Einstellung ändern und auf das neue Paket aktualisieren: Version, Einstellung und Daten stimmen.
3. Den Rechner neu starten: Die App ist wieder da.
4. Den Dienst abschalten und noch einmal installieren: Er bleibt aus.
5. Das Paket entfernen, auch mit seinen Einstellungen (`purge`), und wieder installieren: Die Daten sind noch da.

Solange kein Release ein Paket hat, wird das neue für den ersten Schritt mit einer kleineren Version noch einmal gepackt.

Auf deinem Rechner ausprobieren, mit Docker und einem Node.js 26 von nodejs.org:

```sh
npm ci && npm run build
node ../basis-app/scripts/debian/package.mjs --out /tmp/new
../basis-app/scripts/debian/trial.sh debian-13 /tmp/new/*.deb
```

## Zu den Leuten bringen

1. Trag die App in [basis-app-apt](https://github.com/motom001/basis-app-apt/blob/main/docs/add-an-app.de.md) ein, sobald ihr erstes Release die Pakete hat.
2. Beschreib den Weg im Handbuch, mit der Adresse <https://apt.basis-app.de>.

**Node.js ist Teil des Pakets.** Eine Sicherheitskorrektur in Node.js erreicht die Leute erst mit einem neuen Release der App. Mach dann eines, auch wenn sich sonst nichts geändert hat.
