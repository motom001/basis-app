# ADR 0006: Eine Tabelle für alle Rechte: Anlegen, Lesen, Ändern, Löschen, Ausführen

[English](0006-one-table-of-rights.md) · **Deutsch**

- **Status:** angenommen; der Server-Teil ist gebaut
- **Datum:** 2026-12-26
- **Issue:** #481
- **Ersetzt:** [ADR 0003](0003-rights-from-rules.de.md) für verbundene Apps. Deren Regeln werden noch einmal gelesen, um sie zu übernehmen.

## Ausgangslage

Zwei Seiten entschieden gemeinsam, was eine verbundene App darf: die Leseregeln aus ADR 0003 (sieht sie ein Werkzeug) und die Stufen aus #197 (darf sie etwas ändern). Thomas konnte beides in CustosHome nicht auseinanderhalten: Die Übersicht zählte schreibende Werkzeuge als Leserechte, und `+R` stand an Werkzeugen, die die Stufe ablehnte. Er möchte eine Tabelle, einen Klick, der sofort gilt, und keine Regeln, die man von Hand pflegt.

## Entscheidung

### 1. Fünf Rechte je Zeile

**C** Anlegen, **R** Lesen, **U** Ändern, **D** Löschen, **X** Ausführen (schalten, starten, neu starten). Jedes ist `no`, `ask` (erlaubt, jeder Aufruf wird vorher bestätigt) oder `yes`. Beim Lesen wird nie gefragt.

Ein Werkzeug sagt, welche Rechte ein Aufruf braucht (`rights`), und ein Aufruf braucht alle davon. Ein lesendes Werkzeug braucht R. Ein schreibendes, das nichts sagt, braucht C, U, D und X, weil niemand wissen kann, was es davon nutzt. Das ist die sichere Seite, und die Werkzeuge von heute laufen weiter.

### 2. Die nächste Zeile entscheidet, Recht für Recht

Eine Zeile einer Spalte setzt einige der fünf; was sie auslässt, kommt von der Gruppe darüber. Ein Recht an einer Gruppe gilt für alles darunter: Zeilen darunter verlieren, was sie für dieses Recht gesetzt hatten. Die Stufen aus #197 bleiben als Kurzform für alle fünf, für Personen, Rollen und die Vorgaben von Werkzeugen.

Ein für KI-Assistenten gesperrtes Werkzeug (#344) öffnet sich nur in seiner eigenen Zeile. Ein Klick auf seine Gruppe öffnet es nicht, schließt es aber.

### 3. Gilt sofort und lässt sich genau zurücknehmen

Gespeichert wird nicht extra. `setGrant` ändert eine Zeile und merkt sich die berührten Zeilen vorher und nachher, für die letzten 50 Änderungen. `undo` stellt genau diese Zeilen wieder her. Hat eine spätere Änderung eine davon berührt, wird das Zurücknehmen abgelehnt, statt zu raten.

Mehr zu erlauben braucht eine frische Anmeldung, auch beim Zurücknehmen. Entziehen braucht keine.

### 4. Neue Apps beginnen mit einer Kopie

Eine App beginnt mit einer Kopie der Spalte für neue, angelegt bei ihrer ersten Nutzung, und steht ab dann für sich. Vorher folgte sie dieser Spalte, sodass ein Klick für neue Apps still auch alte traf. Neue API-Schlüssel haben ebenfalls so eine Spalte.

### 5. Die Übernahme

`moveToTable` läuft beim Start oder mit dem ersten Klick. Für jede App, jeden Schlüssel und die neuen ermittelt es aus Regeln, Stufen und Sperren, was je Zeile gilt, und schreibt die wenigsten Zeilen, die dasselbe sagen. Vor dem Schreiben vergleicht es alt und neu für jedes Werkzeug; ein Unterschied bricht ab. Danach sind die Regeln weg, und der alte Stand bleibt lesbar (`GET /api/rights/before`).

### 6. Die Seite zeigt, was gilt

`GET /api/rights` antwortet für jedes Werkzeug und jede Spalte mit dem, was am Ende gilt. Eingerechnet sind die Person hinter der App, die Zustimmung bei der Anmeldung und die Sperre. Die Seite rechnet nichts selbst und kann dem Server deshalb nicht widersprechen.

## Folgen

- Eine Stelle beantwortet „was darf Claude hier“, und ein Klick dort genügt.
- Was eine Tabelle nicht sagen kann, fällt weg: „alle außer Claude“ als eine lebende Regel, Namen und Reihenfolge von Regeln und der Testlauf, der sie erklärte. Das Ergebnis bleibt; eine spätere Änderung braucht einen Klick je Spalte.
- Bedingungen wie Uhrzeit oder Anwesenheit, die ADR 0003 für später vorsah, haben in der Tabelle keinen Platz. Kommen sie, dann daneben.
- Ein Werkzeug, das mit einer neuen Version eines Pakets kommt, erbt wie bisher von seiner Gruppe. Mit `yes` an der Gruppe darf es ohne Rückfrage handeln.

## Noch nicht

- **Werkzeuge mit mehreren Aktionen.** Ein Werkzeug legt oft an, ändert und löscht (`automations.change`). Um das zu trennen, muss ein Paket sagen, welches Recht jede Aktion braucht, und der Server muss es je Aufruf prüfen. Das Manifest wird im Paketläufer gelesen, an dem gerade anderswo gearbeitet wird.
