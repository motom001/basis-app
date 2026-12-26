# ADR 0007: PostgreSQL in einem eigenen Paket

[English](0007-postgres-package.md) · **Deutsch**

- **Status:** angenommen
- **Datum:** 2026-12-26
- **Issue:** #510 (Teil von #275, A8)
- **Ergänzt:** [ADR 0002](0002-workbench-from-ablago.de.md), Abschnitt 6

## Ausgangslage

ADR 0002 hat festgelegt: SQLite ist die Vorgabe, und PostgreSQL bleibt, wo es sich schon lohnt, nämlich in Ablago mit Volltextsuche, mehreren Prozessen und mehreren Servern an einer Datenbank. Offen blieb, wo der Code rund um PostgreSQL liegt. In Ablago ist er über Monate gewachsen, und das meiste davon hat mit Dokumenten nichts zu tun: die Verbindung und ihre Einstellungsdatei, Sperren zwischen Prozessen, eine Gesundheitsprüfung, Migrationen. Jetzt zieht auch Ablagos Sicherung nach basis-app und braucht dort Teile davon.

## Entscheidung

1. **Ein eigenes Paket, `@basis-app/postgres`.** `@basis-app/server` hängt nicht davon ab, und Apps mit SQLite installieren nichts. Der Treiber `postgres` ist eine Peer-Abhängigkeit: Eine App hat genau eine Fassung davon und bestimmt ihre Version.
2. **Der Code zieht um, wie ADR 0002 es sagt:** dieselbe Logik mit ihren Tests, englische Namen.
3. **Kein Protokoll und keine Texte.** Das Paket meldet sich über Rückrufe und kurze Wörter wie `no-database` oder `hanging`. Die App schreibt ihr Protokoll und spricht mit Menschen in ihren eigenen Sprachen.
4. **Eine App behält, was sie hat.** Name und Spalten der Migrationstabelle, die Nummer der Migrationssperre und die Namen der Felder in der Einstellungsdatei sind einstellbar. So übernimmt Ablago das Paket, ohne eine einzige Installation anzufassen.
5. **Tests brauchen ein echtes PostgreSQL.** Auf den Runnern starten sie selbst eines. Fehlt es in der CI, ist das ein Fehler, nie ein übersprungener Test.

In Ablago bleiben: seine Tabellen und Migrationen, Mandanten, die Erweiterungen der Suche, die Umgebungsvariablen und die Messung der eigenen Datenbankzugriffe.

## Folgen

- Eine App, der SQLite zu klein wird, findet Ablagos Erfahrungen fertig vor: ein Pool, der sich nicht selbst blockieren kann, „hängt“ getrennt von „abgewiesen“, kein Start auf der Datenbank einer neueren Version.
- Zwei Speichertechniken in der Familie heißen zweimal Tests. Deshalb bleibt das Paket klein: kein Baukasten für Abfragen, keine gemeinsame Schicht über beiden.
- Ein neues Paket braucht für seine erste Veröffentlichung ein Token (`docs/guides/ci.de.md`, „Releases“).

## Noch nicht

- Ein `Store` von `@basis-app/server` auf PostgreSQL. Er kommt, wenn Ablagos Konten umziehen.
- Der Umzug einer App von SQLite nach PostgreSQL oder zurück.
