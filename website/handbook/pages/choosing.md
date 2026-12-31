# Choosing

How many things are there to choose from, and may it be several? That decides which control fits.

| How many           | One of them             | Several of them |
| ------------------ | ----------------------- | --------------- |
| two to four        | `Segments`              | `Checks`        |
| up to about ten    | `<select>` in a `Field` | `Checks`        |
| more, or in groups | `Picker`                | `MultiPicker`   |

## A few equal choices

<!-- example: segments -->

- **It takes effect at once,** without a button for it. Good for the way something is shown or entered.
- **Several contents below each other's heads** are `Tabs`, not segments ([Lists and tabs](navigation.md#tabs)).
- With **`large`** it becomes the main question of a page. **`stack`** puts long choices below each other on a phone.

## Pick from a long list

For five entries a `<select>` will do. From about ten on, or with groups, take the `Picker`: people type instead of scrolling.

<!-- example: picker -->

Load `@basis-app/ui/picker.css` for it. With `inline` the list is always open, with `onCreate` it offers "+ Create …" when nothing fits. More in the [README](../../../packages/ui/README.md#picker).

## Several at once

Pick a few rooms: the list stays open, and what is chosen moves below.

<!-- example: multi-picker -->

- **`Checks`** shows check marks for up to eight entries and turns into a `MultiPicker` beyond that. For lists that grow you do not have to decide.
- **`known`** names what is chosen but not in the list, when your server only sends what fits the search.

## A country

<!-- example: country -->

It finds "Deutschland" as well as "Germany", in the language of the app, in English and in the languages of the country. The value is the code with two letters (ISO 3166-1). `only` limits the list.
