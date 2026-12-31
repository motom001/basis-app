# Lange Seiten und Schritte

Wird eine Seite zu lang, gibt es zwei Auswege: Abschnitte zum Aufklappen für etwas, zu dem man immer wieder zurückkommt, und Schritte für etwas, das man einmal von Anfang bis Ende macht.

## Abschnitte zum Aufklappen

<!-- example: sections -->

- Ein Klick in der Leiste öffnet einen Abschnitt und springt dorthin. Solange er zu ist, sagt `summary`, was drinsteht.
- **Nach einem Fehler beim Speichern** zeigt `marked`, in welchem Abschnitt er steckt, in Rot und in Worten. Mit `state.open(["devices"])` öffnest du ihn.
- Was eingegeben wurde, bleibt beim Zuklappen erhalten.
- Mit `sectionsMemory` steht jeder Eintrag so offen, wie ihn die Person auf diesem Gerät verlassen hat. Mit `address` führt ein Link direkt in einen Abschnitt.
- `foldFrom: 3` lässt kürzere Seiten offen und ohne Leiste.

## Schritte von Anfang bis Ende

<!-- example: steps -->

- **`StepBar`** sagt, wo man gerade ist. Erledigte Schritte lassen sich wieder öffnen; geht einer noch nicht, sagt er, warum.
- **`StepActions`** hält die Schaltflächen unten fest, während der Inhalt rollt: „Zurück“ links, weiter ganz rechts. In einem `Dialog` steht die Leiste von selbst im Fuß des Fensters.
- **`useStepStart`** beginnt jeden Schritt oben und setzt den Fokus dorthin.
- Ein Wort je Schritt genügt. „Fertig“ ist kein Schritt.

Für einen Ablauf in einem Fenster über der Seite siehe [Fenster](dialogs.de.md), für den ersten Start einer App [die Anleitung zur Einrichtung](../../../docs/guides/setup.de.md).
