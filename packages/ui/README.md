# @basis-app/ui

Design tokens and the three-column frame shared by Ablago, DomusVox and laserlog.

```ts
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/three-columns.css";
import { ThreeColumns, THREE_COLUMNS_TEXTS_DE } from "@basis-app/ui";

<ThreeColumns place="workbench" person={me.id} storagePrefix="domusvox" texts={THREE_COLUMNS_TEXTS_DE}>
  <Views />
  <List />
  <Chosen />
</ThreeColumns>;
```

## ThreeColumns

Views on the left, a list in the middle, the chosen item on the right. Two grips sit on the lines between them:

- **Drag** or **←/→** changes the width; the right grip moves the line between list and chosen item.
- **Tap**, **Enter** or **Space** folds the column away; a labelled tab at the edge opens it again.
- **Home** or a **double click** returns to the usual width.
- Widths are kept per place, person and device (`localStorage`). `resetThreeColumns()` forgets them.
- Up to 820 px (`narrowUpTo`) the columns stand one below the other, without grips.
- `middle={false}` or `right={false}` leaves two columns.

The component uses the React API. Preact apps alias `react` to `preact/compat`.

## Tokens

`tokens.css` sets `--ba-*` variables for light and dark (system setting, or `data-ba-scheme="light|dark"` on `<html>`). Colours, font, radius and the z-index layers live only there.

## Building blocks

`import "@basis-app/ui/parts.css";`

| Block                                             | What for                                                                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Button`                                          | primary (blue), create (green, "+ …"), secondary (border), danger (red on hover and focus), link; `small`, `busy` |
| `Tag`                                             | a plain mark without border: muted, info, good, warn, bad; `dot`, `small`                                         |
| `Count`                                           | the number after a navigation entry: amount, waiting, warning                                                     |
| `Disclosure`                                      | head that opens a section ("Expert mode"), `framed` with `.ba-disclosure-body` below                              |
| `Facts`                                           | label–value rows at the top of a chosen item                                                                      |
| `Notice`                                          | one calm line with a soft fill: info, good, warn, bad                                                             |
| `EntryList`, `ListEntry`                          | the list in the middle: "Name · id", tag, quiet line, chosen with an accent bar                                   |
| `SideNav`                                         | views of an area: search, groups with titles, counts, steps, hints, a note and a foot                             |
| `ColumnHead`, `SectionTitle`, `ButtonRow`, `Card` | heads with over-line, small-capital section titles with an action, button rows, quiet cards                       |
