# Lists and tabs

An area of an app usually has three parts: views on the left, a list in the middle, the chosen entry on the right. These are the controls for the list and the entry; the columns are under [The frame of an app](frame.md).

## The views on the left

<!-- example: side-nav -->

- The search on top filters the views by name; case and accents do not matter. `keywords` find a view under other words too.
- A quiet number says how many there are. With `countKind: "waiting"` it says that somebody has to do something.
- `current` comes from the address, so a view can be linked and reloaded.

## Heads and people

<!-- example: heads -->

- **`ListHead`** stands above a list, with the one action that adds to it. **`ColumnHead`** is the head of the chosen entry, **`SectionTitle`** a small title between groups.
- **`Avatar`** shows the picture a person chose, otherwise their initials on a colour that stays theirs. The name always stands beside it. In a list keep the default size of 24 pixels and leave 12 between the rows, so the pictures do not touch.

## A list to choose from

<!-- example: entry-list -->

- Name first, a quiet line below, a tag only where something is special. When every entry has a tag, none stands out.
- With `href` instead of `onSelect` an entry is a link: it has an address, so it can be sent to somebody and opened in a new tab. Prefer it in a real app.

## Put in order

Drag a room by its six dots, or go there with Tab and press the arrow keys.

<!-- example: sort -->

- The handle works with mouse, pen, finger and keyboard. For the keyboard give it `onUp` and `onDown`.
- Say the new place in a `role="status"`: who does not see the list hears it.

## Tabs

<!-- example: tabs -->

- For several views of **one** thing. What people compare does not belong in different tabs.
- `errors` puts a red number on a tab, so nobody searches for the mistake.
- Arrow keys move between them. When the row is wider than the screen, it scrolls to the open tab.

## Facts, and what is rarely needed

<!-- example: facts -->

`Facts` are the few things people look for first. `Disclosure` keeps the rest one click away. Say on it what is inside; "More" alone tells nobody anything.
