# Styles: start and end instead of left and right

**English** · [Deutsch](styles.de.md)

New styles name the reading direction instead of a fixed side. For Arabic or Hebrew an app can then be mirrored without touching every rule. In German and English nothing looks different.

| Instead of                                             | Use                                                  |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `margin-left`, `padding-right`                         | `margin-inline-start`, `padding-inline-end`          |
| `border-left`, `border-right-color`                    | `border-inline-start`, `border-inline-end-color`     |
| `left: 0`, `right: 0`                                  | `inset-inline-start: 0`, `inset-inline-end: 0`       |
| `border-top-left-radius`, `border-bottom-right-radius` | `border-start-start-radius`, `border-end-end-radius` |
| `text-align: left`, `float: right`                     | `text-align: start`, `float: inline-end`             |
| `padding: 0 8px 0 4px`                                 | `padding-block: 0; padding-inline: 4px 8px`          |

`npm test` counts the declarations with a fixed side in every style sheet under `packages/`. Today's numbers are in `scripts/sides.json`; one more in a file fails the test. After a move, or when there are fewer, `node scripts/sides.mjs` rewrites the list. The total only ever goes down.

Whatever really belongs to one side, such as a mark on a document page, says why on the same line:

```css
.mark {
  left: 0; /* side-fixed: position on the scanned page */
}
```
