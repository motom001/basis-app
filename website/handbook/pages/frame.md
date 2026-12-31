# The frame of an app

Every app has the same frame: a bar on top, below it the work area or the Workbench in columns. The starter (`npm create @basis-app`) writes all of it. You rarely put it together yourself.

## The bar on top

<!-- example: app-bar -->

- The app names its work area ("Rooms", "Files" …). The Workbench is called Workbench everywhere, and only those who manage something see it.
- "/" jumps into the search from anywhere (switched off in the example, because this handbook uses the key itself).
- **`scope`** shows where it searches and lets people change it. The first choice is the widest; Backspace in the empty field goes back to it.
- With `account` the name with a small round picture stands on the right and opens the menu.

Load `@basis-app/ui/app-bar.css` for it. Options: [README](../../../packages/ui/README.md#appbar).

## Columns

![Views on the left, a list of rooms in the middle, the chosen room on the right](../../../docs/screenshots/showcase/rooms-en.png)

`ThreeColumns` holds views, list and chosen entry. People drag the lines between them or fold a column away, and the app remembers it for each person and device. On a phone the columns stand below each other. In the [showcase](https://basis-app.de/showcase/rooms) you can try it. Options: [README](../../../packages/ui/README.md#threecolumns).

## The Workbench

![The overview of the Workbench in the showcase](../../../docs/screenshots/workbench/overview-direct-de.png)

The Workbench is where an app is run: users, rights, packages, backup, log. It comes whole from `@basis-app/workbench`, your app adds its own areas. How that works is in [Build an app](../../../docs/guides/build-an-app.md#2-areas-and-texts), all areas are in the [README](../../../packages/workbench/README.md).
