# Entering and saving

People should always see whether something is saved. So every form ends with the same bar.

## Save

Change the name and watch the bar.

<!-- example: save-bar -->

- **`useDraft`** compares what is saved with what stands in the form. You do not track it yourself.
- **Leaving with unsaved changes** asks first: on a link, on the back button and on closing the page. The example switches that off with `leaveGuard: false`, a real form leaves it on.
- **`item`** names the thing on the button: "Save room" instead of "Save".
- **`remove`** gives deleting its fixed place on the left, away from saving.

The fields come from `Field`: [Fields and switches](fields.md).

## Search

Two things look alike: a search that makes a list shorter, and a field that suggests something to pick.

| People want to            | Take          | What they see                                 |
| ------------------------- | ------------- | --------------------------------------------- |
| find entries in a list    | `ListSearch`  | the list below gets shorter with every letter |
| pick one thing for a form | `Picker`      | suggestions open below the field              |
| pick several              | `MultiPicker` | suggestions, and what is chosen stands below  |

### Make a list shorter

Type "room", then something that does not exist.

<!-- example: search-field -->

- **Filter while people type** and show how many entries are left. Upper and lower case and accents must not matter; `useListSearch` takes care of it.
- **When nothing fits,** `NoHits` says so and offers the way back.
- Filters and where something was found: [Tables, search and tiles](tables.md#search-above-a-list). `SearchField` is the bare field, for a list you filter yourself.

### Suggest something to pick

Click into the field, type "ro" and pick with the mouse, or with the arrow keys and Enter.

<!-- example: search-suggestions -->

The field then shows what was picked. More about it, and how to pick several: [Choosing](choosing.md#pick-from-a-long-list).
