# Tabellen, Suche und Kacheln

Für viele Dinge derselben Art. Liest man eines davon neben der Liste, nimm stattdessen die Einträge aus [Listen und Reiter](navigation.de.md#eine-liste-zum-auswählen).

## Eine Tabelle

Jede Zeile führt zu einer Seite. Mach das Fenster schmal: Aus der Tabelle wird eine Liste mit den ersten beiden Spalten.

<!-- example: table -->

- **Die erste Spalte ist der Link,** für Tastatur und Bildschirmleser. Ein Klick irgendwo in der Zeile folgt ihm, mit Strg in einem neuen Tab.
- **Das Wichtigste gehört in die ersten beiden Spalten:** Die anderen fehlen auf dem Handy.
- **`end`** stellt Zahlen ans Ende, damit man sie vergleichen kann.
- **`empty`** sagt, was fehlt, statt eine leere Tabelle zu zeigen.

### Zeilen auswählen

`useSelection` weiß, was gewählt ist, `selection` bringt die Haken. Mit der Umschalttaste nimmt ein Klick alles ab dem letzten mit, und der Haken im Kopf nimmt alle.

Gewählt ist nur, was die Liste gerade zeigt. So wird nichts gelöscht, was ein Filter verbirgt. Für eine eigene Liste gibt es `RowCheck`.

## Suche über einer Liste

Such nach „heizung“ oder „heizkoerper“ und schalte dann den Filter ein.

<!-- example: list-search -->

- **`useListSearch`** sucht schon beim Tippen, in dem, was die Seite geladen hat. Groß- und Kleinschreibung, Akzente und „oe“ für „ö“ spielen keine Rolle, und jedes Wort muss passen.
- **`FoundIn`** zeigt, wo etwas gefunden wurde, wenn es nicht im Namen steht, mit einem Ausschnitt aus langen Texten.
- **`NoHits`** steht statt einer leeren Liste da, immer mit dem Weg zurück.
- Die Funktion, die sagt, worin gesucht wird, gehört außerhalb deiner Komponente, damit sie dieselbe bleibt.

Sucht dein Server? Dann nimm `ListSearch` allein und gib ihm die Zahl der Treffer. `markWords()` markiert die Wörter in dem, was zurückkommt.

## Treffer einer großen Suche

Wenn eine Suche Dinge verschiedener Art findet. Tippe „22“ oder „keller“, wähle mit den Pfeiltasten und drück auf einen der Filter.

<!-- example: search-results -->

- **Die Vorschau** sagt, wofür der gewählte Treffer da ist und was gerade eingestellt ist, bevor man hingeht.
- **`external`** ist für Seiten außerhalb der App, etwa das Handbuch. Sie öffnen in einem neuen Tab, und die Treffer bleiben stehen.
- In der [Leiste oben](frame.de.md#die-leiste-oben) kommt es von selbst: Gib `results` seine `groups`. So ist die Suche der Werkbank gebaut.

Für eine einzelne Liste nimm stattdessen die Suche darüber.

## Kacheln mit einer Zahl

<!-- example: tiles -->

- **Die ganze Kachel ist ein Weg.** Sie sagt, wie viele es sind, und führt dorthin.
- **`empty`** sagt, was eine 0 bedeutet. Nur wenn nichts wirklich eine gute Nachricht ist, macht `emptyIsGood` es grün.
- **`null`**, solange gezählt wird: Die Kachel behält ihren Platz, und nichts springt.

## Eine Kachel mit einer Information und ihrem Stand

`InfoTile` liegt auf einem Dashboard, im Arbeitsbereich genauso wie in der Werkbank. Drück die Pfeile: Der zweite scheitert.

<!-- example: info-tile -->

- **`onReload`** setzt die Kurzform von [„Neu laden“](buttons.de.md#neu-laden) oben rechts hinein. Sie holt nur diese Kachel neu; ein Fehler steht in der Kachel.
- **`asOf`** sagt, von wann die Information ist. Ohne diese Angabe hält man einen alten Wert für den aktuellen.
- **Mit `href`** führt die Kachel irgendwohin, und der Knopf arbeitet trotzdem für sich.
- **`busy`** dreht den Pfeil, wenn jemand anderes oder ein Zeitplan die Abfrage gestartet hat.
- Auf der Übersicht der Werkbank wird eine Karte von selbst dazu: `reload: true` an der Karte und `reload()` an ihrer [Quelle](../../../packages/workbench/README.de.md#übersicht).

Eine Kachel, die nur sagt, wie viele es sind, und dorthin führt, ist eine `Tile`.
