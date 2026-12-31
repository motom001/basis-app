# Entering and saving

People should always see whether something is saved. So every form ends with the same bar.

## Save

Change the name and watch the bar.

<!-- example: save-bar -->

- **`useDraft`** compares what is saved with what stands in the form. You do not track it yourself.
- **Leaving with unsaved changes** asks first. The example switches that off with `leaveGuard: false`, a real form leaves it on.
- **`item`** names the thing on the button: "Save room" instead of "Save".
- **`remove`** gives deleting its fixed place on the left, away from saving.

Fields themselves are plain HTML: a `<label>` with an `<input>`. Their border colour is `--ba-input-border`.

## Pick from a long list

For five entries a `<select>` will do. From about ten on, or with groups, take the `Picker`: people type instead of scrolling.

<!-- example: picker -->

Load `@basis-app/ui/picker.css` for it. With `inline` the list is always open, with `onCreate` it offers "+ Create …" when nothing fits. More in the [README](../../../packages/ui/README.md#picker).

## Search

<!-- example: search-field -->

Filter while people type, and show how many entries are left. Upper and lower case and accents must not matter.
