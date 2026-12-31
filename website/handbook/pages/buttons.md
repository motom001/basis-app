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
