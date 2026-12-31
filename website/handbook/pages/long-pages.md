# Long pages and steps

When a page grows too long, there are two ways out: sections that fold, for something people come back to, and steps, for something they do once from start to end.

## Sections that fold

<!-- example: sections -->

- A click on the bar opens a section and jumps there. While folded, `summary` says what is inside.
- **After a failed save** `marked` shows which section has the mistake, in red and in words. Open it with `state.open(["devices"])`.
- What was typed stays when a section folds.
- With `sectionsMemory` each entry opens the way the person left it on this device, with `address` a link leads right into a section.
- `foldFrom: 3` leaves shorter pages open and without the bar.

## Steps from start to end

<!-- example: steps -->

- **`StepBar`** says where people are. Steps that are done can be opened again; one that cannot says why.
- **`StepActions`** keeps the buttons at the bottom while the content scrolls: back on the left, the way on at the far right. In a `Dialog` it fills the foot of the window by itself.
- **`useStepStart`** begins every step at the top and puts the focus there.
- One word for each step is enough. "Done" is no step.

For a flow in a window over the page see [Windows](dialogs.md), for the first start of an app [the setup guide](../../../docs/guides/setup.md).
