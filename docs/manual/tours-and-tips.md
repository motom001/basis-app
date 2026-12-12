# Tours and tips

**English** · [Deutsch](tours-and-tips.de.md)

**Tours** show you step by step where things are, right in the real app: a frame lights up the place, a card says what it is for. **Tips** say in one sentence what else you can do; one of them is the **tip of the day**.

## For everyone

- **Discover** lists every tour you may take and every tip, grouped by area. A tour starts with **Start**; a tip's sentence opens the place, starts its tour or opens the manual.
- The tip of the day offers **Show me**, **Next tip** and **Hide this tip**. Under Discover you get a hidden tip back with **Show again**, and switch the tip of the day off entirely.
- A tour can be ended at any time: **Skip**, or Esc. A tour that started by itself also offers **Later**. Places you cannot see (on the phone, or without the right to the page) are left out.
- You only get tips for places you may open, and texts in your language when the app or the package brings it.

## In the Workbench

**Workbench → Build → Tours** lists every tour of the app, of installed packages and your own, with origin, start, audience and steps.

- **Switched on for everyone** takes a tour away for all people at once, or brings it back.
- Tours of the app and of packages can be looked at, tried and **copied as own**.
- An own tour is a short YAML file: key, title, description, steps with title, text, target (an anchor point) and place (a sentence for screen readers). Texts as `en` and `de`, or one text for every language. The list on the right puts an anchor point in; **Pick in the app** opens the app in a new window where you click the place you mean.
- **Check** names every error with its line; **Try** runs the tour in a new window, only for you, nothing is saved. Saving only works without errors, and never over a colleague's edit made meanwhile.
- A tour whose anchor point or target has gone (after an update) is marked **does not run** in red.

**Workbench → Build → Tips** lists every tip. Write your own with text, where it leads (a place in the app, a tour or a page of the manual), area and audience. Tips of the app and of packages can be **adapted**: your change is kept apart and survives updates. When the original changes later, the tip shows the original then and now, so you can adapt again or go **back to the original**.
