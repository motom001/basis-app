# Auswählen

Wie viele Dinge stehen zur Wahl, und dürfen es mehrere sein? Danach richtet sich, welches Element passt.

| Wie viele             | Eines davon                 | Mehrere davon |
| --------------------- | --------------------------- | ------------- |
| zwei bis vier         | `Segments`                  | `Checks`      |
| bis etwa zehn         | `<select>` in einem `Field` | `Checks`      |
| mehr, oder in Gruppen | `Picker`                    | `MultiPicker` |

## Wenige gleichrangige Wahlen

<!-- example: segments -->

- **Es wirkt sofort,** ohne eigene Schaltfläche. Gut für die Art, wie etwas gezeigt oder eingegeben wird.
- **Mehrere Inhalte mit eigenem Kopf** sind Reiter, kein Umschalter ([Listen und Reiter](navigation.de.md#reiter)).
- Mit **`large`** wird daraus die Hauptfrage einer Seite. **`stack`** stellt lange Wahlen auf dem Handy untereinander.

## Aus einer langen Liste wählen

Für fünf Einträge reicht ein `<select>`. Ab etwa zehn oder mit Gruppen nimm den `Picker`: Dann wird getippt statt gescrollt.

<!-- example: picker -->

Dazu gehört `@basis-app/ui/picker.css`. Mit `inline` ist die Liste immer offen, mit `onCreate` bietet sie „+ … anlegen“ an, wenn nichts passt. Mehr im [README](../../../packages/ui/README.md#picker) (auf Englisch).

## Mehrere auf einmal

Wähle ein paar Räume: Die Liste bleibt offen, und das Gewählte wandert darunter.

<!-- example: multi-picker -->

- **`Checks`** zeigt bis zu acht Einträge als Haken und wird darüber zum `MultiPicker`. Bei Listen, die wachsen, musst du dich also nicht entscheiden.
- **`known`** benennt, was gewählt ist, aber nicht in der Liste steht, wenn dein Server nur schickt, was zur Suche passt.

## Ein Land

<!-- example: country -->

Es findet „Deutschland“ genauso wie „Germany“: in der Sprache der App, auf Englisch und in den Sprachen des Landes. Der Wert ist die Kennung mit zwei Buchstaben (ISO 3166-1). `only` schränkt die Liste ein.
