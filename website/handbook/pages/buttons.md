# Buttons

A button says with its colour what happens. So each kind has one meaning, and it is the same in every app.

## Kinds

<!-- example: button-kinds -->

| `kind`      | For                                                                            |
| ----------- | ------------------------------------------------------------------------------ |
| `primary`   | the one thing people come here to do; at most one per page or window           |
| `create`    | something new, always with a plus in front: "+ Room"                           |
| `secondary` | everything else; this is what you get without `kind`                           |
| `danger`    | takes something away; red only on hover and focus, so a page does not frighten |
| `link`      | a quiet way further inside a text                                              |

- **Name the thing:** "Delete room" instead of "Delete" or "OK". People read buttons before they read the text around them.
- **Buttons side by side are equally high.** Take `small` for all of them or for none.
- **`ButtonRow`** puts buttons next to each other and lets them wrap on a phone.
- **`busy`** shows that something runs and takes no second click.
- A link that looks like a button takes its look from `buttonLook()`, and stays a link.

## A button that says how it went

`ActionButton` takes everything around the click off your hands: "Running …", the result, the error, and why it is locked. Try all three.

<!-- example: action-button -->

- **Result:** return `{ tone, text }`, and it appears below the button and is read out.
- **Error:** throw it, and its text stands there.
- **Locked for a reason:** the button can still be reached and explains itself. A button that is only pale leaves people guessing.
- **Ask first:** `confirm` opens your question before anything runs.

All options are in the [README](../../../packages/ui/README.md#actionbutton).

## Several actions behind one button

When a row or a page offers more than two or three things to do, put the rarer ones into a menu.

<!-- example: menu -->

- **A locked entry says why,** right below it. Leaving it out would make people search for it.
- **What is lost stands at the end and always asks first:** `danger` is the question. It needs `<Questions />` in your app ([Windows](dialogs.md#ask-before-something-happens)).
- **Groups** with a title (`group`) help from about six entries on.
- **`control`** opens the same menu from outside, for example with a right click on the row.
- On a phone the menu is a sheet at the bottom edge.

## Load again

`ReloadButton` fetches again what people are looking at: a folder, a view or a whole dashboard.

<!-- example: reload -->

- **The same arrow everywhere.** Do not draw one of your own: it always stands the same way, turns while it loads, and ends its round.
- **Where there is little room only the arrow is left.** In the head of a list (`ListHead`) this happens by itself. Elsewhere give the row the class `ba-reload-room`, or decide with `short`.
- **Beside other buttons it is as high as they are.** On a phone only the bare arrow is lower, and only alone beside a heading or in a tile. It still takes touches as easily as the others.
- **`hint`** says what exactly is fetched again. The short form is then called that for screen readers.
- **Put it beside what it reloads,** at the top right. One tile alone has [its own](tables.md#a-tile-with-information-and-its-time).
