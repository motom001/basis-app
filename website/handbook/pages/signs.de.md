# Kleine Zeichen

Sie stehen direkt hinter einem Namen und bedeuten in jeder App dasselbe.

## Herkunft, Favorit und Hilfe

<!-- example: signs -->

- **`PackageChip`** sagt, aus welchem Paket ein Eintrag stammt, und führt dorthin. Selbst Angelegtes hat keinen Chip; was die App mitbringt, trägt ihren Namen (`builtIn`). Sind die Zeilen einer Liste schon Links, lass `href` weg.
- **`FavouriteStar`** legt etwas griffbereit, nur für die Person selbst. Der Stern wechselt sofort und springt zurück, wenn `onChange` ein Promise liefert, das scheitert.
- **`HelpSign`** öffnet die passende Stelle im Handbuch in einem neuen Tab, damit nichts Eingetipptes verloren geht. Setz es dorthin, wo man zögert, nicht an jedes Feld: Ein guter `hint` ist besser als ein „?“.

Mitten im Satz sind Worte besser als ein „?“: `<HelpSign href="…" about="Sicherung">Mehr zur Sicherung</HelpSign>`.

## Eine Person

<!-- example: person -->

- **`state`** sagt, wer sich nicht mehr anmelden darf (`deactivated`) und wen es nicht mehr gibt (`deleted`). Bildschirmleser hören es in Worten.
- **`hidden`** ist für Personen, die man nicht sehen darf. Dann schreibt das Element weder Name noch Bild in die Seite. Noch besser: Schick sie gar nicht erst an den Browser.
- **`away`** ist ein kurzer Text deiner App und steht hinter dem Namen.
- **`picture`** bringt das kleine runde Bild, mit `null` die Initialen. Mitten im Satz lass es weg.
