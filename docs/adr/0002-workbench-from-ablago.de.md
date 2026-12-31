# ADR 0002: Gemeinsame Pakete statt Kopien

[English](0002-workbench-from-ablago.md) · **Deutsch**

Was mehr als eine App braucht, lebt in einem Paket von basis-app. Eine App nimmt es als Abhängigkeit und reicht hinein, was ihr eigen ist.

![Die Apps stehen auf Ports, die Ports auf den Paketen workbench, packages und server](pictures/0002.de.svg)

## Zielbild

- **Wer eine App kennt, kennt die nächste.** Übersicht, Hinweise, Pakete, Designs und Protokoll sehen überall gleich aus und funktionieren gleich.
- **Einmal reparieren.** Ein behobener Fehler erreicht jede App mit einer neuen Version.
- **Eine App bleibt sie selbst.** Dokumente in Ablago, Geräte in CustosHome, das Hausmodell in DomusVox: Davon weiß kein Paket.

## Entscheidungen

### 1. Code umziehen, nie kopieren

Ein Teil, den eine zweite App braucht, zieht mit seinen Tests aus der App in ein Paket, und die App nimmt ihn von dort zurück. Viele Teile stammen aus Ablago, weil sie sich dort im Alltag bewährt haben.

**Warum:** Kopien laufen binnen Wochen auseinander, und eine Sicherheitslücke müsste in jeder gefunden und geschlossen werden. Neu bauen hieße, die Erfahrung wegzuwerfen, die in erprobtem Code steckt.

### 2. Drei Pakete mit je einer Aufgabe

| Paket                  | Seine Aufgabe                                                                                                | Warum eigenständig                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `@basis-app/workbench` | Die Seiten der Werkbank und die Antworten, die sie brauchen                                                  | Eine App ohne Verwaltung installiert es nicht                                               |
| `@basis-app/packages`  | Kataloge, Signaturen, Installieren und Aktualisieren, der Läufer für Paketcode, die Werkzeuge für Registries | Der Läufer ist der Teil, der Angriffen am ehesten ausgesetzt ist; so bleibt er überschaubar |
| `@basis-app/server`    | Konten, Berechtigungen, OAuth, Protokoll, Sicherung, Wartung                                                 | Eine App kann es mit eigenen Seiten nutzen ([ADR 0001](0001-server-technology.de.md))       |

Farben und Bedienelemente stecken in `@basis-app/ui`, auf dem die Werkbank steht.

### 3. Ports: Das Paket fragt, die App antwortet

Ein Serverteil bekommt über kleine Schnittstellen, was er braucht, und greift nach nichts anderem:

| Port       | Die Frage dahinter                                         | Wenn die App nichts sagt                      |
| ---------- | ---------------------------------------------------------- | --------------------------------------------- |
| `Store`    | Wo hebe ich das auf?                                       | eine SQLite-Datei                             |
| `Logger`   | Wohin melde ich, was ich tue?                              | der Logger von `@basis-app/server`            |
| `Texts`    | Wie sage ich das in der Sprache der Person?                | die deutschen und englischen Texte des Pakets |
| `Rights`   | Darf dieses Konto den Bereich sehen oder ändern?           | `authorize()` von `@basis-app/server`         |
| `AppInfo`  | Wie heißt die App, wo sind Handbuch und Katalog?           | nichts: Das muss die App sagen                |
| `Areas`    | Welche Bereiche bringt die App in die Werkbank ein?        | keine                                         |
| `Contents` | Welche Arten von Inhalt kann ein Paket dieser App bringen? | nur die eingebauten Arten                     |

**Warum:** Das Paket bleibt frei vom Innenleben einer App, und ein Test setzt für jeden Port etwas Einfaches ein. Eine App mit eigener Datenbank oder eigener Anmeldung muss sie nicht aufgeben.

### 4. Das Besondere bleibt in der App

Mappentypen, Postfächer und Texterkennung bleiben in Ablago, Geräte in CustosHome. Über `Areas` und `Contents` kommen sie in die gemeinsamen Seiten zurück.

**Warum:** Ein Paket, das jede App kennt, wird für alle schwer. Die Regel: Umgezogen wird nur, was eine zweite App wirklich braucht.

### 5. Eine Werkzeugkette für Kataloge

Jeder Paketkatalog nutzt dieselbe Form, Signatur, Prüfung und denselben Läufer, egal, für welche App er ist.

**Warum:** Wer für eine App ein Paket geschrieben hat, kann das auch für die nächste, und die Prüfung einer Signatur gibt es genau einmal.

### 6. Speicher: zuerst eine Datei, ein Datenbankserver nur, wo er sich lohnt

SQLite ist die Vorgabe für alles, was die Pakete aufheben. PostgreSQL bleibt, wo eine App es ohnehin nutzt ([ADR 0007](0007-postgres-package.de.md)). Dateien bleiben für das, was eine App als eigene Dokumente führt, etwa das Hausmodell. Auslastung und Protokollzeilen der letzten Stunden bleiben im Arbeitsspeicher.

**Warum:** Eine App für einen Haushalt soll keinen zweiten Container brauchen. Einstellungen in einfachen JSON-Dateien bleiben draußen, weil zwei gleichzeitige Schreiber etwas verlieren könnten.

## Was daraus folgt

- Eine Änderung an einem Paket muss zu jeder App passen. Deshalb wird sie zuerst in der [Vorführung](../../examples/showcase/README.de.md) ausprobiert.
- Etwas Neues für alle braucht einen Moment des Nachdenkens: Paket oder App? Im Zweifel beginnt es in der App und zieht um, wenn die zweite danach fragt.
