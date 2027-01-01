# Our controls

Everything people click, read and fill in comes from one package, `@basis-app/ui`. Who knows one app of the family finds their way in the next, and a better control reaches every app with a new version. The examples on these pages are the real components: try them, then copy the code below them.

## Which one for what

| You want to …                             | Take                          | Page                                                                       |
| ----------------------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| let people start something                | `Button`                      | [Buttons](buttons.md#kinds)                                                |
| start something that takes time or fails  | `ActionButton`                | [Buttons](buttons.md#a-button-that-says-how-it-went)                       |
| load again what people look at            | `ReloadButton`                | [Buttons](buttons.md#load-again)                                           |
| offer several actions behind one button   | `Menu`                        | [Buttons](buttons.md#several-actions-behind-one-button)                    |
| say how something stands                  | `Notice`                      | [Notices and tags](messages.md#notices)                                    |
| mark an entry or show a number            | `Tag`, `Count`                | [Notices and tags](messages.md#tags-and-numbers)                           |
| let people fill something in              | `Field`, `CheckField`         | [Fields and switches](fields.md#the-frame-of-a-field)                      |
| ask for a date                            | `DateInput`                   | [Fields and switches](fields.md#a-date)                                    |
| ask for a period or a percentage          | `PeriodInput`, `PercentInput` | [Fields and switches](fields.md#a-number-with-its-unit)                    |
| offer placeholders for a template         | `Placeholders`                | [Fields and switches](fields.md#placeholders-in-a-text)                    |
| switch something on or off                | `Switch`                      | [Fields and switches](fields.md#on-and-off)                                |
| let people change something and save it   | `SaveBar` with `useDraft`     | [Entering and saving](forms.md#save)                                       |
| offer two to four equal choices           | `Segments`                    | [Choosing](choosing.md#a-few-equal-choices)                                |
| let people pick several                   | `Checks`, `MultiPicker`       | [Choosing](choosing.md#several-at-once)                                    |
| ask for a country                         | `CountryPicker`               | [Choosing](choosing.md#a-country)                                          |
| let people pick from many things          | `Picker`                      | [Choosing](choosing.md#pick-from-a-long-list)                              |
| show who changed what, and go back        | `Versions`, `DeletedEntries`  | [Saved versions of an entry](versions.md)                                  |
| let people arrange their start page       | `StartPage`                   | [A start page to arrange](start-page.md)                                   |
| say where an entry comes from             | `PackageChip`                 | [Small signs](signs.md#origin-favourite-and-help)                          |
| mark a favourite                          | `FavouriteStar`               | [Small signs](signs.md#origin-favourite-and-help)                          |
| lead to the manual                        | `HelpSign`                    | [Small signs](signs.md#origin-favourite-and-help)                          |
| name a person                             | `Person`                      | [Small signs](signs.md#a-person)                                           |
| show many things in columns               | `Table`                       | [Tables, search and tiles](tables.md#a-table)                              |
| let people select rows                    | `useSelection`, `RowCheck`    | [Tables, search and tiles](tables.md#selecting-rows)                       |
| search a list and show where it was found | `ListSearch`, `useListSearch` | [Tables, search and tiles](tables.md#search-above-a-list)                  |
| show what a wide search found             | `SearchResults`               | [Tables, search and tiles](tables.md#results-of-a-wide-search)             |
| lead somewhere with a number              | `Tile`, `Tiles`               | [Tables, search and tiles](tables.md#tiles-with-a-number)                  |
| show information with its time            | `InfoTile`                    | [Tables, search and tiles](tables.md#a-tile-with-information-and-its-time) |
| show a value and how it was before        | `Trend`, `Trends`             | [Values at a glance](measures.md#a-value-with-the-time-before)             |
| show how full something is                | `FillLevel`                   | [Values at a glance](measures.md#how-full-something-is)                    |
| show values in columns, only to read      | `Table` without `href`        | [Values at a glance](measures.md#a-table-only-to-read)                     |
| offer suggestions while people type       | `Picker`                      | [Entering and saving](forms.md#suggest-something-to-pick)                  |
| only the search field of a list           | `SearchField`                 | [Entering and saving](forms.md#make-a-list-shorter)                        |
| show a list and one entry of it           | `EntryList`, `ListEntry`      | [Lists and tabs](navigation.md#a-list-to-choose-from)                      |
| split one thing into several views        | `Tabs`                        | [Lists and tabs](navigation.md#tabs)                                       |
| show details, and more only when asked    | `Facts`, `Disclosure`         | [Lists and tabs](navigation.md#facts-and-what-is-rarely-needed)            |
| ask before something happens              | `ask()` with `Questions`      | [Windows](dialogs.md#ask-before-something-happens)                         |
| lead through several steps to a decision  | `Dialog` with `DialogSteps`   | [Windows](dialogs.md)                                                      |
| show the views of an area                 | `SideNav`                     | [Lists and tabs](navigation.md#the-views-on-the-left)                      |
| have people put things in order           | `useSort`, `DragHandle`       | [Lists and tabs](navigation.md#put-in-order)                               |
| fold a long page                          | `Section`, `SectionJumps`     | [Long pages and steps](long-pages.md#sections-that-fold)                   |
| lead from start to end on a page          | `StepBar`, `StepActions`      | [Long pages and steps](long-pages.md#steps-from-start-to-end)              |
| have people build an automation           | `CardFlow`, `CardCatalog`     | [Automations](automations.md)                                              |
| show a log                                | `LogLines`, `LogFilter`       | [Logs](logs.md)                                                            |
| build the bar and the columns around it   | `AppBar`, `ThreeColumns`      | [The frame of an app](frame.md)                                            |

The [README of the package](../../../packages/ui/README.md) lists all of them with their options, and the [showcase](https://basis-app.de/showcase/workbench/blocks) shows them inside a running app.

## What holds for all of them

- **Load the styles once:** `tokens.css` first, then `parts.css`; the larger controls have a file of their own, named on their page.
- **Colours only through variables.** A control never brings a colour of its own, so light, dark and the design of an app work everywhere ([Colours and type](colours.md)).
- **Words come from the app.** Where a control speaks itself, it has ready texts in German and English, such as `SAVE_BAR_TEXTS_DE` and `SAVE_BAR_TEXTS_EN`.
- **Mouse, keyboard, finger and screen reader** all work. You do not have to add anything for it, only give names (`label`) where the control asks for them.
- **On a phone** everything to tap is at least 44 × 44 pixels, and every page works from a width of 320 pixels ([Small screens](small-screens.md)).
- **React or Preact.** Preact apps use them through `preact/compat`.

Is something missing? Before you build it in your app, look at [how to contribute](../../../docs/guides/contribute.md): what a second app needs too belongs here.
