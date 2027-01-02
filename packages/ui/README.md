# @basis-app/ui

**English** · [Deutsch](README.de.md)

The look and the controls, shared by every app of the family.

## What is in it

- **The look:** colours, type and layers as variables, in light and dark.
- **The frame:** the bar on top (`AppBar`), three columns with movable lines (`ThreeColumns`), the navigation (`SideNav`).
- **The controls:** buttons, fields, lists, tables, search, windows, notices, the save bar and more, to try out in the [handbook](../../website/handbook/pages/controls.md).
- **Whole pieces** many apps need: the first start, a start page people arrange, saved versions, automations as cards.
- **Styles for websites** without React (`web.css`).

## What it is for

Someone who knows one app of the family finds their way in the next. The package also settles once what every app would have to solve again: use by keyboard and screen reader, phones, light and dark.

## When you need it

- **Always, as soon as your app has pages.** The Workbench is built from it, too.
- **For a static website** the style sheets are enough, without React.
- **Not** for a program without pages.

Start with the table of [building blocks](#building-blocks). Before you build a control of your own, look whether one here fits.

## Build it in

```ts
import "@basis-app/ui/tokens.css";
import "@basis-app/ui/three-columns.css";
import { ThreeColumns, THREE_COLUMNS_TEXTS_DE } from "@basis-app/ui";

<ThreeColumns place="workbench" person={me.id} storagePrefix="domusvox" texts={THREE_COLUMNS_TEXTS_DE}>
  <Views />
  <List />
  <Chosen />
</ThreeColumns>;
```

## ThreeColumns

Views on the left, a list in the middle, the chosen item on the right. Two grips sit on the lines between them:

- **Drag** or **←/→** changes the width; the right grip moves the line between list and chosen item.
- **Tap**, **Enter** or **Space** folds the column away; a labelled tab at the edge opens it again.
- **Home** or a **double click** returns to the usual width.
- The whole line between two columns can be dragged, not only the grip. On the keyboard: arrow keys (with Shift in larger steps), Home for the usual width, End for the largest.
- `usual={(windowWidth) => ({ … })}` changes the usual widths of a place or starts it with a column folded away, until the person changes something: `{ leftFolded: windowWidth <= 1023 }`.
- Widths are kept per place, person and device (`localStorage`). `resetThreeColumns()` forgets them.
- Up to 767 px (`narrowUpTo`) the columns stand one below the other, without grips.
- `middle={false}` or `right={false}` leaves two columns.

The component uses the React API. Preact apps alias `react` to `preact/compat`.

## AppBar

The bar on top of every app: logo and name, the app's work area next to the Workbench, a large search in the middle, an optional primary action and an optional account menu.

```tsx
import "@basis-app/ui/app-bar.css";
import { AppBar, AdminModeBar, APP_BAR_TEXTS_DE } from "@basis-app/ui";

<AppBar
  brand={<BrandMark brand={look.brand} name="Ablago" />}
  home="/"
  appName="Ablago"
  areas={[
    { id: "files", label: "Ablage", href: "/ablage" },
    ...(mayAdminister
      ? [{ id: "workbench", label: APP_BAR_TEXTS_DE.workbench, href: "/werkbank" }]
      : []),
  ]}
  current={area}
  search={{
    value,
    onChange: setValue,
    onEnter: openSearch,
    label: "In deiner Ablage suchen",
    placeholder: "Suchen in deiner Ablage …",
  }}
  action={<NewButton />}
  account={{
    name: me.name,
    detail: me.email,
    accountHref: "/account",
    adminMode,
    report,
    about,
    signOut,
  }}
  texts={APP_BAR_TEXTS_DE}
/>;
```

- The app names its work area and brings its own search; leave `search` out where an area has none (e.g. the Workbench). "/" jumps into the field, Esc clears it, Enter calls `onEnter`. Up to 600 px only the magnifier shows.
- `account` is optional: an app without sign-in leaves it out and there is no menu. With `adminMode` the menu offers "Administer {app}" or "End administration" (the admin mode of `@basis-app/server`); `items` adds the app's own entries, and `report` and `about` the two every app has: "Report an error" and "About {app}", with `ReportDialog` and `AboutDialog` of `@basis-app/workbench`.
- `search.scope` shows where the search looks and lets people change it: `label`, `value`, `onChange` and `choices`, the widest first. Backspace in the empty field goes back to the first.
- With `results` the results stand below the field while something is typed: a short list (`items`), or with `groups` the wide window of [`SearchResults`](#searchresults). Arrow keys choose, Enter or a click opens the link, Esc and a click beside it put it away.
- The account shows a small round picture (`picture`) or the initials (`Avatar`, `initials`); with `id` the initials keep their colour when the name changes.
- `AdminModeBar` goes above the bar while the admin mode runs: red with the reason in the work area, a quiet line with the minutes left (`quiet`) in the Workbench and My account.
- The bar renders plain links; the app's router decides how they open.

## SearchResults

The window with what a search found: groups with their number, a filter over them, the words marked, and a preview of the chosen one beside the list. `AppBar` shows it when its `results` have `groups`; with `useSearchResults` it goes below a field of your own.

```tsx
const data = {
  groups: [
    {
      id: "settings",
      label: "Settings",
      items: [
        {
          id: "zone",
          label: "Time zone",
          path: ["Region"],
          text: "Every time follows this zone.",
          value: "Europe/Berlin",
          href: "/workbench/region",
        },
      ],
    },
    {
      id: "manual",
      label: "Manual",
      items: [{ id: "m1", label: "Region", href: manualUrl, external: true }],
    },
  ],
  words: query, // what to mark
  status: "2 results", // read out, and shown when nothing was found
  texts: SEARCH_RESULTS_TEXTS_EN,
};
const control = useSearchResults(data); // filter, choice, arrow keys and Enter

<div onKeyDown={control.onKeyDown}>
  <SearchField
    label="Search"
    value={query}
    onChange={(q) => {
      setQuery(q);
      control.reset();
    }}
  />
  <SearchResults data={data} control={control} label="Search" />
</div>;
```

- It only shows; what fits and in which order is up to whoever searches, such as `searchList()` or your server.
- Each group begins with five results and "Show all 12"; with a filter the whole group shows, at most 100.
- Results are real links, so a middle click opens a new tab. `external` ones open there by themselves and the window stays.
- `value` stands in the list for everybody who sees it: never give it a password, token or key.
- On a narrow screen the preview is left out and a tap opens at once.

## Picker

One way to pick from a long list, the same in every app: a person, an organisation for a link field, a view for the start page. Learned once, it works everywhere.

![Picker: a view for the start page, inline and searched; a company with "+ Create …"](../../docs/screenshots/showcase/picker-de.png)

```tsx
import "@basis-app/ui/picker.css";
import { Picker, PICKER_TEXTS_DE } from "@basis-app/ui";

<Picker
  groups={[
    {
      title: "Ablage",
      items: [
        { id: "vehicles", label: "Fahrzeuge", icon: <CarIcon /> },
        { id: "inspections", label: "Prüfberichte", depth: 1, icon: <CheckIcon /> },
      ],
    },
    {
      title: "Organisationen",
      items: organisations.map((o) => ({ id: o.id, label: o.name, hint: o.kind })),
    },
  ]}
  suggestions={recent}
  value={chosen}
  onPick={(item) => setChosen(item.id)}
  onCreate={(text) => openNewOrganisation(text)}
  texts={{ ...PICKER_TEXTS_DE, label: "Prüfstelle wählen", search: "Prüfstelle suchen …" }}
/>;
```

- **Search** on top filters while typing; case and accents do not matter, every word must fit the label, the `hint` or a keyword.
- **Groups** with headings in small capitals, like the navigation; `depth` indents an entry below the one before it, and a nested entry that fits keeps its parents visible (quiet) so the person sees where it belongs. `icon` puts the navigation's symbol before an entry.
- **Suggestions** (`suggestions`) stand on top under "Vorschläge" while nothing is typed; while searching they are left out, so no entry stands twice.
- **"+ … anlegen"** (`onCreate`) is the last line when nothing fits (`create="always"`: always), and hands over the typed text. Where there is more than one thing to create (e.g. a person or an organisation), `actions` puts the app's own lines last, whatever is typed; they come through `onPick`, do not count as found ("Nichts gefunden" stands above them) and wait for the arrow keys.
- **Keyboard and screen readers:** a WAI-ARIA combobox with a listbox; ↓/↑ move (wrapping, over headings and `disabled` entries), Enter picks (while typing the entry called like the search, else one that begins with it, else the first that fits), Esc closes and then clears the search; the number of entries found is read out. The chosen entry (`value`) carries a tick.
- **One value in a form** (`showValue`): the field shows the chosen entry like a drop-down list, opens at it, and typing replaces it; leaving without a choice brings it back. Put other names, such as those in other languages, into `keywords`.
- **Name:** `texts.label` names the field and the list; in a form whose field already has a visible `<label>`, `labelledBy` (the label's id) names both instead, so screen readers read what the person sees.
- **Drop-down or inline:** without `inline` the list opens below the field on focus (above it when there is no room below, e.g. at the end of a page or dialog; it is cut to the room there and scrolls); with `inline` it stands below the field at once (in a dialog or side panel), `--ba-picker-height` limits its height.
- **Phone:** rows and the search field at least 44 px high, and a 16 px field (no zoom) on touch screens.
- **Large or remote lists:** `filter={false}` with `query`/`onQueryChange` lets the app search itself (e.g. on the server); `busy` shows "Wird geladen …", `foot` a quiet line such as "312 insgesamt – tippe, um einzugrenzen".
- `picker.css` needs only the `--ba-*` tokens, with fallbacks, so an app with its own design can set the few it uses. `pickerRows()` gives the rows without React, for tests or an app's own list.

## Automations as cards

One vertical page instead of a free canvas: when, and, then, else. Each card reads like a sentence.

![CardFlow: when, and, then and else as sentences, with the choice open at a value](../../docs/screenshots/showcase/cards-de.png)

```tsx
import "@basis-app/ui/cards.css";
import "@basis-app/ui/dialog.css"; // for the catalogue
import "@basis-app/ui/picker.css";
import { duplicateCard, moveCard, removeCard, sentenceParts } from "@basis-app/rules";
import { CARD_FLOW_TEXTS_DE, CardChoices, CardFlow } from "@basis-app/ui";

<CardFlow
  label="Automatisierung"
  texts={CARD_FLOW_TEXTS_DE}
  lanes={[
    {
      id: "do",
      title: "Dann",
      moves: "steps", // moves freely between lanes with the same word
      add: "Karte hinzufügen",
      cards: lanes.do.map((card) => ({
        id: card.id,
        name: "Aufgabe geben",
        // "Gib {who} die Aufgabe {text}." from the language file
        sentence: sentenceParts(t("card.task")).map((part) =>
          "text" in part
            ? part.text
            : {
                id: part.value,
                label: "Wer bekommt sie?",
                text: nameOf(card, part.value),
                edit: (close) => (
                  <CardChoices options={people} onPick={(id) => (change(card, id), close())} />
                ),
              },
        ),
      })),
    },
  ]}
  onAdd={openCatalog}
  onMove={(from, to) => setLanes(moveCard(lanes, from, to))}
  onDuplicate={(place) => setLanes(duplicateCard(lanes, place, withNewId))}
  onRemove={(place) => setLanes(removeCard(lanes, place))}
  onTestFrom={testFrom}
/>;
```

- **Values** are highlighted; a click opens a small choice right there (`edit`), on a phone a sheet at the bottom edge. `CardChoices` is a short list, `Picker` with `inline` a long one, `wide` gives a text more room. `empty` marks a value still to be chosen; a value without `edit` is plain text.
- **Dragging** by the symbol of a card, with mouse, pen or finger, within a lane and into another one with the same `moves`; the page scrolls along, Esc leaves the card where it is.
- **"…"** does the same without a mouse: up, down, into another lane, duplicate, test from here, delete. The focus follows the card and a screen reader hears where it is now. Only what has a callback is offered; `own: false` keeps a card in place (the one trigger).
- **Passed on:** `outputs` names the values later cards can use. `result` says at the card what a test run did, `problem` what is missing, `extra` holds what does not fit into a sentence.
- **Groups:** a card with a `lane` of its own holds cards one level deep.
- **`CardCatalog`** is the large window behind "add a card": the `Dialog` with the `Picker` inside.
- **Headings:** the lanes are `h3`, or `h2` with `headingLevel={2}`; nested lanes are one level below.
- `cards.css` needs only the `--ba-*` tokens, with fallbacks.

## Tokens

`tokens.css` sets `--ba-*` variables for light and dark (system setting, or `data-ba-scheme="light|dark"` on `<html>`). Colours, font, radius and the z-index layers live only there.

The building blocks size their text in `rem`, so they follow the font size of `<html>`. An app that scales its text with a variable of its own sets `--ba-scale` to it (`--ba-scale: var(--my-scale)`; default 1).

## Building blocks

`import "@basis-app/ui/parts.css";`

| Block                                                                       | What for                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                                                                    | primary (blue), create (green, "+ …"), secondary (border), danger (red on hover and focus), link; `small`, `busy`                                                                                                                          |
| `ActionButton`, `ActionResult`, `ResultBlock`, `buttonLook()`               | a button that carries its whole action: "Running …", outcome and error, locked with a reason, question first; links that look like a button (see below)                                                                                    |
| `CardFlow`, `CardCatalog`, `CardChoices`                                    | an automation as cards that read like sentences, with their catalogue (own `cards.css`, see above)                                                                                                                                         |
| `Tag`                                                                       | a plain mark without border: muted, info, good, warn, bad; `dot`, `small`; a chosen entry with ✕ (`onRemove`, `removeLabel`)                                                                                                               |
| `Count`, `CountPending`                                                     | the number after a navigation entry: amount, waiting, warning, dot; "…" while it is still being counted (`PendingDots` for a tile)                                                                                                         |
| `Tabs`, `TabPanel`                                                          | tabs over one content, arrow keys, count and errors at a tab; a row wider than the screen scrolls to the open tab                                                                                                                          |
| `Disclosure`                                                                | head that opens a section ("Expert mode"), `framed` with `.ba-disclosure-body` below, or a row of a list (`shape="row"`)                                                                                                                   |
| `Icon`                                                                      | one of the family's icons (Lucide shapes, `ICON_SHAPES`, made by `scripts/icons.mjs`), as tall as the text, hidden from screen readers                                                                                                     |
| `Facts`                                                                     | label–value rows at the top of a chosen item                                                                                                                                                                                               |
| `Notice`                                                                    | one calm line with a soft fill: info, good, warn, bad                                                                                                                                                                                      |
| `EntryList`, `ListEntry`                                                    | the list in the middle: "Name · id", tag, quiet line, chosen with an accent bar                                                                                                                                                            |
| `SideNav`                                                                   | views of an area: search (case and accents ignored, `searchOnly` entries), groups with titles, icons, counts, steps, hints, foldable parts, a note, a foot, a head, an own search (`search`), groups as tabs (`tabs`), small marks (`tag`) |
| `Field`, `CheckField`, `FieldGroup`, `ReadOnlyField`                        | the frame around an input: label, error, hint, help, "(optional)"; a check mark, several inputs under one label, a value that cannot be changed and why; `ba-input` for an input elsewhere                                                 |
| `Switch`                                                                    | something is on or off and changes at once: state as a word, waits for a promise, error below                                                                                                                                              |
| `ReloadButton`                                                              | the turning arrow with "Reload", only the arrow where there is little room (`short`, `ba-reload-room`); waits for a promise, ends its round, error below                                                                                   |
| `Menu`                                                                      | a button that opens actions: groups, icons, locked entries with their reason, `danger` last and with a question; a sheet on a phone (see below)                                                                                            |
| `Questions`, `ask()`, `askReason()`, `tell()`                               | the window for questions, instead of the browser's own (see below)                                                                                                                                                                         |
| `Versions`, `httpVersions`                                                  | who changed an entry, when and what; compare two, restore one after saying what will change                                                                                                                                                |
| `DeletedEntries`                                                            | below a list: what was deleted, when and by whom                                                                                                                                                                                           |
| `StartPage`                                                                 | tiles everybody arranges for themselves: move, resize, remove, add, back to the start state; `onChange` gives what to save, `readLayout()` reads it                                                                                        |
| `HelpSign`                                                                  | "?" that opens the fitting place in the manual in a new tab; with `children` a link in words                                                                                                                                               |
| `PackageChip`                                                               | the package an entry comes from, with version and link; `builtIn` for what the app brings                                                                                                                                                  |
| `Person`                                                                    | a name with picture and link; `state` for deactivated, deleted and hidden people, `away` in words                                                                                                                                          |
| `FavouriteStar`                                                             | keeps an entry at hand; changes at once, goes back when saving fails                                                                                                                                                                       |
| `Table`                                                                     | rows that lead to a page, one link each; a list of the first two columns where there is little room; `selection` for check marks; without `href` only to read, and then every column stays on a phone                                      |
| `useSelection`, `RowCheck`                                                  | selecting rows: a range with Shift, all, some; only what the list shows counts                                                                                                                                                             |
| `ListSearch`, `useListSearch`, `FilterCheck`, `FoundIn`, `Marked`, `NoHits` | search above a list: field, filters, number of hits, where it was found, and the way back; `searchList()` and `markWords()` without React                                                                                                  |
| `Tile`, `Tiles`                                                             | a way with a number: `empty` for a 0, `null` while it is counted; rows on a phone                                                                                                                                                          |
| `InfoTile`                                                                  | information on a dashboard with its time (`asOf`) and, with `onReload`, the short reload button at the top right for this tile alone; `href`, `tone`, any content                                                                          |
| `Trend`, `Trends`                                                           | a value now with a small curve of the time before: any data and unit (`format`), gaps for what was not measured, single points by pointer and arrow keys; several side by side                                                             |
| `FillLevel`                                                                 | how full something is: a bar with marks for warning and limit, the state as a word, the numbers below                                                                                                                                      |
| `DateInput`                                                                 | a date with a calendar that shows the week numbers; also a month or a year only (`precision`), standing for its last or first day                                                                                                          |
| `PeriodInput`, `PercentInput`                                               | a number with its unit, as typed; `readCount()` and `readPercent()` make a number of it                                                                                                                                                    |
| `Placeholders`, `usePlaceholders`                                           | placeholders a click writes into a text where the cursor stands, or dragged to their place (`dropAt`)                                                                                                                                      |
| `Segments`                                                                  | two to four equal choices side by side, one is on; `large` as the main question of a page, `stack` on a phone                                                                                                                              |
| `Checks`                                                                    | several of a fixed list: check marks for up to eight, a `MultiPicker` beyond                                                                                                                                                               |
| `MultiPicker`, `CountryPicker`                                              | several of many, what is chosen below; a country by its name in any of its languages (both need `picker.css`)                                                                                                                              |
| `SearchField`                                                               | search with a magnifier: "×" and Esc clear, own placeholder, Enter and Tab for ways of its own                                                                                                                                             |
| `SearchResults`, `useSearchResults`                                         | what a wide search found: groups, filter, preview ([above](#searchresults))                                                                                                                                                                |
| `ColumnHead`, `SectionTitle`, `ButtonRow`, `Card`                           | heads with over-line, small-capital section titles with an action, button rows, quiet cards                                                                                                                                                |
| `SaveBar`, `useDraft`                                                       | the bar at the foot of every form: "… delete" (`remove`, as data with question and lock), "Unsaved changes", discard, main button naming the item, Esc                                                                                     |
| `Picker`                                                                    | pick from a long list: search, groups, indentation, symbols, suggestions, "+ Create …" (own `picker.css`, see above)                                                                                                                       |
| `useSections`, `SectionJumps`, `Section`, `sectionsMemory`                  | sections of a long page that fold, with a jump bar: remembers per device what is open, follows the anchor of the address, names a problem, few sections stand open without a bar                                                           |

### ActionButton

`Button` with everything around the click, so a page does not write "running", errors and results itself.

![ActionButton: an outcome in its row and a lock with its explanation](../../docs/screenshots/showcase/action-button-en.png)

```tsx
<ActionButton
  kind="danger"
  icon={<TrashIcon />}
  texts={ACTION_BUTTON_TEXTS_DE}
  confirm={askWhy} // the app's own dialog; null or false: nothing happens
  locked={
    contracts.length > 0 && { reason: "Two contracts refer to this folder.", entries: contracts }
  }
  onClick={async (_event, why) => {
    await remove(folder, why);
    return { tone: "good", text: "Deleted." };
  }}
>
  Delete folder
</ActionButton>
```

- **Running:** while the promise of `onClick` runs, the button keeps width, name and focus and takes no second click. `busy` does the same from outside.
- **Outcome:** an `ActionOutcome` it returns, or the text of an error, stands below the button (in a `ButtonRow` below all buttons), is announced and scrolls into view. `outcome` sets one from outside; `ActionResult` and `ResultBlock` show results elsewhere.
- **Locked:** `true` means there is nothing to do (pale). A text or a `ButtonLock` means locked for a reason: dashed with a lock, still reachable, a click or the "i" explains it with `entries` and other ways (`instead`).
- **Links** take their look from `buttonLook({ kind })`: `<a href="/new" {...buttonLook({ kind: "create" })}>+ New</a>`; `kind: "link"` reads like a link in the text, `kind: "decision"` is the red button inside a question, never on a page.
- **Own forms** (`kind="own"`: a star, a head of a column) have no frame; the app draws them with `className`.
- An app may set `--ba-button-hover` (a filter), `--ba-button-line` (line height) and `--ba-bad-ink`.

### Questions

`<Questions texts={QUESTION_TEXTS_DE} />` once in the app, near its root. Then `ask()` works everywhere, also outside of components, and resolves to true or false:

```tsx
if (!(await ask({ title: "Delete room?", yes: "Delete room", danger: true }))) return;
```

- `danger`: the button is red, the focus starts on the safe one. `no`, `instead` (a milder way) and `typeToConfirm` (a word to type) are optional.
- `askReason({ …, reasons })` resolves to `{ id, note }`, or null for no. `tell({ title, text })` has a single button.
- Several questions come one after the other. Where no `<Questions />` stands in the page, the browser asks.
- `useDraft` asks through it, `ActionButton` with `confirm={() => ask({ … })}`, and `Menu` for each entry with `danger`.

### Unsaved changes

`useDraft` asks before something unsaved is lost: on Esc, on closing or reloading the page, on a click on a link of the app, and on the browser's back button. It is the same question everywhere, in the words of the save bar.

- **After saving** the app goes on with its router as usual. Only links and the back button are held up.
- **A button that leads away** is no link, so it asks itself: `if (await mayLeave()) router.go("/rooms")`.
- **What opens over the page** loses nothing. "My account" does not ask; give a link of your own the attribute `data-ba-keeps-page`.
- **The back button** needs a browser with the Navigation API. In others it leads back without a question.
- **An app with a guard of its own** switches this one off with `leaveGuard: false`. `useLeaveGuard(changed, { ask })` is the same guard for a form without `useDraft`.

### Menu

```tsx
<Menu
  label="Room"
  texts={MENU_TEXTS_DE}
  items={[
    { id: "rename", label: "Rename", icon: "pencil", run: rename },
    { id: "share", label: "Share", locked: "Only the owner may share." },
    {
      id: "remove",
      label: "Delete",
      danger: { title: "Delete room?", yes: "Delete room" },
      run: remove,
    },
  ]}
/>
```

- `iconOnly` shows "…" and keeps the label as its name. `align` picks the edge, `href` makes an entry a link, `group` gives it a title above.
- An error of `run` is shown in a window. `control` opens the menu from outside, with `open({ x, y })` where the pointer is.

## Dialog

`import "@basis-app/ui/dialog.css";`

| Block                       | What for                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dialog`                    | one window over the blurred page for a flow that needs attention: title, X, scrolling body, footer with hint and buttons; `medium`, `large`; back button closes |
| `DialogSteps`, `DialogStep` | the steps inside: done, running, waiting, failed, and "ask" (a card for the decision only the person can make)                                                  |

When to use it and when not: [the dialog guide](../../docs/guides/dialog.md).

## Signing in again

`ConfirmIdentity` asks in a window over the page when a step needs a fresh sign-in or the sign-in has run out. `confirmingFetch` notices it on any request and sends the refused one again, so nothing set or typed on the page is lost. The Workbench brings the window along; how the server and the app play together stands in the [server guide](../../docs/guides/server.md#4-mount-the-routes).

## Setup

`import "@basis-app/ui/setup.css";` (after `tokens.css` and `parts.css`)

The first start of an app: collect the answers, show them in a summary, and only then set up, stage by stage. Texts come as `SETUP_TEXTS_EN` and `SETUP_TEXTS_DE`.

| Block                                                       | What for                                                                                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `FirstSetup`                                                | the ready assistant every app starts with: language, account, summary, signed in; talks to `firstSetupRoutes` of `@basis-app/server`         |
| `SetupFlow`, `useSetup`                                     | the course without React: answers, which step shows, what is open, the run with its stages, keeping it over a reload; secrets stay in memory |
| `SetupFrame`                                                | the page: brand, steps, title, help; moves the focus to the title of a new step                                                              |
| `StepBar`                                                   | the numbered steps, also for other flows: a done step opens again, a locked one says why; on a phone only the current one has its name       |
| `SetupForm`, `SetupField`, `SetupChoice`, `SetupProblems`   | what a step is made of                                                                                                                       |
| `LanguageStep`, `SetupCodeStep`, `StartStep`, `AccountStep` | the steps every app needs: language, [setup code](../../docs/guides/server.md), new or from a backup, the first account                      |
| `SetupSummaryPart`, `SetupRun`                              | a part of the summary with "Change"; the stages with "Change" and "Try again" at the one that failed                                         |
| `SetupCodeAsk`, `SetupFileButton`, `SetupFileErrors`        | the code asked for once more in the middle; loading a setup file, and its errors with line and field                                         |

How to put them together: [the setup guide](../../docs/guides/setup.md).

## Web pages

`import "@basis-app/ui/web.css";` (after `tokens.css` and `parts.css`)

Static pages of the family: product website, demo overview and package catalogue. Plain HTML, no React. A site sets its brand on `:root` through `--ba-highlight` (step numbers, over-lines), `--ba-deep`, `--ba-deep-ink` and `--ba-deep-muted` (footer and dark header).

| Class                                                | What for                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `ba-site`                                            | on `<body>`: font, ground and link colour                                                    |
| `ba-site-header` (`--deep`)                          | stays at the top while scrolling: `ba-site-brand`, `ba-site-nav`, `__end`                    |
| `ba-site-language`                                   | DE \| EN in the header: the current one as `<span aria-current="true">`, the others as links |
| `ba-site-band` (`--surface`, `--deep`)               | a section of the page; `ba-site-wrap` keeps the content at 1200 px                           |
| `ba-site-split` (`--flip`), `ba-site-stack`          | picture and text side by side, stacking on a phone                                           |
| `ba-site-title`, `-h2`, `-h3`, `-lead`, `-kicker`    | type of a page                                                                               |
| `ba-site-button` (`--primary`, `--small`)            | large buttons and links that look like buttons, at least 44 px high                          |
| `ba-site-grid`, `ba-site-card` (`__media`, `__body`) | cards; `--ba-site-min` sets the smallest card width                                          |
| `ba-site-chip`, `ba-site-code`, `ba-site-checks`     | marks, a link or path in mono, a list with ticks                                             |
| `ba-site-preview`, `ba-site-mosaic`                  | model previews, alone or three in a card                                                     |
| `ba-site-persona`, `ba-site-facts`                   | a persona with quote, numbers in a row                                                       |
| `ba-site-search`                                     | large search field with its button                                                           |
| `ba-site-columns`, `ba-site-tile`                    | the three columns on a static page (left list, tiles in the middle, chosen right)            |
| `ba-site-footer`                                     | the deep band at the end                                                                     |
