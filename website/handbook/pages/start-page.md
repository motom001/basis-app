# A start page to arrange

Everybody sees first what matters to them. Press "Arrange", then move, resize or remove a tile.

<!-- example: start-page -->

## What your app decides

- **`tiles`** are all the tiles this person may have, in the order of the start state. Check rights before: what somebody may not see does not belong in the list.
- **`key`** is what gets saved. Never change it, or the tile disappears from everybody's page.
- **`content`** is a [tile with a number](tables.md#tiles-with-a-number), a short list, or anything of your own. With `null` the tile is left out for now.
- **`offered`** tiles are not there from the beginning, only to add.
- Put "Arrange" into the head of the page, not among the tiles.

## Saving

`onChange` comes with every change. Save what it gives you with the account, and hand it back as `layout`.

- **`null` means start state.** Save it as "nothing". A tile you add to the app later then appears on this page too.
- **What you hand back may be old or broken.** Entries nobody understands fall away. Tiles of a package that is gone for now keep their place.
- Only keys and sizes are saved, never what a tile shows.

## Moving without a mouse

The six dots take the arrow keys, two buttons move a tile by one place, and on a phone people drag with the finger. Every change is read aloud.
