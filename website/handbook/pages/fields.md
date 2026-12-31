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
