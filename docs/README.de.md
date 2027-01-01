# Dokumentation von basis-app

[English](README.md) · **Deutsch**

Alles, was über basis-app geschrieben ist, in Kurzform, damit du schnell die richtige Seite findest. Jede Seite gibt es auf Englisch und Deutsch (`*.de.md`). Ihre eigene API erklären die Pakete in ihren READMEs unter [`packages/`](../packages); die [Vorführung](../examples/showcase/README.de.md) und die [Demo](../examples/demo/README.de.md) zeigen sie in Betrieb.

## Ordner

| Ordner                                     | Was drin steckt                                                                                                    | Lies es, wenn                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [`adr/`](adr/README.de.md)                 | Architekturentscheidungen: warum Server, Werkbank, Rechte, Verbindungen und REST-API so aussehen, wie sie aussehen | du wissen willst, warum etwas so gebaut ist                               |
| [`guides/`](guides/README.de.md)           | Anleitungen für Entwickler: eine App bauen, den Server einbauen, CI, Lizenzen, Startseite und Status               | du eine App der Familie baust oder pflegst                                |
| [`manual/`](manual/README.de.md)           | Das Handbuch für die Menschen einer App: Sicherung, Verschlüsselung, Anmeldung, Wartung, Papierkorb …              | du nachschlägst, wie sich eine Funktion verhält, oder Hilfetext schreibst |
| [`screenshots/`](screenshots/README.de.md) | Bilder für READMEs, Anleitungen und Pull Requests, gemacht mit Demodaten                                           | du ein Bild brauchst oder eines ersetzt                                   |

## Seiten auf oberster Ebene

| Seite                                               | Kurz gesagt                                                                                                                                                                                                            |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Wörterbuch](glossary.de.md)                        | Ein Wort pro Sache für alle Apps, deutsch und englisch, mit Bedeutung und wie geläufig es ist. Geschrieben aus [`glossary.yml`](glossary.yml) von `node scripts/glossary.mjs`; ändere die YAML-Datei, nicht die Seite. |
| [Personas](personas.de.md)                          | Von wem jedes Issue ausgeht: Dana (App-Entwicklerin), Sam (Admin einer App), Lea (eine Person mit Konto), der KI-Assistent, Mo (Betreuer von basis-app). Jede hat ein Label `persona:`.                                |
| [Neues Repository](new-repository.de.md)            | Checkliste, um ein neues Repository der Familie einzurichten: anlegen, erster Commit, Einstellungen, `main` schützen, Sicherheit, Actions, Workflows und Labels, prüfen.                                               |
| [Bedingungen für Beiträge](contributor-terms.de.md) | Was du beim ersten Pull Request einmalig bestätigst: Apache-Lizenz 2.0 und Developer Certificate of Origin.                                                                                                            |

## Wo anfangen

- **Neu bei basis-app:** das [README](../README.de.md), dann [Eine App auf basis-app bauen](guides/build-an-app.de.md).
- **Konten und KI-Connector einbauen:** [`@basis-app/server` einbauen](guides/server.de.md), dann [ADR 0001](adr/0001-server-technology.de.md).
- **Ein Issue schreiben:** [Personas](personas.de.md) und [Wörterbuch](glossary.de.md).
- **Eine Frage von jemandem, der eine App benutzt:** das [Handbuch](manual/README.de.md).

Die Regeln für alle Repositories der Familie stehen in [`AGENTS.md`](../AGENTS.de.md).
