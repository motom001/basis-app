# Eine Startseite zum Anpassen

Jede Person sieht zuerst, was ihr wichtig ist. Drück auf „Anpassen“, dann verschieb eine Kachel, ändere ihre Größe oder entferne sie.

<!-- example: start-page -->

## Was deine App entscheidet

- **`tiles`** sind alle Kacheln, die diese Person haben darf, in der Reihenfolge des Anfangs. Prüf vorher die Rechte: Was jemand nicht sehen darf, gehört nicht in die Liste.
- **`key`** wird gespeichert. Ändere ihn nie, sonst verschwindet die Kachel bei allen.
- **`content`** ist eine [Kachel mit einer Zahl](tables.de.md#kacheln-mit-einer-zahl), eine kurze Liste oder etwas Eigenes. Bei `null` fehlt die Kachel vorerst.
- **`offered`**: Diese Kacheln sind am Anfang nicht da, man kann sie nur hinzufügen.
- „Anpassen“ gehört in den Kopf der Seite, nicht zwischen die Kacheln.

## Speichern

`onChange` kommt bei jeder Änderung. Speichere beim Konto, was du bekommst, und gib es als `layout` zurück.

- **`null` heißt: wie am Anfang.** Speichere es als „nichts“. Bringt deine App später eine neue Kachel mit, erscheint sie dann auch auf dieser Seite.
- **Was du zurückgibst, darf alt oder kaputt sein.** Was niemand versteht, fällt weg. Kacheln eines Pakets, das gerade fehlt, behalten ihren Platz.
- Gespeichert werden nur Schlüssel und Größen, nie der Inhalt einer Kachel.

## Verschieben ohne Maus

Die sechs Punkte hören auf die Pfeiltasten, zwei Knöpfe schieben eine Kachel um einen Platz, und am Handy zieht man mit dem Finger. Jede Änderung wird vorgelesen.
