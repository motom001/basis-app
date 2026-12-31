# Automations

An automation reads like a sentence: when something happens, then do this. Each step is a card, and the cards stand one below the other. There is no free canvas with lines.

## Cards that read like sentences

Click "in the hallway", drag a card by its symbol or open "…".

<!-- example: card-flow -->

- **Values in the sentence** are what people may change. A click opens a small choice right there: `CardChoices` for a few, `Picker` with `inline` for many.
- **"…"** does everything without a mouse: up, down, duplicate, delete. The focus follows the card, and a screen reader hears what happened.
- **`CardCatalog`** opens behind the button for a new step, with search and groups.
- **`own: false`** fixes a card, such as the one that starts everything.
- A card can also show a `problem`, the `result` of a test run and the values it passes on (`outputs`).

Your app keeps the cards. `@basis-app/rules` has the functions that move, copy and remove them. Load `@basis-app/ui/cards.css`, for the catalogue also `dialog.css` and `picker.css`. A larger example with conditions is in the [showcase](https://motom001.github.io/basis-app/showcase/workbench/blocks), all options are in the [README](../../../packages/ui/README.md).
