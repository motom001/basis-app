# Windows

A window over the page is for something that ends: a flow with a few steps and one decision. Whatever people come back to and change bit by bit stays a page.

## Steps to a decision

<!-- example: dialog -->

- **Render it only while it is open.** It opens when it appears in the page and closes when it goes.
- **Focus, Esc and the back button** are taken care of. Afterwards the focus is back on the button that opened it.
- **The buttons are always in the same place:** cancel first, the way on at the far right.
- On a phone the window fills the screen.

Load `@basis-app/ui/dialog.css` for it. When a window fits and when it does not, with every option: [the dialog guide](../../../docs/guides/dialog.md).

## Ask before something happens

`ask()` waits for the answer, wherever you are in your code. Put `<Questions />` into your app once, near its root.

<!-- example: question -->

- **The title is the question, the button is the verb:** "Delete room?" and "Delete room", never "Are you sure?" and "OK".
- **`danger`** makes the button red and starts on the safe one, so Enter destroys nothing.
- **`askReason()`** also wants to know why and gives you the reason, for example for the log.
- **`typeToConfirm`** wants a word typed first. Keep it for what cannot be brought back at all.
- **`instead`** offers a milder way, such as "Switch off" instead of "Delete".
- **`tell()`** only says something, with a single button.

Do not ask about what can be undone: then a way back is better than a question. `useDraft` and the menu ask through the same window. The Workbench brings its own `<Questions />`. Where none stands in the page, the browser asks.
