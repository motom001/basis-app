# Eingeben und speichern

Man soll immer sehen, ob etwas gespeichert ist. Darum endet jedes Formular mit derselben Leiste.

## Speichern

Ändere den Namen und sieh dir die Leiste an.

<!-- example: save-bar -->

- **`useDraft`** vergleicht das Gespeicherte mit dem, was im Formular steht. Du musst es nicht selbst nachhalten.
- **Weggehen mit offenen Änderungen** fragt erst nach. Das Beispiel schaltet das mit `leaveGuard: false` ab, ein echtes Formular lässt es an.
- **`item`** nennt die Sache auf der Schaltfläche: „Raum speichern“ statt „Speichern“.
- **`remove`** gibt dem Löschen seinen festen Platz links, weit weg vom Speichern.

Die Felder selbst sind einfaches HTML: ein `<label>` mit einem `<input>`. Ihre Rahmenfarbe ist `--ba-input-border`.

## Aus einer langen Liste wählen

Für fünf Einträge reicht ein `<select>`. Ab etwa zehn oder mit Gruppen nimm den `Picker`: Dann wird getippt statt gescrollt.

<!-- example: picker -->

Dazu gehört `@basis-app/ui/picker.css`. Mit `inline` ist die Liste immer offen, mit `onCreate` bietet sie „+ … anlegen“ an, wenn nichts passt. Mehr im [README](../../../packages/ui/README.md#picker) (auf Englisch).

## Suchen

<!-- example: search-field -->

Filtere schon beim Tippen und zeig, wie viele Einträge übrig sind. Groß- und Kleinschreibung und Akzente dürfen keine Rolle spielen.
