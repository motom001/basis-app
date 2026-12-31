# Architekturentscheidungen (ADR)

[English](README.md) · **Deutsch**

Warum basis-app so gebaut ist, wie sie gebaut ist. Jede Seite zeigt das Zielbild, was heute gilt und die Gründe, mit einer Grafik. Verworfenes steht dort, wo es das Warum erklärt.

| Entscheidung                                                                | Was sie erklärt                                                                                                       |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| [0001 Technik von @basis-app/server](0001-server-technology.de.md)          | Warum Anmeldung, Berechtigungen und Protokoll in jede App passen: Web-Standards, eine SQLite-Datei, sichere Vorgaben. |
| [0002 Gemeinsame Pakete statt Kopien](0002-workbench-from-ablago.de.md)     | Warum Gemeinsames in Paketen lebt, wie sie geschnitten sind und wie eine App hineinreicht, was ihr eigen ist.         |
| [0003 Regeln, die sich selbst erklären](0003-rights-from-rules.de.md)       | Warum Rechte mit Bedingungen Regeln von oben nach unten sind und warum der Probelauf dieselbe Funktion ist.           |
| [0004 Ein Paket, mehrere Verbindungen](0004-package-instances.de.md)        | Warum ein Paket einmal installiert wird und sich oft verbindet und ein KI-Assistent trotzdem ein Werkzeug sieht.      |
| [0005 Ein Werkzeug, jeder Weg dorthin](0005-rest-api-from-tools.de.md)      | Warum MCP, REST-API und Werkbank dieselben Werkzeuge mit denselben Berechtigungen anbieten.                           |
| [0006 Eine Tabelle für alle Berechtigungen](0006-one-table-of-rights.de.md) | Warum eine Tabelle sagt, was ein KI-Assistent darf, und warum sich nichts von selbst öffnet.                          |
| [0007 PostgreSQL nur für die, die es brauchen](0007-postgres-package.de.md) | Wann SQLite reicht, wann sich PostgreSQL lohnt und warum es ein eigenes Paket ist.                                    |

So passen sie zusammen: Pakete statt Kopien (0002) sind der Boden, der Server (0001) trägt Anmeldung und Speicher, mit PostgreSQL, wo es nötig ist (0007). Installierte Pakete verbinden sich mit Geräten (0004), ihre Werkzeuge stehen Assistenten und Skripten offen (0005), und die Tabelle der Berechtigungen entscheidet, was jeder davon darf (0006). Regeln (0003) sind für Rechte mit Bedingungen.

## Eine Entscheidung schreiben oder ändern

- **Die Seite beschreibt heute.** Ändert sich etwas, ändere die Seite. Der Weg dorthin steht in der Geschichte der Datei, nicht im Text: keine Daten, keine Issue-Nummern, kein „bisher“.
- **Für eine neue** nimm die nächste freie Nummer: `NNNN-kurzes-thema.md` (englisch) und `NNNN-kurzes-thema.de.md`, eine Zeile in der Tabelle oben in beiden Sprachen und die Seite in `website/handbook/contents.mjs`.
- **Die Überschriften:** Zielbild, Entscheidungen (nummeriert, jede mit ihrem **Warum**), Was daraus folgt; Was verworfen wurde, wenn es hilft.
- **Die Nummern der Entscheidungen bleiben,** weil Code auf sie zeigt. Eine Seite, die nicht mehr gilt, wird in die gültige eingearbeitet; ihre Adresse bleibt und führt dorthin.
- **Die Grafik** steht in `scripts/adr-pictures.mjs`; `node scripts/adr-pictures.mjs` zeichnet sie in beiden Sprachen.
