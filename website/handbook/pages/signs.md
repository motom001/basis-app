# Small signs

They stand right behind a name and mean the same in every app.

## Origin, favourite and help

<!-- example: signs -->

- **`PackageChip`** says which package an entry comes from, and leads to it. What people made themselves has no chip; what the app brings along carries its name (`builtIn`). In a list whose rows are links, leave `href` out.
- **`FavouriteStar`** keeps something at hand for the person alone. It changes at once, and goes back when `onChange` returns a promise that fails.
- **`HelpSign`** opens the fitting place in the manual in a new tab, so nothing typed is lost. Put it where people hesitate, not on every field: a good `hint` is better than a "?".

Inside a sentence, words are better than a "?": `<HelpSign href="…" about="Backup">More about backups</HelpSign>`.

## A person

<!-- example: person -->

- **`state`** says who may no longer sign in (`deactivated`) and who is gone (`deleted`). Screen readers hear it in words.
- **`hidden`** is for people the reader may not see. The control then writes neither name nor picture into the page. Better still, do not send them to the browser at all.
- **`away`** is a short text of your app and stands behind the name.
- **`picture`** brings the small round picture, with `null` the initials. Within a sentence leave it out.
