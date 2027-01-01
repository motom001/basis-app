# basis-app

[English](README.md) · **Deutsch**

[![Lizenz](https://img.shields.io/badge/Lizenz-Apache--2.0-blue)](LICENSE)
[![Projekt unterstützen](https://img.shields.io/badge/Unterst%C3%BCtzen-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)

Die gemeinsame Grundlage von [Ablago](https://github.com/motom001/dms), [CustosHome](https://github.com/motom001/custoshome), [DomusArca](https://github.com/motom001/domusarca), [DomusPagina](https://github.com/motom001/domuspagina), [DomusVigil](https://github.com/motom001/domusvigil) und [DomusVox](https://github.com/motom001/domusvox): Bausteine, Anmeldung und Konten, die Werkbank und die Paketverwaltung, einmal gebaut und in jeder App genutzt. Auch [laserlog](https://github.com/motom001/laserlog) gehört zur Familie, nutzt aber noch kein Paket.

Bilder, die Apps und das Handbuch: **[basis-app.de](https://basis-app.de/)**. Hier ist der technische Teil.

## Warum

Jede App hat dieselben Dinge für sich gelöst: verschiebbare Spalten, Knöpfe, Farben, Designs, Rundgänge, Sicherung, Anmeldung. Eine Fehlerbehebung in einer App kam bei den anderen nicht an. Hier gibt es jedes Teil nur einmal, als Paket. Eine App holt die neue Version, und die Korrektur ist da.

Das ist kein Template-Repository. Nichts wird kopiert; jede App hängt von den Paketen ab und bekommt Neuerungen über neue Versionen.

## Anschauen, dann darauf bauen

- **Vorführung:** eine App auf basis-app, die ganz in deinem Browser läuft, mit ausgedachten Daten: <https://basis-app.de/showcase/>. Als Docker-Image mit echter Anmeldung und Benutzern: `docker run --rm -p 8080:8080 -v showcase-data:/data ghcr.io/motom001/basis-app-showcase:next`. Mehr in [`examples/showcase`](examples/showcase/README.de.md).
- **Die Familie auf einen Blick:** welche Apps auf basis-app stehen und wie alles zusammenhängt: <https://basis-app.de/>. Entsteht aus [`website/`](website/README.de.md).
- **Handbuch:** [Eine App auf basis-app bauen](docs/guides/build-an-app.de.md), Schritt für Schritt von einer leeren App zur Werkbank, eigenen Bereichen und den Standardbereichen.
- **Alle Dokumente im Überblick:** [`docs/`](docs/README.de.md), mit einer kurzen Übersicht je Ordner (Entscheidungen, Anleitungen, Handbuch, Bildschirmfotos).
- **Mit Konten und KI-Konnektor:** die [Demo-Vorratskammer](examples/demo/README.de.md), auch als Docker-Image.

## Pakete

| Paket                  | Was es ist                                                                                                                        | Stand              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `@basis-app/ui`        | Gestaltungswerte, Designs, Bausteine, die dreispaltige Ansicht                                                                    | auf npm            |
| `@basis-app/workbench` | Übersicht, Bereiche ein- und ausblenden, Paketverwaltung, Rundgänge, Tipps, Region, Sprache                                       | auf npm            |
| `@basis-app/packages`  | Paketverwaltung, signierte Kataloge, Paket-Läufer für WebAssembly, Werkzeuge für Kataloge                                         | auf npm            |
| `@basis-app/server`    | Konten, Anmeldeschutz, Notfallzugang, Sicherung, Papierkorb, E-Mail, Protokoll, Wartungsmodus                                     | auf npm            |
| `@basis-app/rules`     | Berechtigungen aus Regeln: Standard, Regeln von oben nach unten und Testlauf ([ADR 0003](docs/adr/0003-rights-from-rules.de.md))  | auf npm            |
| `@basis-app/postgres`  | Für Apps, die einen Datenbankserver brauchen: Verbindung, Sperren, Migrationen ([ADR 0007](docs/adr/0007-postgres-package.de.md)) | auf npm            |
| `@basis-app/licenses`  | Lizenzregel, Begründungen für die gemeinsame Grundlage, Hinweise einer App und die Prüfung ihres Images                           | noch nicht auf npm |
| `@basis-app/create`    | Startet eine neue App mit einem Befehl: Server, Anmeldung, Werkbank, Tests, CI, Logo                                              | auf npm            |
| `@basis-app/tooling`   | Gemeinsame Konfiguration: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser, gitleaks                                | auf npm            |

Neue Versionen kommen in drei Kanälen: `next`, `beta` und `latest` ([Releases](AGENTS.de.md#releases)). Welche App welches Paket nutzt, steht auf [basis-app.de](https://basis-app.de/).

Die Bausteine sind gegen die React-Schnittstelle geschrieben. Preact-Apps (DomusVox) nutzen sie über `preact/compat`.

## Regeln

- Code und Doku auf Englisch, Deutsch ist die erste weitere Sprache jedes Textes.
- Niemals personenbezogene Daten: Beispiele nutzen erfundene Daten.
- Apache License 2.0.
- Jedes Issue geht von einer [Persona](docs/personas.de.md) aus; die Labels stehen als Code in `.github/labels.yml`.
- Ein neues Repository der Familie wird mit der [Checkliste für ein neues Repository](docs/new-repository.de.md) eingerichtet.

## Lizenz

[Apache-2.0](LICENSE)
