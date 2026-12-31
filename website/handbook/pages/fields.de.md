# Felder und Schalter

Ein Feld sagt, was hineingehört, ob es stimmt, und was zu tun ist, wenn nicht. Darum kümmert sich der Rahmen um die Eingabe, und so liest sich jedes Formular in jeder App gleich.

## Der Rahmen um ein Feld

Lass den Namen leer und füll ihn dann aus.

<!-- example: fields -->

- **`Field`** verbindet Beschriftung, Hinweis und Fehler mit der Eingabe. Du schreibst ein einfaches `<input>`, `<select>` oder `<textarea>` hinein.
- **Der Fehler steht direkt unter der Eingabe** und sagt, wie es richtig wird: „Gib dem Raum einen Namen“ statt „Ungültig“.
- **Markiert wird nur, was leer bleiben darf** (`optional`). Dass etwas gebraucht wird, ist der Normalfall.
- **`help`** setzt etwas direkt hinter die Beschriftung, zum Beispiel das „?“ zum Handbuch. Zum Namen gehört es nicht.
- **`hideLabel`** lässt die Beschriftung nur für Bildschirmleser stehen, etwa in der Zeile einer Tabelle.
- **`ReadOnlyField`** zeigt, was sich hier nicht ändern lässt, und warum. Das ist besser als ein blasses Feld, auf das alle klicken.

Steht deine Eingabe tiefer drin, nimm eine Funktion: `{(link) => <MyInput {...link} />}`. Die Klasse `ba-input` gibt ihr dasselbe Aussehen.

## An und aus

Ein Schalter wirkt sofort, ohne Speichern. Probier beide aus, beim zweiten geht es schief.

<!-- example: switches -->

- **Schalter oder Haken?** Was läuft oder nicht läuft, ist ein `Switch`. Eine Option in einem Formular, das man danach speichert, ist ein `CheckField`.
- **Nenn die Sache, ohne Verb:** „Nächtliche Sicherung“ statt „Sicherung einschalten“. Der Zustand steht als Wort daneben.
- **Gib dein Promise zurück** in `onChange`: Bis es fertig ist, wartet der Schalter, und ein Fehler steht darunter.

## Ein Datum

Tipp es ein oder öffne den Kalender. Das zweite Feld will nur einen Monat.

<!-- example: date -->

- **Der Wert ist immer ein Tag** wie `2027-03-14` oder leer. Mit `precision="month"` oder `"year"` ist es der letzte Tag davon, mit `stands="first"` der erste.
- **Was sich nicht lesen lässt, kommt so an, wie es getippt wurde.** Dann kann deine Prüfung sagen, wie es geht.
- **Der Kalender zeigt die Kalenderwochen** (ISO 8601). `weekStart` legt den ersten Tag der Woche fest, `min` und `max` die Grenzen.
- **Mit der Tastatur:** Alt und Pfeil nach unten öffnet ihn, Pfeile und Bild auf und ab wandern, Enter wählt, Esc schließt.

## Eine Zahl mit Einheit

<!-- example: units -->

Der Wert bleibt der getippte Text, darum springt beim Tippen nichts. `readPercent()` und `readCount()` machen eine Zahl daraus, oder `null`, wenn es keine ist. `units` schränkt die Auswahl beim Zeitraum ein.

## Platzhalter in einem Text

Für Vorlagen, in denen sich jedes Mal etwas ändert. Zieh einen Platzhalter an seine Stelle im Text, oder setz den Cursor dorthin und klick.

<!-- example: placeholders -->

- **`dropAt`** schaltet das Ziehen ein, für Maus und Stift. Der Cursor zeigt, wo der Platzhalter landet, nie mitten in einem anderen. Am Handy und mit der Tastatur klickt man.
- **`key`** steht in dem Text, den Menschen lesen. Nimm also ein Wort, das sie verstehen, in ihrer Sprache, und ändere es nicht mehr, sobald Vorlagen es nutzen.
- **`usePlaceholders`** merkt sich, welches Feld zuletzt dran war und wo der Cursor stand. Gib `field()` an jede Eingabe, die Platzhalter annimmt.
- **Zu sehen ist ein Name, im Text steht der Schlüssel:** „Temperatur“ schreibt `{temperature}`. Das Ausfüllen macht deine App.
