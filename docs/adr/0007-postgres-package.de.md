# ADR 0007: PostgreSQL nur für die, die es brauchen

[English](0007-postgres-package.md) · **Deutsch**

SQLite kommt mit `@basis-app/server` und reicht den meisten Apps. Eine App, die einen Datenbankserver braucht, nimmt `@basis-app/postgres` dazu.

![Die meisten Apps: Serverpaket und eine Datei. Eine App wie Ablago nimmt das Paket postgres und einen PostgreSQL-Server dazu](pictures/0007.de.svg)

## Zielbild

- **Eine kleine App bleibt klein.** Wer eine App für einen Haushalt betreibt, startet einen Container und sichert einen Ordner.
- **Eine große App findet Erfahrung vor.** Was mit einem Datenbankserver schiefgeht, ist einmal gelöst.

## Wann was

| SQLite reicht                         | PostgreSQL lohnt sich                                      |
| ------------------------------------- | ---------------------------------------------------------- |
| ein Rechner, eine App                 | mehrere Prozesse oder Rechner auf denselben Daten          |
| ein Haushalt, ein kleines Büro        | Volltextsuche über viele Dokumente, besondere Indizes      |
| niemand will eine Datenbank betreiben | ein PostgreSQL ist schon da, und jemand kümmert sich darum |

## Entscheidungen

### 1. Ein eigenes Paket

`@basis-app/server` kennt es nicht, und eine App mit SQLite installiert nichts davon. Die Version des Treibers `postgres` wählt die App selbst.

**Warum:** Was nicht installiert ist, braucht keine Aktualisierung und hat keine Sicherheitslücke. Und eine App hat nie zwei Fassungen des Treibers.

### 2. Keine Schicht über beiden Datenbanken

Das Paket bringt keine eigene Abfragesprache mit und versteckt nicht, welche Datenbank dahintersteckt.

**Warum:** So eine Schicht ließe nur zu, was beide können, und eine App nimmt PostgreSQL gerade wegen des Rests. So bleibt das Paket überschaubar.

### 3. Das Paket meldet, die App spricht

Es sagt kurze Wörter wie `no-database` oder `hanging`, schreibt kein Protokoll und hat keine Texte für Menschen.

**Warum:** Jede App hat ihre eigenen Sprachen und ihr eigenes Protokoll. Das Wort genügt, um etwas Hilfreiches zu sagen.

### 4. Eine App behält ihre Tabellen und Dateien

Name der Migrationstabelle, Sperre und Felder der Einstellungsdatei lassen sich angeben.

**Warum:** Ablago läuft an vielen Orten. Keine Installation soll von Hand umgestellt werden müssen.

### 5. Tests gegen ein echtes PostgreSQL

Die Tests starten eines. Fehlt es in der CI, ist das ein Fehler und kein übersprungener Test.

**Warum:** Sperren, abgerissene Verbindungen und volle Pools lassen sich nicht nachstellen. Ein still übersprungener Test sähe aus wie ein bestandener.

## Was daraus folgt

- Konten und Berechtigungen von `@basis-app/server` bleiben auch in einer App mit PostgreSQL in ihrer SQLite-Datei oder in den eigenen Tabellen der App.
- Ein Werkzeug, das eine App von der einen auf die andere umzieht, gibt es nicht. Wähle also früh, nach der Tabelle oben.
