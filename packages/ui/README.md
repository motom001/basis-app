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

## AppBar

The bar on top of every app (#181, from Ablago): logo and name, the app's work area next to the Workbench, a large search in the middle, an optional primary action and an optional account menu.

```tsx
import "@basis-app/ui/app-bar.css";
import { AppBar, AdminModeBar, APP_BAR_TEXTS_DE } from "@basis-app/ui";

<AppBar
  brand={<BrandMark brand={look.brand} name="Ablago" />}
  home="/"
  appName="Ablago"
  areas={[
    { id: "files", label: "Ablage", href: "/ablage" },
    ...(mayAdminister
      ? [{ id: "workbench", label: APP_BAR_TEXTS_DE.workbench, href: "/werkbank" }]
      : []),
  ]}
  current={area}
  search={{
    value,
    onChange: setValue,
    onEnter: openSearch,
    label: "In deiner Ablage suchen",
    placeholder: "Suchen in deiner Ablage …",
  }}
  action={<NewButton />}
  account={{ name: me.name, detail: me.email, accountHref: "/account", adminMode, signOut }}
  texts={APP_BAR_TEXTS_DE}
/>;
```

- The app names its work area and brings its own search; leave `search` out where an area has none (e.g. the Workbench). "/" jumps into the field, Esc clears it, Enter calls `onEnter`. Up to 600 px only the magnifier shows.
- `account` is optional: an app without sign-in leaves it out and there is no menu. With `adminMode` the menu offers "Administer {app}" or "End administration" (the admin mode of `@basis-app/server`); `items` adds the app's own entries.
- `AdminModeBar` goes above the bar while the admin mode runs: red with the reason in the work area, a quiet line with the minutes left (`quiet`) in the Workbench and My account.
- The bar renders plain links; the app's router decides how they open.

## Tokens

`tokens.css` sets `--ba-*` variables for light and dark (system setting, or `data-ba-scheme="light|dark"` on `<html>`). Colours, font, radius and the z-index layers live only there.

## Building blocks

`import "@basis-app/ui/parts.css";`

| Block                                             | What for                                                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                                          | primary (blue), create (green, "+ …"), secondary (border), danger (red on hover and focus), link; `small`, `busy`                                      |
| `Tag`                                             | a plain mark without border: muted, info, good, warn, bad; `dot`, `small`                                                                              |
| `Count`                                           | the number after a navigation entry: amount, waiting, warning                                                                                          |
| `Disclosure`                                      | head that opens a section ("Expert mode"), `framed` with `.ba-disclosure-body` below                                                                   |
| `Facts`                                           | label–value rows at the top of a chosen item                                                                                                           |
| `Notice`                                          | one calm line with a soft fill: info, good, warn, bad                                                                                                  |
| `EntryList`, `ListEntry`                          | the list in the middle: "Name · id", tag, quiet line, chosen with an accent bar                                                                        |
| `SideNav`                                         | views of an area: search (case and accents ignored, `searchOnly` entries), groups with titles, counts, steps, hints, foldable parts, a note and a foot |
| `ColumnHead`, `SectionTitle`, `ButtonRow`, `Card` | heads with over-line, small-capital section titles with an action, button rows, quiet cards                                                            |
| `SaveBar`, `useDraft`                             | the bar at the foot of every form: "… delete", "Unsaved changes", discard, main button naming the item, Esc                                            |

## Dialog

`import "@basis-app/ui/dialog.css";`

| Block                       | What for                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dialog`                    | one window over the blurred page for a flow that needs attention: title, X, scrolling body, footer with hint and buttons; `medium`, `large`; back button closes |
| `DialogSteps`, `DialogStep` | the steps inside: done, running, waiting, failed, and "ask" (a card for the decision only the person can make)                                                  |

When to use it and when not: [the dialog guide](../../docs/guides/dialog.md).

## Web pages

`import "@basis-app/ui/web.css";` (after `tokens.css` and `parts.css`)

Static pages of the family: product website, demo overview and package catalogue. Plain HTML, no React. A site sets its brand on `:root` through `--ba-highlight` (step numbers, over-lines), `--ba-deep`, `--ba-deep-ink` and `--ba-deep-muted` (footer and dark header).

| Class                                                | What for                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| `ba-site`                                            | on `<body>`: font, ground and link colour                                         |
| `ba-site-header` (`--deep`)                          | stays at the top while scrolling: `ba-site-brand`, `ba-site-nav`, `__end`         |
| `ba-site-band` (`--surface`, `--deep`)               | a section of the page; `ba-site-wrap` keeps the content at 1200 px                |
| `ba-site-split` (`--flip`), `ba-site-stack`          | picture and text side by side, stacking on a phone                                |
| `ba-site-title`, `-h2`, `-h3`, `-lead`, `-kicker`    | type of a page                                                                    |
| `ba-site-button` (`--primary`, `--small`)            | large buttons and links that look like buttons, at least 44 px high               |
| `ba-site-grid`, `ba-site-card` (`__media`, `__body`) | cards; `--ba-site-min` sets the smallest card width                               |
| `ba-site-chip`, `ba-site-code`, `ba-site-checks`     | marks, a link or path in mono, a list with ticks                                  |
| `ba-site-preview`, `ba-site-mosaic`                  | model previews, alone or three in a card                                          |
| `ba-site-persona`, `ba-site-facts`                   | a persona with quote, numbers in a row                                            |
| `ba-site-search`                                     | large search field with its button                                                |
| `ba-site-columns`, `ba-site-tile`                    | the three columns on a static page (left list, tiles in the middle, chosen right) |
| `ba-site-footer`                                     | the deep band at the end                                                          |
