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
