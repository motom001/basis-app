# Farben und Schrift

Alle Farben, die Schriften, die Rundung und die Reihenfolge der Ebenen sind Variablen in einer Datei: `@basis-app/ui/tokens.css`. Nimm auch in deinen eigenen Stilen die Variablen, nie eine feste Farbe. Dann funktionieren der Dunkelmodus und die Designs aus der Werkbank auf deinen Seiten von selbst.

```css
.room {
  color: var(--ba-ink);
  background: var(--ba-surface);
  border: 1px solid var(--ba-line);
  border-radius: var(--ba-radius);
}
```

## Farben

Diese Tabelle wird aus `tokens.css` gelesen und zeigt darum immer, was gerade gilt.

<!-- colours -->

- **In Paaren:** `--ba-good` auf `--ba-good-soft`, `--ba-accent-ink` auf `--ba-accent`. Diese Paare sind hell wie dunkel gut lesbar.
- **Hell oder dunkel** richtet sich nach dem Gerät. Eine App, in der man wählen kann, setzt `data-ba-scheme="light"` oder `"dark"` auf `<html>`.

## Schrift

Die Schrift ist die des Geräts (`--ba-font`), Code steht in `--ba-mono`. Nichts wird von anderswo geladen. Größen stehen in `rem`, darum wächst alles mit, wenn jemand eine größere Schrift einstellt. Eine App, die ihren Text selbst vergrößert, setzt `--ba-scale`.

## Ebenen

Was über was liegt, regeln die Variablen `--ba-layer-…`, nie eine eigene Zahl: Leisten, Menüs, Fenster und Touren liegen dann immer richtig übereinander.

Wie du Stile schreibst, die sich eines Tages spiegeln lassen, steht unter [Eigene Stile](../../../docs/guides/styles.de.md).
