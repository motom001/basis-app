# ADR 0006: Eine Tabelle für alle Rechte: Anlegen, Lesen, Ändern, Löschen, Ausführen

[English](0006-one-table-of-rights.md) · **Deutsch**

- **Status:** angenommen
- **Datum:** 2026-12-26
- **Issue:** #481
- **Ersetzt:** [ADR 0003](0003-rights-from-rules.de.md) für verbundene Apps. Deren Regeln werden noch einmal gelesen, um sie zu übernehmen.

## Ausgangslage

Zwei Seiten entschieden gemeinsam, was eine verbundene App darf: die Leseregeln aus ADR 0003 (sieht sie ein Werkzeug) und die Stufen aus #197 (darf sie etwas ändern). Thomas konnte beides in CustosHome nicht auseinanderhalten: Die Übersicht zählte schreibende Werkzeuge als Leserechte, und `+R` stand an Werkzeugen, die die Stufe ablehnte. Er möchte eine Tabelle, einen Klick, der sofort gilt, und keine Regeln, die man von Hand pflegt.

## Entscheidung

### 1. Fünf Rechte je Zeile

**C** Anlegen, **R** Lesen, **U** Ändern, **D** Löschen, **X** Ausführen (schalten, starten, neu starten). Jedes ist `no`, `ask` (erlaubt, jeder Aufruf wird vorher bestätigt) oder `yes`. Lesen mit Rückfrage (#592) steht als `R?` in der Tabelle; ein lesendes Werkzeug hat keine Vorschau, deshalb sagt die Rückfrage nur, dass sich nichts ändert.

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

`moveToTable` läuft beim Start oder mit dem ersten Klick. Für jede App, jeden Schlüssel und die neuen ermittelt es aus Regeln, Stufen und Sperren, was je Zeile gilt, und schreibt die wenigsten Zeilen, die dasselbe sagen. Vor dem Schreiben vergleicht es alt und neu für jedes Werkzeug; ein Unterschied bricht ab. Ein Werkzeug, dessen Paket nicht geladen ist, lässt sich nicht vergleichen: Eine eigene Zeile behält ihre Rechte, und was nur eine Regel geöffnet hatte, ist zu und steht auf der Seite (`table.closed`), bis seine Zeile gesetzt wird. Danach sind die Regeln weg, und der alte Stand bleibt lesbar (`GET /api/rights/before`).

### 6. Die Seite zeigt, was gilt

`GET /api/rights` antwortet für jedes Werkzeug und jede Spalte mit dem, was am Ende gilt. Eingerechnet sind die Person hinter der App, die Zustimmung bei der Anmeldung und die Sperre. Die Seite rechnet nichts selbst und kann dem Server deshalb nicht widersprechen.

### 7. Ein Paket sagt, was jede Aktion braucht

Ein Werkzeug legt oft an, ändert und löscht. Seine `rights` können sich nach einer Pflichteingabe mit `enum` richten: `{ by: action, values: { rename: [U], remove: [D] } }`. Die App prüft das Recht bei jedem Aufruf, nach der Prüfung der Eingabe und vor einer Vorschau, über MCP und REST gleich. Listen von Werkzeugen nennen nur die Werte, die offen sind.

Im Zweifel ist es streng. Ein schreibendes Werkzeug, das nichts sagt, es unklar sagt oder einen Wert bekommt, den es nicht nennt, braucht C, U, D und X. Eine App lehnt ein Paket deshalb nie ab; die Prüfung der Registry meldet es. Ein lesendes Werkzeug kann nur R angeben.

### 8. Ein Update erlaubt nie von selbst mehr

Der Server merkt sich, was jedes Werkzeug zuletzt brauchte. Sagt ein Update etwas anderes, braucht ein Aufruf beides, das Alte und das Neue, bis ein Admin es in der Zeile des Werkzeugs übernimmt (frische Anmeldung). Die Zeile zeigt je Aktion Alt und Neu, und die gezeigte Angabe geht mit dem Ja mit: Sagt das Paket inzwischen etwas anderes, lehnt der Server ab (409), und die Seite zeigt den neuen Stand. Ein Paket kann also nicht aus „löschen“ ein „ändern“ machen und dadurch löschen. Wo durch die neue Angabe niemand mehr dürfte, wird sie ohne Nachfrage übernommen, vor der nächsten Änderung der Berechtigungen. Ein Werkzeug, von dem noch nichts gemerkt ist, zählt wie eines ohne Angabe.

## Folgen

- Eine Stelle beantwortet „was darf Claude hier“, und ein Klick dort genügt.
- Was eine Tabelle nicht sagen kann, fällt weg: „alle außer Claude“ als eine lebende Regel, Namen und Reihenfolge von Regeln und der Testlauf, der sie erklärte. Das Ergebnis bleibt; eine spätere Änderung braucht einen Klick je Spalte.
- Bedingungen wie Uhrzeit oder Anwesenheit, die ADR 0003 für später vorsah, haben in der Tabelle keinen Platz. Kommen sie, dann daneben.
- Ein Werkzeug, das mit einer neuen Version eines Pakets kommt, erbt von seiner Gruppe. Hat die Gruppe nur einen Teil von C, U, D und X, bleibt es aus, bis ein Admin übernimmt, was es braucht; stehen alle vier auf `yes`, darf es ohne Rückfrage handeln. Bringt ein Update ein neues schreibendes Werkzeug, fragt schon das Update nach einer Bestätigung.
