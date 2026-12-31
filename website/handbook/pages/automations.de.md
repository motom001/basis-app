# Automatisierungen

Eine Automatisierung liest sich wie ein Satz: Wenn etwas passiert, dann tu dies. Jeder Schritt ist eine Karte, und die Karten stehen untereinander. Eine freie Fläche mit Linien gibt es nicht.

## Karten, die sich wie Sätze lesen

Klick auf „im Flur“, zieh eine Karte an ihrem Symbol oder öffne „…“.

<!-- example: card-flow -->

- **Werte im Satz** sind das, was man ändern darf. Ein Klick öffnet direkt dort eine kleine Auswahl: `CardChoices` für wenige, `Picker` mit `inline` für viele.
- **„…“** kann alles ohne Maus: nach oben, nach unten, duplizieren, löschen. Der Fokus folgt der Karte, und ein Bildschirmleser sagt, was passiert ist.
- **`CardCatalog`** öffnet sich hinter der Schaltfläche für einen neuen Schritt, mit Suche und Gruppen.
- **`own: false`** hält eine Karte fest, etwa die, mit der alles beginnt.
- Eine Karte zeigt auf Wunsch auch ein `problem`, das Ergebnis eines Testlaufs (`result`) und die Werte, die sie weitergibt (`outputs`).

Die Karten verwaltet deine App. `@basis-app/rules` hat die Funktionen zum Verschieben, Kopieren und Löschen. Lade `@basis-app/ui/cards.css`, für den Katalog auch `dialog.css` und `picker.css`. Ein größeres Beispiel mit Bedingungen steht in der [Vorführung](https://motom001.github.io/basis-app/showcase/workbench/blocks), alle Einstellungen nennt das [README](../../../packages/ui/README.md) (auf Englisch).
