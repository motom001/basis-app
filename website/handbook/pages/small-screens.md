# Small screens

Many people open an app on their phone first, with one hand and a thumb that is wider than a mouse pointer. This page says what holds there, for the controls of this package and for everything your app adds.

Two questions decide, and they are not the same:

- **Is it used with a finger?** Then everything to tap gets bigger: `@media (pointer: coarse)`. This also holds for a large tablet.
- **Is there little room?** Then the order changes: by width. This also holds for a narrow window on a computer.

## The rule at a glance

| What                | At least                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Smallest width      | **320 pixels:** everything can be read and used, and the page never scrolls sideways                               |
| Area to tap         | **44 × 44 pixels** on a touch screen                                                                               |
| Space between       | **8 pixels** between two buttons; the areas to tap never overlap                                                   |
| Text in a field     | **16 pixels** on a touch screen, otherwise an iPhone zooms into the page                                           |
| Hovering            | never the only way: what appears under the mouse is there with a tap as well                                       |
| Zoom                | always allowed: no `user-scalable=no` and no `maximum-scale`                                                       |
| Edges of the screen | bars and buttons at the edge keep clear of the notch and the home bar, with `env(safe-area-inset-bottom)` and such |

44 pixels and 320 pixels are also what the guidelines for accessible websites name ([area to tap](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html), [smallest width](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).

**A control may look smaller than it is.** What counts is the area that takes the tap: an arrow of 28 pixels is fine with an invisible edge around it. A check box counts together with its label. Only a link in the middle of a sentence may be as low as its line, and a day in a calendar as narrow as seven or eight columns make it.

## How buttons behave

1. **Side by side as long as they fit, then below each other.** `ButtonRow` does it. Buttons in a row are equally high ([kinds](buttons.md#kinds)).
2. **The label stays whole.** It is never cut off with "…". If it does not fit at 320 pixels, find a shorter one; if there is none, it takes a second line.
3. **Only the symbol** is left where a word has no room and the symbol is known without it, such as "Reload" in the head of a list or "Delete" in the save bar. The name stays for screen readers. The main button of a page always keeps its word.
4. **The full width** belongs to the buttons at the foot of a window and in the save bar: they share it. On a page a button stays as wide as its label.
5. **With more than three actions** the rarer ones go into a [menu](buttons.md#several-actions-behind-one-button).

## How the rest behaves

- **Windows** fill the screen, their buttons stay in sight at the foot. A short question stays a small window.
- **Menus** open as a sheet at the bottom edge, where the thumb is.
- **Columns** come one at a time: the list, then the entry, with a way back above.
- **Tables** become a list with the first two columns. One that is only read scrolls inside its own frame, never the page.
- **Dragging and swiping** always have a second way, such as two buttons or an entry in a menu.

## At which width

| Up to      | What changes                                                                    |
| ---------- | ------------------------------------------------------------------------------- |
| 767 pixels | the page: one column at a time                                                  |
| 600 pixels | the single control: windows fill the screen, menus become a sheet at the bottom |

For phones, use only these two in your own styles. A part that stands in a column asks for the width of its column instead (`@container`), because a column can be narrow on a large screen too.

## What is left to you

The controls are there to bring all of this along; where one does not, that is an error in basis-app, so please [report it](https://github.com/motom001/basis-app/issues). In your app you look after what you build yourself: your own links and rows to tap, the length of the labels, and pages that do not get wider than the screen.

**Try it** in the browser's developer tools, with touch switched on, at 390 pixels (a usual phone) and at 320 (the narrowest), in German too, because its words are longer. The [checklist](../../../docs/guides/app-audit.md) asks for the same.
