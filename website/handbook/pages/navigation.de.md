# Listen und Reiter

Ein Bereich einer App hat meist drei Teile: links die Ansichten, in der Mitte eine Liste, rechts den gewählten Eintrag. Hier sind die Elemente für Liste und Eintrag; die Spalten stehen unter [Der Rahmen einer App](frame.de.md).

## Eine Liste zum Auswählen

<!-- example: entry-list -->

- Erst der Name, darunter eine leise Zeile, eine Marke nur, wo etwas besonders ist. Hat jeder Eintrag eine Marke, fällt keine mehr auf.
- Mit `href` statt `onSelect` ist ein Eintrag ein Link: Er hat eine Adresse, lässt sich also weiterschicken und in einem neuen Tab öffnen. In einer echten App ist das die bessere Wahl.

## Reiter

<!-- example: tabs -->

- Für mehrere Ansichten **einer** Sache. Was man vergleichen will, gehört nicht in verschiedene Reiter.
- `errors` setzt eine rote Zahl an den Reiter, damit niemand den Fehler suchen muss.
- Die Pfeiltasten wechseln zwischen ihnen. Ist die Reihe breiter als der Bildschirm, rollt sie zum offenen Reiter.

## Angaben, und was man selten braucht

<!-- example: facts -->

`Facts` sind die wenigen Angaben, nach denen alle zuerst schauen. `Disclosure` hält den Rest einen Klick entfernt. Schreib darauf, was drin ist; „Mehr“ allein sagt niemandem etwas.
