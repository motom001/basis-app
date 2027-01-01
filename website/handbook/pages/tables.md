# Tables, search and tiles

For many things of the same kind. When one of them is read beside the list, take the entries of [Lists and tabs](navigation.md#a-list-to-choose-from) instead.

## A table

Each row leads to a page. Make the window narrow: the table becomes a list with the first two columns.

<!-- example: table -->

- **The first column is the link,** for keyboard and screen readers. A click anywhere in the row follows it, with Ctrl in a new tab.
- **Put what matters into the first two columns:** the others are missing on a phone.
- **`end`** puts numbers at the end, so they can be compared.
- **`empty`** says what is missing instead of showing an empty table.

### Selecting rows

`useSelection` knows what is chosen, `selection` brings the check marks. With Shift a click takes everything from the last one on, and the check mark in the head takes all.

Only what the list shows right now is chosen. So nothing gets deleted that a filter hides. For a list of your own there is `RowCheck`.

## Search above a list

Search for "heizung" or "heizkoerper", then switch the filter on.

<!-- example: list-search -->

- **`useListSearch`** searches while people type, in what the page has already loaded. Upper and lower case, accents and "oe" for "ö" do not matter, and every word has to fit.
- **`FoundIn`** shows where it was found when it is not in the name, with an excerpt of long texts.
- **`NoHits`** instead of an empty list, always with the way back.
- Keep the function that names the sources outside of your component, so it stays the same one.

Search on your server instead? Then use `ListSearch` alone and give it the number of hits. `markWords()` marks the words in what comes back.

## Results of a wide search

When one search finds things of several kinds. Type "22" or "basement", choose with the arrow keys, and press one of the filters.

<!-- example: search-results -->

- **The preview** says what the chosen one is for and what it is set to, before people go there.
- **`external`** is for pages outside the app, such as the manual. They open in a new tab, and the results stay.
- In the [bar on top](frame.md#the-bar-on-top) it comes by itself: give `results` its `groups`. The search of the Workbench is made this way.

For one list of one kind take the search above it instead.

## Tiles with a number

<!-- example: tiles -->

- **The whole tile is one way.** It says how many, and leads to where they are.
- **`empty`** says what a 0 means. Only when nothing is truly good news, `emptyIsGood` makes it green.
- **`null`** while it is counted: the tile keeps its place, and nothing jumps.

## A tile with information and its time

`InfoTile` stands on a dashboard, in the work area and in the Workbench alike. Press the arrows: the second one fails.

<!-- example: info-tile -->

- **`onReload`** puts the short [reload button](buttons.md#load-again) at the top right. It fetches only this tile again; an error stands in the tile.
- **`asOf`** says when the information is from. Without it people take an old value for the current one.
- **With `href`** the tile leads somewhere, and the button still works on its own.
- **`busy`** turns the arrow when somebody else or a schedule started the check.
- On the overview of the Workbench a card becomes one by itself: `reload: true` on the card and `reload()` on its [source](../../../packages/workbench/README.md#overview).

A tile that only says how many there are and leads there is a `Tile`.
