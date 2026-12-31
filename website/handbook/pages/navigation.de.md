# Listen und Reiter

Ein Bereich einer App hat meist drei Teile: links die Ansichten, in der Mitte eine Liste, rechts den gewählten Eintrag. Hier sind die Elemente für Liste und Eintrag; die Spalten stehen unter [Der Rahmen einer App](frame.de.md).

## Die Ansichten links

<!-- example: side-nav -->

- Die Suche oben filtert die Ansichten nach Namen; Groß- und Kleinschreibung und Akzente sind egal. Mit `keywords` findet man eine Ansicht auch unter anderen Wörtern.
- Eine leise Zahl sagt, wie viele es gibt. Mit `countKind: "waiting"` sagt sie, dass jemand etwas tun muss.
- `current` kommt aus der Adresse. So lässt sich eine Ansicht verlinken und neu laden.

## Köpfe und Personen

<!-- example: heads -->

- **`ListHead`** steht über einer Liste, mit der einen Schaltfläche, die etwas hinzufügt. **`ColumnHead`** ist der Kopf des gewählten Eintrags, **`SectionTitle`** eine kleine Überschrift zwischen Gruppen.
- **`Avatar`** zeigt das Bild, das jemand gewählt hat, sonst die Anfangsbuchstaben auf einer Farbe, die immer gleich bleibt. Der Name steht immer daneben. In einer Liste bleib bei der üblichen Größe von 24 Pixeln und lass 12 zwischen den Zeilen, damit sich die Bilder nicht berühren.

## Eine Liste zum Auswählen

<!-- example: entry-list -->

- Erst der Name, darunter eine leise Zeile, eine Marke nur, wo etwas besonders ist. Hat jeder Eintrag eine Marke, fällt keine mehr auf.
- Mit `href` statt `onSelect` ist ein Eintrag ein Link: Er hat eine Adresse, lässt sich also weiterschicken und in einem neuen Tab öffnen. In einer echten App ist das die bessere Wahl.

## Sortieren

Zieh einen Raum an den sechs Punkten, oder geh mit Tab dorthin und drück die Pfeiltasten.

<!-- example: sort -->

- Der Griff funktioniert mit Maus, Stift, Finger und Tastatur. Für die Tastatur gibst du `onUp` und `onDown` an.
- Sag den neuen Platz in einem `role="status"`: Wer die Liste nicht sieht, hört ihn.

## Reiter

<!-- example: tabs -->

- Für mehrere Ansichten **einer** Sache. Was man vergleichen will, gehört nicht in verschiedene Reiter.
- `errors` setzt eine rote Zahl an den Reiter, damit niemand den Fehler suchen muss.
- Die Pfeiltasten wechseln zwischen ihnen. Ist die Reihe breiter als der Bildschirm, rollt sie zum offenen Reiter.

## Angaben, und was man selten braucht

<!-- example: facts -->

`Facts` sind die wenigen Angaben, nach denen alle zuerst schauen. `Disclosure` hält den Rest einen Klick entfernt. Schreib darauf, was drin ist; „Mehr“ allein sagt niemandem etwas.
