# Eingeben und speichern

Man soll immer sehen, ob etwas gespeichert ist. Darum endet jedes Formular mit derselben Leiste.

## Speichern

Ändere den Namen und sieh dir die Leiste an.

<!-- example: save-bar -->

- **`useDraft`** vergleicht das Gespeicherte mit dem, was im Formular steht. Du musst es nicht selbst nachhalten.
- **Weggehen mit offenen Änderungen** fragt erst nach: bei einem Link, bei der Zurück-Taste und beim Schließen der Seite. Das Beispiel schaltet das mit `leaveGuard: false` ab, ein echtes Formular lässt es an.
- **`item`** nennt die Sache auf der Schaltfläche: „Raum speichern“ statt „Speichern“.
- **`remove`** gibt dem Löschen seinen festen Platz links, weit weg vom Speichern.

Die Felder kommen von `Field`: [Felder und Schalter](fields.de.md).

## Suchen

Zwei Dinge sehen ähnlich aus: eine Suche, die eine Liste kürzer macht, und ein Feld, das etwas zum Auswählen vorschlägt.

| Menschen wollen                 | Nimm          | Das sehen sie                                       |
| ------------------------------- | ------------- | --------------------------------------------------- |
| Einträge in einer Liste finden  | `ListSearch`  | die Liste darunter wird mit jedem Buchstaben kürzer |
| eins für ein Formular auswählen | `Picker`      | Vorschläge klappen unter dem Feld auf               |
| mehrere auswählen               | `MultiPicker` | Vorschläge, und das Gewählte steht darunter         |

### Eine Liste kürzer machen

Tipp „zimmer“ und dann etwas, das es nicht gibt.

<!-- example: search-field -->

- **Filtere schon beim Tippen** und zeig, wie viele Einträge übrig sind. Groß- und Kleinschreibung und Akzente dürfen keine Rolle spielen; darum kümmert sich `useListSearch`.
- **Passt nichts,** sagt `NoHits` das und bietet den Weg zurück an.
- Filter und Fundstellen: [Tabellen, Suche und Kacheln](tables.de.md#suche-über-einer-liste). `SearchField` ist das reine Feld, für eine Liste, die du selbst filterst.

### Etwas zum Auswählen vorschlagen

Klick in das Feld, tipp „zi“ und wähl mit der Maus oder mit den Pfeiltasten und Enter.

<!-- example: search-suggestions -->

Danach zeigt das Feld, was gewählt ist. Mehr dazu, und wie man mehrere auswählt: [Auswählen](choosing.de.md#aus-einer-langen-liste-wählen).
