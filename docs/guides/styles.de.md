# Gestaltung: Anfang und Ende statt links und rechts

[English](styles.md) · **Deutsch**

Neue Gestaltung nennt die Leserichtung statt einer festen Seite. Für Arabisch oder Hebräisch lässt sich eine App dann spiegeln, ohne jede Regel anzufassen. Bei Deutsch und Englisch sieht alles gleich aus.

| Statt                                                  | Besser                                               |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `margin-left`, `padding-right`                         | `margin-inline-start`, `padding-inline-end`          |
| `border-left`, `border-right-color`                    | `border-inline-start`, `border-inline-end-color`     |
| `left: 0`, `right: 0`                                  | `inset-inline-start: 0`, `inset-inline-end: 0`       |
| `border-top-left-radius`, `border-bottom-right-radius` | `border-start-start-radius`, `border-end-end-radius` |
| `text-align: left`, `float: right`                     | `text-align: start`, `float: inline-end`             |
| `padding: 0 8px 0 4px`                                 | `padding-block: 0; padding-inline: 4px 8px`          |

`npm test` zählt die Angaben mit fester Seite in jeder Stildatei unter `packages/`. Die Zahlen von heute stehen in `scripts/sides.json`; kommt in einer Datei eine dazu, scheitert der Test. Nach einem Umzug oder wenn es weniger geworden sind, schreibt `node scripts/sides.mjs` die Liste neu. Die Summe wird nur kleiner.

Was wirklich an einer Seite hängt, etwa eine Marke auf einer Dokumentseite, nennt den Grund in derselben Zeile:

```css
.mark {
  left: 0; /* side-fixed: position on the scanned page */
}
```
