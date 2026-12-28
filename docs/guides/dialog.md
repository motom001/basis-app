# The dialog: one window for a flow that needs attention

**English** · [Deutsch](dialog.de.md)

Some flows have several steps and one decision: update all packages, install a package from a hint, confirm a rebuild, load demo data. On a long page the steps, a checkbox and the button that starts it drift apart, and people lose track of what is still open. `Dialog` from `@basis-app/ui` puts such a flow into one calm window over the page.

![The dialog with steps in the showcase](images/dialog.png)

## When to use it

| Fit          | Flows                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------- |
| Very good    | update all packages, install from a hint, update or install one package, confirm a rebuild, demo data |
| Good         | a full export, delivering a data subject request, bulk maintenance                                    |
| `large` size | My account (connect a device, password, passkey, second factor, absence, export), a document viewer   |
| **Not**      | restore (it runs long and has its own page), plain settings pages (they have the save bar)            |

Rule of thumb: a dialog is for something that ends. Whatever people come back to and change bit by bit stays a page.

## How it behaves

- The page below is blurred and dimmed and cannot be used meanwhile (a modal `<dialog>`).
- Title at the top, an X top right; Esc closes. Tab stays inside, and the focus goes back to the button that opened it.
- The focus starts on what the app marks with `autoFocus`, else on the first control of the body, else on the X, never on the main action, so Enter cannot confirm by accident.
- The body scrolls; the footer stays at the bottom. A `hint` takes its own row over the buttons; the buttons sit together on the right, the main action last.
- **The buttons of a step are always in the same place.** A flow that lives inside the dialog writes its buttons as `StepActions`: they appear in the footer, wherever in the content they stand. The order is the same everywhere: back or cancel first, further ways, the button for going on at the far right. Use either `actions` or `StepActions`, not both. Outside a dialog the same bar sticks to the bottom of what scrolls.
- **Every step starts at the top.** `const start = useStepStart(step)` with `<div ref={start} tabIndex={-1}>` around the step scrolls back to the beginning and puts the focus there when `step` changes.
- On a phone (up to 600 px) the window fills the screen and the buttons share the width.
- The browser's back button closes it. With `address` the address bar shows that address while it is open, so a link can open it (the app reads the address and opens the dialog).
- Without `onClose` there is no X and Esc does nothing: use that only while something runs that must not be cut off, and give `onClose` back when it is done.

## In code

```tsx
import { Button, DIALOG_TEXTS_DE, Dialog, DialogStep, DialogSteps } from "@basis-app/ui";
import "@basis-app/ui/dialog.css";

{
  open && (
    <Dialog
      title="14 Pakete aktualisieren"
      intro="Alles läuft in einem Durchgang. Eine Sache kannst nur du entscheiden."
      texts={DIALOG_TEXTS_DE}
      onClose={() => setOpen(false)}
      hint="Ohne Zustimmung bleibt Trennblatt auf 1.2.1."
      actions={
        <>
          <Button onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button kind="primary" onClick={run}>
            13 aktualisieren, Trennblatt später
          </Button>
        </>
      }
    >
      <DialogSteps>
        <DialogStep state="done" title="13 Pakete laufen ohne Rückfrage">
          Nur neue Versionen, keine neuen Rechte.
        </DialogStep>
        <DialogStep state="ask" nr={1} title="Trennblatt 1.2.1 → 1.3.0 braucht deine Zustimmung">
          …
        </DialogStep>
      </DialogSteps>
    </Dialog>
  );
}
```

Render the dialog only while it is open: it opens when it mounts and closes when it unmounts.

`DialogStep` states: `done`, `running`, `waiting`, `failed`, and `ask` for the one decision the person has to make (a card with a number). Ask only for what the app's own permission settings do not already allow.

## Try it

The showcase shows it under Workbench → Building blocks → Dialog.
