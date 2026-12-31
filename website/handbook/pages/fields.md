# Fields and switches

A field says what belongs in it, whether it is right, and what to do when it is not. The frame around the input takes care of that, so every form in every app reads the same.

## The frame of a field

Leave the name empty, then fill it in.

<!-- example: fields -->

- **`Field`** ties the label, the hint and the error to the input. You write a plain `<input>`, `<select>` or `<textarea>` inside.
- **The error stands right below the input** and says how to put it right: "Give the room a name" instead of "Invalid".
- **Only what may stay empty is marked** (`optional`). Needed is the normal case.
- **`help`** puts something right behind the label, such as the "?" to the manual. It is not part of the name.
- **`hideLabel`** keeps the label for screen readers only, for example in a row of a table.
- **`ReadOnlyField`** shows what cannot be changed here, and why. That is better than a pale input people try to click.

An input of your own that stands deeper inside takes a function instead: `{(link) => <MyInput {...link} />}`. The class `ba-input` gives it the same look.

## On and off

A switch takes effect at once, without saving. Try both, the second one fails.

<!-- example: switches -->

- **Switch or check mark?** Something that runs or does not run is a `Switch`. An option inside a form that is saved later is a `CheckField`.
- **Name the thing, without a verb:** "Nightly backup" instead of "Switch on backup". The state stands beside it as a word.
- **Return your promise** from `onChange`: until it is done the switch waits, and an error stands below it.

## A date

Type it, or open the calendar. The second field only wants a month.

<!-- example: date -->

- **The value is always a day** such as `2027-03-14`, or empty. With `precision="month"` or `"year"` it is the last day of it, with `stands="first"` the first.
- **What cannot be read goes out as typed,** so your check can say how it works.
- **The calendar shows the week numbers** (ISO 8601). `weekStart` sets the first day of the week, `min` and `max` the limits.
- **By keyboard:** Alt and the arrow down open it, arrows and Page Up and Down move, Enter picks, Esc closes.

## A number with its unit

<!-- example: units -->

The value stays the text people type, so nothing jumps while typing. `readPercent()` and `readCount()` turn it into a number, or into `null` when it is none. `units` limits the choice of the period.

## Placeholders in a text

For templates in which something changes each time. Drag a placeholder to its place in the text, or put the cursor there and click.

<!-- example: placeholders -->

- **`dropAt`** switches dragging on, for mouse and pen. The cursor shows where it lands, never inside another placeholder. On a phone and with the keyboard people click.
- **`key`** stands in the text people read. So use a word they understand, in their language, and keep it once templates use it.
- **`usePlaceholders`** remembers which field was used last and where the cursor stood. Give `field()` to every input that takes placeholders.
- **People see a name, the text gets the key:** "Temperature" writes `{temperature}`. Filling it in is up to your app.
