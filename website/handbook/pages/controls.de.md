# Unsere Bedienelemente

Alles, was Menschen anklicken, lesen und ausfüllen, kommt aus einem Paket: `@basis-app/ui`. Wer eine App der Familie kennt, findet sich in der nächsten zurecht, und ein verbessertes Element kommt mit einer neuen Version in jede App. Die Beispiele auf diesen Seiten sind die echten Komponenten: ausprobieren, dann den Code darunter übernehmen.

## Welches wofür

| Du willst …                                           | Nimm                          | Seite                                                                                         |
| ----------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------- |
| etwas starten lassen                                  | `Button`                      | [Schaltflächen](buttons.de.md#arten)                                                          |
| etwas starten, das dauert oder schiefgehen kann       | `ActionButton`                | [Schaltflächen](buttons.de.md#eine-schaltfläche-die-sagt-wie-es-ausging)                      |
| neu laden, was man gerade ansieht                     | `ReloadButton`                | [Schaltflächen](buttons.de.md#neu-laden)                                                      |
| mehrere Handlungen hinter einer Schaltfläche anbieten | `Menu`                        | [Schaltflächen](buttons.de.md#mehrere-handlungen-hinter-einer-schaltfläche)                   |
| sagen, wie es um etwas steht                          | `Notice`                      | [Hinweise und Marken](messages.de.md#hinweise)                                                |
| einen Eintrag markieren oder eine Zahl zeigen         | `Tag`, `Count`                | [Hinweise und Marken](messages.de.md#marken-und-zahlen)                                       |
| etwas ausfüllen lassen                                | `Field`, `CheckField`         | [Felder und Schalter](fields.de.md#der-rahmen-um-ein-feld)                                    |
| nach einem Datum fragen                               | `DateInput`                   | [Felder und Schalter](fields.de.md#ein-datum)                                                 |
| nach einem Zeitraum oder Prozentwert fragen           | `PeriodInput`, `PercentInput` | [Felder und Schalter](fields.de.md#eine-zahl-mit-einheit)                                     |
| Platzhalter für eine Vorlage anbieten                 | `Placeholders`                | [Felder und Schalter](fields.de.md#platzhalter-in-einem-text)                                 |
| etwas an- oder ausschalten lassen                     | `Switch`                      | [Felder und Schalter](fields.de.md#an-und-aus)                                                |
| etwas ändern und speichern lassen                     | `SaveBar` mit `useDraft`      | [Eingeben und speichern](forms.de.md#speichern)                                               |
| zwei bis vier gleichrangige Wahlen anbieten           | `Segments`                    | [Auswählen](choosing.de.md#wenige-gleichrangige-wahlen)                                       |
| mehrere wählen lassen                                 | `Checks`, `MultiPicker`       | [Auswählen](choosing.de.md#mehrere-auf-einmal)                                                |
| nach einem Land fragen                                | `CountryPicker`               | [Auswählen](choosing.de.md#ein-land)                                                          |
| aus vielen Dingen eines wählen lassen                 | `Picker`                      | [Auswählen](choosing.de.md#aus-einer-langen-liste-wählen)                                     |
| zeigen, wer was geändert hat, und zurückgehen         | `Versions`, `DeletedEntries`  | [Fassungen eines Eintrags](versions.de.md)                                                    |
| die Startseite anpassen lassen                        | `StartPage`                   | [Eine Startseite zum Anpassen](start-page.de.md)                                              |
| sagen, woher ein Eintrag stammt                       | `PackageChip`                 | [Kleine Zeichen](signs.de.md#herkunft-favorit-und-hilfe)                                      |
| einen Favoriten merken                                | `FavouriteStar`               | [Kleine Zeichen](signs.de.md#herkunft-favorit-und-hilfe)                                      |
| zum Handbuch führen                                   | `HelpSign`                    | [Kleine Zeichen](signs.de.md#herkunft-favorit-und-hilfe)                                      |
| eine Person nennen                                    | `Person`                      | [Kleine Zeichen](signs.de.md#eine-person)                                                     |
| viele Dinge in Spalten zeigen                         | `Table`                       | [Tabellen, Suche und Kacheln](tables.de.md#eine-tabelle)                                      |
| Zeilen auswählen lassen                               | `useSelection`, `RowCheck`    | [Tabellen, Suche und Kacheln](tables.de.md#zeilen-auswählen)                                  |
| eine Liste durchsuchen und zeigen, wo etwas steht     | `ListSearch`, `useListSearch` | [Tabellen, Suche und Kacheln](tables.de.md#suche-über-einer-liste)                            |
| zeigen, was eine große Suche gefunden hat             | `SearchResults`               | [Tabellen, Suche und Kacheln](tables.de.md#treffer-einer-großen-suche)                        |
| mit einer Zahl irgendwohin führen                     | `Tile`, `Tiles`               | [Tabellen, Suche und Kacheln](tables.de.md#kacheln-mit-einer-zahl)                            |
| eine Information mit ihrem Stand zeigen               | `InfoTile`                    | [Tabellen, Suche und Kacheln](tables.de.md#eine-kachel-mit-einer-information-und-ihrem-stand) |
| einen Wert und seinen Verlauf zeigen                  | `Trend`, `Trends`             | [Werte auf einen Blick](measures.de.md#ein-wert-mit-seinem-verlauf)                           |
| zeigen, wie voll etwas ist                            | `FillLevel`                   | [Werte auf einen Blick](measures.de.md#wie-voll-etwas-ist)                                    |
| Werte in Spalten zeigen, nur zum Lesen                | `Table` ohne `href`           | [Werte auf einen Blick](measures.de.md#eine-tabelle-nur-zum-lesen)                            |
| beim Tippen Vorschläge anbieten                       | `Picker`                      | [Eingeben und speichern](forms.de.md#etwas-zum-auswählen-vorschlagen)                         |
| nur das Suchfeld einer Liste                          | `SearchField`                 | [Eingeben und speichern](forms.de.md#eine-liste-kürzer-machen)                                |
| eine Liste und einen Eintrag daraus zeigen            | `EntryList`, `ListEntry`      | [Listen und Reiter](navigation.de.md#eine-liste-zum-auswählen)                                |
| eine Sache in mehrere Ansichten teilen                | `Tabs`                        | [Listen und Reiter](navigation.de.md#reiter)                                                  |
| Angaben zeigen und mehr erst auf Wunsch               | `Facts`, `Disclosure`         | [Listen und Reiter](navigation.de.md#angaben-und-was-man-selten-braucht)                      |
| fragen, bevor etwas passiert                          | `ask()` mit `Questions`       | [Fenster](dialogs.de.md#fragen-bevor-etwas-passiert)                                          |
| in Schritten zu einer Entscheidung führen             | `Dialog` mit `DialogSteps`    | [Fenster](dialogs.de.md)                                                                      |
| die Ansichten eines Bereichs zeigen                   | `SideNav`                     | [Listen und Reiter](navigation.de.md#die-ansichten-links)                                     |
| etwas sortieren lassen                                | `useSort`, `DragHandle`       | [Listen und Reiter](navigation.de.md#sortieren)                                               |
| eine lange Seite aufklappbar machen                   | `Section`, `SectionJumps`     | [Lange Seiten und Schritte](long-pages.de.md#abschnitte-zum-aufklappen)                       |
| auf einer Seite durch Schritte führen                 | `StepBar`, `StepActions`      | [Lange Seiten und Schritte](long-pages.de.md#schritte-von-anfang-bis-ende)                    |
| eine Automatisierung bauen lassen                     | `CardFlow`, `CardCatalog`     | [Automatisierungen](automations.de.md)                                                        |
| ein Protokoll zeigen                                  | `LogLines`, `LogFilter`       | [Protokolle](logs.de.md)                                                                      |
| die Leiste und die Spalten drumherum bauen            | `AppBar`, `ThreeColumns`      | [Der Rahmen einer App](frame.de.md)                                                           |

Das [README des Pakets](../../../packages/ui/README.de.md) nennt alle mit ihren Einstellungen und die [Vorführung](https://basis-app.de/showcase/workbench/blocks) zeigt sie in einer laufenden App.

## Was für alle gilt

- **Stile einmal laden:** zuerst `tokens.css`, dann `parts.css`. Größere Elemente haben eine eigene Datei, sie steht auf ihrer Seite.
- **Farben nur über Variablen.** Kein Element bringt eine eigene Farbe mit. Darum funktionieren hell, dunkel und das Design einer App überall ([Farben und Schrift](colours.de.md)).
- **Die Worte kommen aus der App.** Wo ein Element selbst spricht, gibt es fertige Texte auf Deutsch und Englisch, etwa `SAVE_BAR_TEXTS_DE` und `SAVE_BAR_TEXTS_EN`.
- **Maus, Tastatur, Finger und Bildschirmleser** funktionieren alle. Dafür musst du nichts tun, außer Namen anzugeben (`label`), wo das Element danach fragt.
- **Auf dem Handy** ist alles zum Antippen mindestens 44 × 44 Pixel groß, und jede Seite funktioniert ab 320 Pixeln Breite ([Kleine Bildschirme](small-screens.de.md)).
- **React oder Preact.** Preact-Apps nutzen sie über `preact/compat`.

Fehlt etwas? Bevor du es in deiner App baust, sieh dir an, [wie du etwas beiträgst](../../../docs/guides/contribute.de.md): Was auch eine zweite App braucht, gehört hierher.
