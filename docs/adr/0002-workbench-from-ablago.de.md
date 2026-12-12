# ADR 0002: Werkbank und Pakete kommen aus Ablago

[English](0002-workbench-from-ablago.md) · **Deutsch**

- **Stand:** angenommen
- **Datum:** 12.12.2026
- **Meilenstein:** „workbench: the standard from Ablago“
- **Issue:** #49

## Ausgangslage

Die Werkbank von Ablago ist der vollständigste Verwaltungsbereich der Familie: Übersicht mit Hinweisen, Paketverwaltung mit signierten Katalogen und einem Paket-Läufer für WebAssembly, Rundgänge und Tipps aus Paketen, Sprachen, Region, Designs, Systemzustand, Versionen und Bestandteile, Protokoll, Wartungsmodus, eine Werkbank, die jede verwaltende Person anpasst, und unten „Projekt unterstützen“ und das Handbuch. Sie ist seit Monaten im Einsatz und geprüft. DomusVox, laserlog und CustosHome brauchen dasselbe und sollen gleich aussehen und sich gleich verhalten.

Für jede App neu bauen kostet Zeit und läuft auseinander. Deshalb ist Ablago die Vorlage: Die allgemeinen Teile ziehen in Pakete von basis-app, und die Apps (auch Ablago) nehmen sie als Abhängigkeit zurück. Code zieht in das gemeinsame Paket; von App zu App wird nie kopiert.

Dieses Repository **liest** Ablago nur (`motom001/dms`, `motom001/dms-registry`). Änderungen in Ablago, auch der Umstieg auf die Pakete, machen Ablagos eigene Betreuer, sobald eine Paketversion erschienen ist.

## Entscheidungen

### 1. Code umziehen, nicht neu bauen

Für jeden Teil unten ist der Quellcode von Ablago der Ausgangspunkt. Umziehen heißt:

1. Die Dateien aus der Tabelle mit ihren Tests übernehmen.
2. Bezeichner und Dateien ins Englische umbenennen (Regel der Familie), die Logik bleibt. Deutsche Texte der Oberfläche ziehen wörtlich ins deutsche Wörterbuch, englische ins englische.
3. Jeden Griff in Ablagos Kern (`kern`, `dienst`, `einstellungen`, `protokoll`, `t()`, Rechteprüfung, Datenbank) durch einen kleinen **Anschluss** ersetzen, den die App übergibt (Abschnitt 3).
4. Weglassen, was nur Ablago hat (Abschnitt 5), und einen Erweiterungspunkt vorsehen, über den Ablago es wieder einsteckt.

Ablago und basis-app stehen beide unter Apache-2.0 vom selben Autor; jede übernommene Datei trägt bis zum Abschluss des Umzugs im Kopf die Zeile „From Ablago (motom001/dms), path …“.

### 2. Drei Pakete

| Paket                  | Was drin ist                                                                                                                                                                                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@basis-app/workbench` | Die Werkbank im Browser (React-API, Preact über `preact/compat`) und ihre JSON-Routen auf dem Server (`@basis-app/workbench/server`, Web `Request` → `Response` wie in ADR 0001): Rahmen, Übersicht, Anpassen, Fußzeile, Region, Sprachen, Designs, Systemzustand, Versionen, Protokoll |
| `@basis-app/packages`  | Paketverwaltung auf dem Server: Kataloge und Signaturen, Herausgeber, Installieren, Aktualisieren, Entfernen, Suche nach neuen Versionen, Sammeldatei; der Paket-Läufer für WebAssembly; Inhaltsarten (Rundgänge, Tipps, Sprache, Region); Werkzeuge für Paketkataloge                  |
| `@basis-app/server`    | Konten, Anmeldeschutz, Notfallzugang, OAuth, Rechte, Protokoll wer was tat (Meilenstein 1); Sicherung, Papierkorb, E-Mail und Adresse, Wartungsmodus, Verschlüsselung und Notfallblatt, Systemkonten (Meilenstein „server: operations“)                                                 |

Die Paketverwaltung ist ein eigenes Paket, weil auch eine App ohne Werkbank (ein Hub, ein Kommandozeilenwerkzeug) Pakete installieren kann und weil der Läufer der heikelste Code hier ist. Ihre Seiten liegen in `@basis-app/workbench`.

### 3. Anschlüsse statt Ablagos Kern

Jeder Server-Teil bekommt von der App, was er braucht, und nicht mehr:

| Anschluss  | Wozu                                                                                                                    | Vorgabe                               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `Store`    | Einstellungen, Paketstand, Anpassungen an Rundgängen und Tipps, gemeldete Fehler; dieselbe Schnittstelle wie ADR 0001   | SQLite über `node:sqlite`             |
| `Logger`   | Stufen, Module, wer es war (aus dem Anfragekontext), Ringpuffer für die Live-Ansicht                                    | aus `@basis-app/server`               |
| `Texts`    | `t(schlüssel, werte)` in der Sprache des Kontos, Rückfall Englisch, dann Deutsch                                        | Wörterbücher des Pakets               |
| `Rights`   | „darf dieses Konto Bereich X sehen oder ändern?“                                                                        | `authorize()` aus `@basis-app/server` |
| `AppInfo`  | Name, Version, Repository, Handbuch-Adresse, Unterstützen-Adresse, Katalog-Adresse, öffentlicher Schlüssel des Katalogs | keine, die App muss sie setzen        |
| `Areas`    | eigene Bereiche der App in der Werkbank und eigene Karten der Übersicht                                                 | keine                                 |
| `Contents` | eigene Inhaltsarten der App in Paketen (Ablago: Mappentypen, Ansichten, Nummernkreise, Automatisierungen)               | keine                                 |

### 4. Zuordnung: was wohin zieht

Die Tabelle mit allen Quellpfaden steht in der [englischen Fassung](0002-workbench-from-ablago.md#4-map-what-moves-where); sie ist für die Umsetzung gedacht. Kurz:

- **`@basis-app/workbench`:** Rahmen mit Gruppen, Bereichen, Zahlen, Suche und Handy-Schritten; Übersicht mit Hinweisen und Neu laden; Werkbank anpassen; Projekt unterstützen und Handbuch; Region; Sprachen; Designs; Systemzustand; Externe Dienste; Versionen und Bestandteile; Protokoll-Ansicht; Gemeldete Fehler und Fehler melden mit vorausgefülltem GitHub-Issue (#77); Mein Konto (#75); Entwicklermodus mit Zeitmessung (#76); die Seiten der Paketverwaltung.
- **`@basis-app/packages`:** Kataloge, Signatur und Herausgeber; Installieren, Aktualisieren und Entfernen mit Vorschau; Nach neuen Versionen suchen und Alle aktualisieren; Sammeldatei; Paket-Läufer; Werkzeuge der Kataloge (aus `motom001/dms-registry`); Rundgänge, Tipps, Sprach- und Regionspakete als Inhaltsarten.
- **`@basis-app/server`:** Wartungsmodus (#36), Sicherung (#33), Papierkorb (#34), E-Mail und Adresse (#35), Anmeldeschutz (#17), zweiter Faktor, Passkeys und Anbieter (#16, #44, #39), Notfallzugang (#18), Verschlüsselung mit Notfallblatt (#71), Konten und Systemkonten (#72).

### 5. Was in Ablago bleibt

Mappentypen, Ansichten, Nummernkreise, Automatisierungen und ihre Vorlagen, Beispiel-Ablage, Stempel, Postfächer, Eingangsordner, WebDAV, Texterkennung, Datenschutz-Auskünfte und Löschkonzept, Archivmodus, KI-Kosten und Budget. Ablago steckt seine Paketinhalte über den Anschluss `Contents` und seine Bereiche über `Areas` wieder ein. KI-Kosten fehlen mit Absicht: In den anderen Apps ruft die KI die App auf (MCP), die App sieht die Kosten also nicht.

### 6. Speicher: SQLite als Vorgabe, PostgreSQL wo es schon läuft, Dateien für die eigenen Daten der App

Das beantwortet „Brauchen wir für alle Apps eine Datenbank?“:

- **Keinen Datenbankserver.** Werkbank und Paketverwaltung halten wenig: Einstellungen, installierte Pakete und ihre Versionen, Anpassungen an Rundgängen und Tipps, gemeldete Fehler, Messwerte. Auslastung und Protokoll bleiben im Arbeitsspeicher (wie in Ablago: 60 Minuten Auslastung, 24 Stunden oder 10.000 Protokollzeilen).
- **SQLite** über das eingebaute `node:sqlite` ist die Vorgabe, hinter derselben `Store`-Schnittstelle wie in ADR 0001: eine Datei im Datenordner, nichts extra zu betreiben, atomar, und eine Sicherung ist eine Kopie. Für einen Haushalt oder ein kleines Büro reicht das reichlich.
- **PostgreSQL** bleibt, wo es schon läuft und sich lohnt: in Ablago (JSON-Indizes, deutsche Volltextsuche, mehrere Prozesse und Server). Ablago übergibt dafür einen PostgreSQL-Store hinter derselben Schnittstelle.
- **Dateien** bleiben für das, was eine App als eigene Dokumente hält (das Hausmodell von DomusVox als IFCX-Folien). Für Einstellungen und Paketstand nehmen wir keine reinen JSON-Dateien: Sie können kein atomares „nur einmal“ und kein sicheres gleichzeitiges Schreiben.
- „Lange Datenbankzugriffe“ im Systemzustand erscheinen, wenn der Store sie messen kann (SQLite: Zeitmessung um jeden Zugriff; PostgreSQL: `pg_stat_statements` wie in Ablago), sonst nicht.

### 7. Reihenfolge

1. Rahmen, Übersicht, Anpassen, Fußzeile: die sichtbare Hülle, die jede App zuerst zeigt.
2. Region, Sprachen, Designs: Einstellungen, die jede App braucht und die noch keine Paketverwaltung brauchen (Deutsch und Englisch eingebaut, deutsche Feiertage eingebaut).
3. Paketverwaltung, Läufer, Werkzeuge der Kataloge, danach Rundgänge, Tipps, Sprach- und Regionspakete als Inhaltsarten.
4. Systemzustand, Externe Dienste, Versionen und Bestandteile, Protokoll-Ansicht, Gemeldete Fehler.
5. CustosHome nutzt die Werkbank als Erstes; DomusVox und laserlog folgen; Ablago steigt über seine eigenen Betreuer um.

## Folgen

- Eine Werkbank für alle Apps: dieselben Gruppen, dieselbe Übersicht, dieselben Seiten, dieselben Texte auf Deutsch und Englisch.
- Ablagos Code zieht um, statt neu geschrieben zu werden; die Monate an Prüfung kommen mit. Hauptarbeit sind die englischen Namen und die Anschlüsse.
- Alle Paketkataloge der Familie (Ablago, DomusVox, CustosHome) nutzen dieselben Werkzeuge, dasselbe Schema, dieselbe Signatur und dieselbe Schnittstelle des Läufers; app-eigene Inhaltsarten bleiben bei der App.
- Ablago läuft unverändert weiter, bis seine Betreuer auf eine Paketversion umsteigen.
