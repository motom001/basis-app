# Entering and saving

People should always see whether something is saved. So every form ends with the same bar.

## Save

Change the name and watch the bar.

<!-- example: save-bar -->

- **`useDraft`** compares what is saved with what stands in the form. You do not track it yourself.
- **Leaving with unsaved changes** asks first. The example switches that off with `leaveGuard: false`, a real form leaves it on.
- **`item`** names the thing on the button: "Save room" instead of "Save".
- **`remove`** gives deleting its fixed place on the left, away from saving.

The fields come from `Field`: [Fields and switches](fields.md).

## Search

<!-- example: search-field -->

Filter while people type, and show how many entries are left. Upper and lower case and accents must not matter.
