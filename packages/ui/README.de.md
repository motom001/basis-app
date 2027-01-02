# @basis-app/ui

[English](README.de.md) · **Deutsch**

Gestaltung und Bedienelemente, gemeinsam für alle Apps der Familie.

## Was steckt drin?

- **Das Aussehen:** Farben, Schrift und Ebenen als Variablen, hell und dunkel.
- **Der Rahmen:** die Leiste oben (`AppBar`), drei Spalten mit verschiebbaren Linien (`ThreeColumns`), die Navigation (`SideNav`).
- **Die Bedienelemente:** Schaltflächen, Felder, Listen, Tabellen, Suche, Fenster, Hinweise, Speicherleiste und mehr, zum Ausprobieren im [Handbuch](../../website/handbook/pages/controls.de.md).
- **Ganze Stücke,** die viele Apps brauchen: der erste Start, eine Startseite zum Anpassen, Fassungen, Automatisierungen als Karten.
- **Stile für Webseiten** ohne React (`web.css`).

## Wofür ist es?

Wer eine App der Familie kennt, findet sich in der nächsten zurecht. Außerdem löst das Paket einmal, was sonst jede App neu lösen müsste: Bedienung mit Tastatur und Bildschirmleser, Handy, hell und dunkel.

## Wann brauchst du es?

- **Immer, sobald deine App Seiten hat.** Auch die Werkbank ist daraus gebaut.
- **Für eine statische Webseite** reichen die Stile, ohne React.
- **Nicht** für ein Programm ohne Seiten.

Fang mit der Tabelle der [Bausteine](#bausteine) an. Bevor du ein eigenes Bedienelement baust, schau, ob hier schon eines passt.

## Einbauen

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

Links die Ansichten, in der Mitte eine Liste, rechts der gewählte Eintrag. Auf den Linien dazwischen sitzen zwei Griffe:

- **Ziehen** oder **←/→** ändert die Breite; der rechte Griff verschiebt die Linie zwischen Liste und gewähltem Eintrag.
- **Antippen**, **Enter** oder **Leertaste** klappt die Spalte weg; ein beschrifteter Reiter am Rand öffnet sie wieder.
- **Pos1** oder ein **Doppelklick** stellt die übliche Breite wieder her.
- Ziehen lässt sich die ganze Linie zwischen zwei Spalten, nicht nur der Griff. Mit der Tastatur: Pfeiltasten (mit Umschalt in größeren Schritten), Pos1 für die übliche Breite, Ende für die größte.
- `usual={(windowWidth) => ({ … })}` ändert die üblichen Breiten einer Stelle oder beginnt mit einer weggeklappten Spalte, bis die Person etwas ändert: `{ leftFolded: windowWidth <= 1023 }`.
- Breiten gelten je Stelle, Person und Gerät (`localStorage`). `resetThreeColumns()` vergisst sie.
- Bis 767 px (`narrowUpTo`) stehen die Spalten untereinander, ohne Griffe.
- `middle={false}` oder `right={false}` lässt zwei Spalten übrig.

Die Komponente nutzt die API von React. Preact-Apps leiten `react` auf `preact/compat` um.

## AppBar

Die Leiste oben in jeder App: Logo und Name, der Arbeitsbereich der App neben der Werkbank, eine große Suche in der Mitte, auf Wunsch eine Hauptaktion und ein Kontomenü.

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

- Die App benennt ihren Arbeitsbereich und bringt ihre eigene Suche mit; lass `search` weg, wo ein Bereich keine hat. „/“ springt in das Feld, Esc leert es, Enter ruft `onEnter` auf. Bis 600 px ist nur die Lupe zu sehen.
- `account` ist freiwillig: Eine App ohne Anmeldung lässt es weg, dann gibt es kein Menü. Mit `adminMode` bietet das Menü „{App} verwalten“ oder „Verwaltung beenden“ an (der Verwaltungsmodus von `@basis-app/server`); `items` ergänzt eigene Einträge der App, `report` und `about` die beiden, die jede App hat: „Fehler melden“ und „Über {App}“, mit `ReportDialog` und `AboutDialog` aus `@basis-app/workbench`.
- `search.scope` zeigt, wo die Suche sucht, und lässt es ändern: `label`, `value`, `onChange` und `choices`, das Weiteste zuerst. Die Rücktaste im leeren Feld geht zum ersten zurück.
- Mit `results` stehen die Treffer unter dem Feld, solange etwas getippt ist: eine kurze Liste (`items`) oder mit `groups` das breite Fenster von [`SearchResults`](#searchresults). Die Pfeiltasten wählen, Enter oder ein Klick öffnet den Link, Esc und ein Klick daneben räumen es weg.
- Beim Konto steht ein kleines rundes Bild (`picture`) oder die Initialen (`Avatar`, `initials`); mit `id` behalten die Initialen ihre Farbe, wenn sich der Name ändert.
- `AdminModeBar` steht über der Leiste, solange der Verwaltungsmodus läuft: rot mit dem Grund im Arbeitsbereich, eine ruhige Zeile mit den restlichen Minuten (`quiet`) in der Werkbank und in Mein Konto.
- Die Leiste enthält gewöhnliche Links; wie sie sich öffnen, entscheidet der Router der App.

## SearchResults

Das Fenster mit dem, was eine Suche gefunden hat: Gruppen mit ihrer Anzahl, ein Filter darüber, die Suchwörter markiert und neben der Liste eine Vorschau des gewählten Treffers. `AppBar` zeigt es, wenn ihre `results` `groups` haben; mit `useSearchResults` steht es unter einem eigenen Feld.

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

- Es zeigt nur an. Was passt und in welcher Reihenfolge, bestimmt, wer sucht, etwa `searchList()` oder dein Server.
- Jede Gruppe beginnt mit fünf Treffern und „Alle 12 zeigen“; mit Filter steht die ganze Gruppe da, höchstens 100.
- Treffer sind echte Links, ein Mittelklick öffnet also einen neuen Tab. Die mit `external` öffnen von selbst dort, und das Fenster bleibt.
- `value` steht für alle sichtbar in der Liste: nie ein Passwort, Token oder Schlüssel.
- Auf einem schmalen Bildschirm fällt die Vorschau weg, und ein Tipp öffnet sofort.

## Picker

Ein Weg, aus einer langen Liste zu wählen, in jeder App gleich: eine Person, eine Organisation für ein Verknüpfungsfeld, eine Ansicht für die Startseite. Einmal gelernt, überall bekannt.

![Picker: eine Ansicht für die Startseite, offen und durchsucht; eine Firma mit „+ … anlegen“](../../docs/screenshots/showcase/picker-de.png)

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

- **Die Suche** oben filtert beim Tippen; Groß- und Kleinschreibung und Akzente sind egal, jedes Wort muss zur Beschriftung, zum `hint` oder zu einem Stichwort passen.
- **Gruppen** haben Überschriften in Kapitälchen, wie die Navigation; `depth` rückt einen Eintrag unter den vorigen ein. Passt ein eingerückter Eintrag, bleiben die darüber blass sichtbar, damit man sieht, wohin er gehört. `icon` stellt das Symbol der Navigation davor.
- **Vorschläge** (`suggestions`) stehen oben unter „Vorschläge“, solange nichts getippt ist; beim Suchen fallen sie weg, damit kein Eintrag doppelt steht.
- **„+ … anlegen“** (`onCreate`) ist die letzte Zeile, wenn nichts passt (`create="always"`: immer), und übergibt den getippten Text. Gibt es mehr als eines anzulegen (etwa eine Person oder eine Organisation), stellt `actions` eigene Zeilen der App ans Ende, egal was getippt ist. Sie kommen über `onPick` an, zählen nicht als Treffer („Nichts gefunden“ steht darüber) und warten auf die Pfeiltasten.
- **Tastatur und Bildschirmleser:** eine Combobox mit Listbox nach WAI-ARIA; ↓/↑ bewegen (im Kreis, über Überschriften und `disabled`-Einträge hinweg), Enter wählt (beim Tippen den Eintrag, der genau so heißt, sonst einen, der so beginnt, sonst den ersten passenden), Esc schließt und leert dann die Suche; die Zahl der Treffer wird vorgelesen. Der gewählte Eintrag (`value`) trägt ein Häkchen.
- **Ein Wert in einem Formular** (`showValue`): Das Feld zeigt den gewählten Eintrag wie eine Auswahlliste und öffnet sich bei ihm, Tippen ersetzt ihn; wer ohne Wahl geht, behält ihn. Andere Namen, etwa in anderen Sprachen, gehören in `keywords`.
- **Name:** `texts.label` benennt Feld und Liste. Hat das Feld in einem Formular schon ein sichtbares `<label>`, benennt `labelledBy` (dessen id) beides, damit Bildschirmleser dasselbe vorlesen, was zu sehen ist.
- **Aufklappend oder offen:** Ohne `inline` öffnet sich die Liste beim Hineingehen unter dem Feld (darüber, wenn unten kein Platz ist, etwa am Ende einer Seite oder eines Fensters; sie wird auf den Platz gekürzt und scrollt). Mit `inline` steht sie sofort unter dem Feld (in einem Fenster oder einer Seitenspalte), `--ba-picker-height` begrenzt ihre Höhe.
- **Handy:** Zeilen und Suchfeld mindestens 44 px hoch, und auf Touchscreens ein Feld mit 16 px Schrift (kein Zoom).
- **Große oder entfernte Listen:** Mit `filter={false}` und `query`/`onQueryChange` sucht die App selbst (etwa auf dem Server); `busy` zeigt „Wird geladen …“, `foot` eine ruhige Zeile wie „312 insgesamt – tippe, um einzugrenzen“.
- `picker.css` braucht nur die `--ba-*`-Werte und hat Ersatz dafür; eine App mit eigener Gestaltung kann also die wenigen setzen, die es nutzt. `pickerRows()` liefert die Zeilen ohne React, für Tests oder eine eigene Liste der App.

## Automatisierungen als Karten

Eine Seite von oben nach unten statt einer freien Fläche: wenn, und, dann, sonst. Jede Karte liest sich wie ein Satz.

![CardFlow: wenn, und, dann und sonst als Sätze, mit der offenen Auswahl an einem Wert](../../docs/screenshots/showcase/cards-de.png)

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

- **Werte** sind hervorgehoben; ein Klick öffnet genau dort eine kleine Auswahl (`edit`), auf dem Handy ein Blatt am unteren Rand. `CardChoices` ist eine kurze Liste, `Picker` mit `inline` eine lange, `wide` gibt einem Text mehr Platz. `empty` kennzeichnet einen Wert, der noch fehlt; ein Wert ohne `edit` ist einfacher Text.
- **Ziehen** am Symbol einer Karte, mit Maus, Stift oder Finger, innerhalb einer Spur und in eine andere mit demselben `moves`; die Seite scrollt mit, Esc lässt die Karte, wo sie ist.
- **„…“** kann dasselbe ohne Maus: nach oben, nach unten, in eine andere Spur, duplizieren, ab hier testen, löschen. Der Fokus folgt der Karte, und ein Bildschirmleser sagt, wo sie jetzt ist. Angeboten wird nur, wofür es eine Funktion gibt; `own: false` hält eine Karte an ihrem Platz (den einen Auslöser).
- **Weitergegeben:** `outputs` nennt die Werte, die spätere Karten benutzen können. `result` sagt an der Karte, was ein Testlauf getan hat, `problem`, was fehlt, und `extra` nimmt auf, was nicht in einen Satz passt.
- **Gruppen:** Eine Karte mit eigener `lane` enthält Karten, eine Ebene tief.
- **`CardCatalog`** ist das große Fenster hinter „Karte hinzufügen“: der `Dialog` mit dem `Picker` darin.
- **Überschriften:** Die Spuren sind `h3`, mit `headingLevel={2}` `h2`; innere Spuren liegen eine Ebene darunter.
- `cards.css` braucht nur die `--ba-*`-Werte und hat Ersatz dafür.

## Gestaltungswerte

`tokens.css` setzt die Variablen `--ba-*` für hell und dunkel (nach der Einstellung des Systems oder `data-ba-scheme="light|dark"` an `<html>`). Farben, Schrift, Rundung und die z-index-Ebenen stehen nur dort.

Die Bausteine messen ihre Schrift in `rem`, sie folgen also der Schriftgröße von `<html>`. Eine App, die ihre Schrift mit einer eigenen Variable vergrößert, setzt `--ba-scale` darauf (`--ba-scale: var(--my-scale)`; Vorgabe 1).

## Bausteine

`import "@basis-app/ui/parts.css";`

| Baustein                                                                    | Wofür                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                                    | Hauptaktion (blau), Anlegen (grün, „+ …“), Nebenaktion (Rand), Gefahr (rot unter Maus und Fokus), Link; `small`, `busy`                                                                                                                                                                 |
| `ActionButton`, `ActionResult`, `ResultBlock`, `buttonLook()`               | eine Schaltfläche, die ihre ganze Aktion trägt: „Läuft …“, Ergebnis und Fehler, gesperrt mit Grund, erst die Frage; Links, die wie eine Schaltfläche aussehen (siehe unten)                                                                                                             |
| `CardFlow`, `CardCatalog`, `CardChoices`                                    | eine Automatisierung aus Karten, die sich wie Sätze lesen, mit ihrem Katalog (eigene `cards.css`, siehe oben)                                                                                                                                                                           |
| `Tag`                                                                       | eine einfache Marke ohne Rand: blass, Info, gut, Warnung, schlecht; `dot`, `small`; ein gewählter Eintrag mit ✕ (`onRemove`, `removeLabel`)                                                                                                                                             |
| `Count`, `CountPending`                                                     | die Zahl hinter einem Eintrag der Navigation: Menge, wartend, Warnung, Punkt; „…“, solange noch gezählt wird (`PendingDots` für eine Kachel)                                                                                                                                            |
| `Tabs`, `TabPanel`                                                          | Reiter über einem Inhalt, Pfeiltasten, Zahl und Fehler am Reiter; ist die Reihe breiter als der Bildschirm, scrollt sie zum offenen Reiter                                                                                                                                              |
| `Disclosure`                                                                | ein Kopf, der einen Abschnitt öffnet („Expertenmodus“), `framed` mit `.ba-disclosure-body` darunter oder als Zeile einer Liste (`shape="row"`)                                                                                                                                          |
| `Icon`                                                                      | eines der Symbole der Familie (Formen von Lucide, `ICON_SHAPES`, erzeugt von `scripts/icons.mjs`), so hoch wie die Schrift, für Bildschirmleser verborgen                                                                                                                               |
| `Facts`                                                                     | Zeilen aus Bezeichnung und Wert oben bei einem gewählten Eintrag                                                                                                                                                                                                                        |
| `Notice`                                                                    | eine ruhige Zeile mit zarter Fläche: Info, gut, Warnung, schlecht                                                                                                                                                                                                                       |
| `EntryList`, `ListEntry`                                                    | die Liste in der Mitte: „Name · Kennung“, Marke, ruhige Zeile, der gewählte Eintrag mit farbigem Balken                                                                                                                                                                                 |
| `SideNav`                                                                   | Ansichten eines Bereichs: Suche (Groß- und Kleinschreibung und Akzente egal, `searchOnly`-Einträge), Gruppen mit Titeln, Symbole, Zahlen, Stufen, Hinweise, wegklappbare Teile, eine Notiz, Fuß, Kopf, eine eigene Suche (`search`), Gruppen als Reiter (`tabs`), kleine Marken (`tag`) |
| `Field`, `CheckField`, `FieldGroup`, `ReadOnlyField`                        | der Rahmen um eine Eingabe: Beschriftung, Fehler, Hinweis, Hilfe, „(optional)“; ein Häkchen, mehrere Eingaben unter einer Beschriftung, ein fester Wert mit dem Grund dafür; `ba-input` für eine Eingabe an anderer Stelle                                                              |
| `Switch`                                                                    | etwas ist an oder aus und ändert sich sofort: Zustand als Wort, wartet auf ein Promise, Fehler darunter                                                                                                                                                                                 |
| `ReloadButton`                                                              | der drehende Pfeil mit „Neu laden“, bei wenig Platz nur der Pfeil (`short`, `ba-reload-room`); wartet auf ein Promise, beendet seine Runde, Fehler darunter                                                                                                                             |
| `Menu`                                                                      | eine Schaltfläche, die Aktionen öffnet: Gruppen, Symbole, gesperrte Einträge mit Grund, `danger` zuletzt und mit Frage; auf dem Handy ein Blatt (siehe unten)                                                                                                                           |
| `Questions`, `ask()`, `askReason()`, `tell()`                               | das Fenster für Fragen, statt des Fensters vom Browser (siehe unten)                                                                                                                                                                                                                    |
| `Versions`, `httpVersions`                                                  | wer einen Eintrag wann und wie geändert hat; zwei vergleichen, eine wiederherstellen, mit Ansage, was sich ändert                                                                                                                                                                       |
| `DeletedEntries`                                                            | unter einer Liste: was gelöscht wurde, wann und von wem                                                                                                                                                                                                                                 |
| `StartPage`                                                                 | Kacheln, die sich jeder selbst anordnet: verschieben, Größe ändern, entfernen, hinzufügen, zurück zum Anfang; `onChange` liefert, was zu speichern ist, `readLayout()` liest es                                                                                                         |
| `HelpSign`                                                                  | „?“, das die passende Stelle im Handbuch in einem neuen Tab öffnet; mit `children` ein Link in Worten                                                                                                                                                                                   |
| `PackageChip`                                                               | das Paket, aus dem ein Eintrag kommt, mit Version und Link; `builtIn` für das, was die App mitbringt                                                                                                                                                                                    |
| `Person`                                                                    | ein Name mit Bild und Link; `state` für deaktivierte, gelöschte und verborgene Personen, `away` in Worten                                                                                                                                                                               |
| `FavouriteStar`                                                             | hält einen Eintrag griffbereit; ändert sich sofort und springt zurück, wenn das Speichern fehlschlägt                                                                                                                                                                                   |
| `Table`                                                                     | Zeilen, die zu einer Seite führen, mit je einem Link; bei wenig Platz eine Liste der ersten zwei Spalten; `selection` für Häkchen; ohne `href` nur zum Lesen, dann bleibt auf dem Handy jede Spalte                                                                                     |
| `useSelection`, `RowCheck`                                                  | Zeilen auswählen: ein Bereich mit Umschalt, alle, einige; es zählt nur, was die Liste zeigt                                                                                                                                                                                             |
| `ListSearch`, `useListSearch`, `FilterCheck`, `FoundIn`, `Marked`, `NoHits` | Suche über einer Liste: Feld, Filter, Zahl der Treffer, wo etwas gefunden wurde, und der Weg zurück; `searchList()` und `markWords()` ohne React                                                                                                                                        |
| `Tile`, `Tiles`                                                             | ein Weg mit einer Zahl: `empty` für eine 0, `null`, solange gezählt wird; auf dem Handy Zeilen                                                                                                                                                                                          |
| `InfoTile`                                                                  | eine Information auf einem Dashboard mit ihrem Stand (`asOf`) und, mit `onReload`, der Kurzform von „Neu laden“ oben rechts nur für diese Kachel; `href`, `tone`, beliebiger Inhalt                                                                                                     |
| `Trend`, `Trends`                                                           | ein Wert jetzt mit kleiner Kurve der Zeit davor: beliebige Daten und Einheit (`format`), Lücken für nicht Gemessenes, einzelne Punkte mit Zeiger und Pfeiltasten; mehrere nebeneinander                                                                                                 |
| `FillLevel`                                                                 | wie voll etwas ist: ein Balken mit Marken für Warnung und Grenze, der Zustand als Wort, die Zahlen darunter                                                                                                                                                                             |
| `DateInput`                                                                 | ein Datum mit Kalender, der die Kalenderwochen zeigt; auch nur ein Monat oder Jahr (`precision`), das für seinen letzten oder ersten Tag steht                                                                                                                                          |
| `PeriodInput`, `PercentInput`                                               | eine Zahl mit ihrer Einheit, so wie getippt; `readCount()` und `readPercent()` machen eine Zahl daraus                                                                                                                                                                                  |
| `Placeholders`, `usePlaceholders`                                           | Platzhalter, die ein Klick an die Stelle des Cursors in einen Text schreibt oder die man an ihren Platz zieht (`dropAt`)                                                                                                                                                                |
| `Segments`                                                                  | zwei bis vier gleichrangige Wahlen nebeneinander, eine ist an; `large` als Hauptfrage einer Seite, `stack` auf dem Handy                                                                                                                                                                |
| `Checks`                                                                    | mehrere aus einer festen Liste: Häkchen bei bis zu acht, darüber ein `MultiPicker`                                                                                                                                                                                                      |
| `MultiPicker`, `CountryPicker`                                              | mehrere aus vielen, das Gewählte steht darunter; ein Land über seinen Namen in jeder seiner Sprachen (beide brauchen `picker.css`)                                                                                                                                                      |
| `SearchField`                                                               | Suche mit Lupe: „×“ und Esc leeren, eigener Platzhalter, Enter und Tab für eigene Wege                                                                                                                                                                                                  |
| `SearchResults`, `useSearchResults`                                         | was eine große Suche gefunden hat: Gruppen, Filter, Vorschau ([oben](#searchresults))                                                                                                                                                                                                   |
| `ColumnHead`, `SectionTitle`, `ButtonRow`, `Card`                           | Köpfe mit Oberzeile, Abschnittstitel in Kapitälchen mit einer Aktion, Reihen von Schaltflächen, ruhige Karten                                                                                                                                                                           |
| `SaveBar`, `useDraft`                                                       | die Leiste am Fuß jedes Formulars: „… löschen“ (`remove`, als Daten mit Frage und Sperre), „Ungespeicherte Änderungen“, verwerfen, die Hauptschaltfläche mit dem Namen des Eintrags, Esc                                                                                                |
| `Picker`                                                                    | aus einer langen Liste wählen: Suche, Gruppen, Einrückung, Symbole, Vorschläge, „+ … anlegen“ (eigene `picker.css`, siehe oben)                                                                                                                                                         |
| `useSections`, `SectionJumps`, `Section`, `sectionsMemory`                  | Abschnitte einer langen Seite, die sich wegklappen lassen, mit Sprungleiste: merkt sich je Gerät, was offen ist, folgt dem Anker der Adresse, nennt ein Problem; wenige Abschnitte stehen offen, ohne Leiste                                                                            |

### ActionButton

`Button` mit allem, was zu einem Klick gehört. Eine Seite muss „läuft“, Fehler und Ergebnisse also nicht selbst schreiben.

![ActionButton: ein Ergebnis in seiner Reihe und eine Sperre mit ihrer Erklärung](../../docs/screenshots/showcase/action-button-en.png)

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

- **Läuft:** Solange das Promise von `onClick` läuft, behält die Schaltfläche Breite, Namen und Fokus und nimmt keinen zweiten Klick an. `busy` macht dasselbe von außen.
- **Ergebnis:** Ein zurückgegebenes `ActionOutcome` oder der Text eines Fehlers steht unter der Schaltfläche (in einer `ButtonRow` unter allen), wird vorgelesen und in den Blick gescrollt. `outcome` setzt eines von außen; `ActionResult` und `ResultBlock` zeigen Ergebnisse an anderer Stelle.
- **Gesperrt:** `true` heißt, es gibt nichts zu tun (blass). Ein Text oder ein `ButtonLock` heißt, aus einem Grund gesperrt: gestrichelt mit Schloss, weiter erreichbar; ein Klick oder das „i“ erklärt es, mit `entries` und anderen Wegen (`instead`).
- **Links** bekommen ihr Aussehen von `buttonLook({ kind })`: `<a href="/new" {...buttonLook({ kind: "create" })}>+ Neu</a>`; `kind: "link"` liest sich wie ein Link im Text, `kind: "decision"` ist die rote Schaltfläche in einer Frage, nie auf einer Seite.
- **Eigene Formen** (`kind="own"`: ein Stern, ein Spaltenkopf) haben keinen Rahmen; die App zeichnet sie mit `className`.
- Eine App kann `--ba-button-hover` (ein Filter), `--ba-button-line` (Zeilenhöhe) und `--ba-bad-ink` setzen.

### Fragen

`<Questions texts={QUESTION_TEXTS_DE} />` steht einmal in der App, nahe an ihrer Wurzel. Dann geht `ask()` überall, auch außerhalb von Komponenten, und liefert true oder false:

```tsx
if (!(await ask({ title: "Delete room?", yes: "Delete room", danger: true }))) return;
```

- `danger`: Die Schaltfläche ist rot, der Fokus beginnt auf der sicheren. `no`, `instead` (ein milderer Weg) und `typeToConfirm` (ein Wort zum Eintippen) sind freiwillig.
- `askReason({ …, reasons })` liefert `{ id, note }`, oder null für Nein. `tell({ title, text })` hat nur eine Schaltfläche.
- Mehrere Fragen kommen nacheinander. Steht kein `<Questions />` in der Seite, fragt der Browser.
- `useDraft` fragt darüber, `ActionButton` mit `confirm={() => ask({ … })}` und `Menu` bei jedem Eintrag mit `danger`.

### Ungespeicherte Änderungen

`useDraft` fragt, bevor etwas Ungespeichertes verloren geht: bei Esc, beim Schließen oder Neuladen der Seite, beim Klick auf einen Link der App und bei der Zurück-Taste des Browsers. Es ist überall dieselbe Frage, mit den Worten der Speicherleiste.

- **Nach dem Speichern** geht die App wie gewohnt mit ihrem Router weiter. Aufgehalten werden nur Links und die Zurück-Taste.
- **Eine Schaltfläche, die wegführt,** ist kein Link und fragt deshalb selbst: `if (await mayLeave()) router.go("/rooms")`.
- **Was sich über der Seite öffnet,** nimmt ihr nichts weg. „Mein Konto“ fragt nicht; gib einem eigenen Link dafür das Attribut `data-ba-keeps-page`.
- **Die Zurück-Taste** braucht einen Browser mit der Navigation API. In anderen führt sie ohne Frage zurück.
- **Eine App mit eigener Rückfrage** schaltet diese mit `leaveGuard: false` ab. `useLeaveGuard(changed, { ask })` ist dieselbe Rückfrage für ein Formular ohne `useDraft`.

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

- `iconOnly` zeigt „…“ und behält die Beschriftung als Namen. `align` wählt die Kante, `href` macht aus einem Eintrag einen Link, `group` gibt ihm einen Titel darüber.
- Ein Fehler von `run` erscheint in einem Fenster. `control` öffnet das Menü von außen, mit `open({ x, y })` dort, wo der Zeiger ist.

## Dialog

`import "@basis-app/ui/dialog.css";`

| Baustein                    | Wofür                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dialog`                    | ein Fenster über der unscharfen Seite für einen Ablauf, der Aufmerksamkeit braucht: Titel, X, scrollender Inhalt, Fuß mit Hinweis und Schaltflächen; `medium`, `large`; die Zurück-Taste schließt es |
| `DialogSteps`, `DialogStep` | die Schritte darin: fertig, läuft, wartet, fehlgeschlagen und „ask“ (eine Karte für die Entscheidung, die nur der Mensch treffen kann)                                                               |

Wann es passt und wann nicht: [die Anleitung zum Fenster](../../docs/guides/dialog.de.md).

## Erneut anmelden

`ConfirmIdentity` fragt in einem Fenster über der Seite, wenn ein Schritt eine frische Anmeldung braucht oder die Anmeldung abgelaufen ist. `confirmingFetch` bemerkt es bei jeder Anfrage und sendet die abgelehnte noch einmal, damit nichts verloren geht, was auf der Seite eingestellt oder eingegeben ist. Die Werkbank bringt das Fenster mit; wie Server und App zusammenspielen, steht in der [Server-Anleitung](../../docs/guides/server.de.md#4-routen-einhängen).

## Erster Start

`import "@basis-app/ui/setup.css";` (nach `tokens.css` und `parts.css`)

Der erste Start einer App: die Antworten sammeln, sie zusammengefasst zeigen und erst dann einrichten, Schritt für Schritt. Texte gibt es als `SETUP_TEXTS_EN` und `SETUP_TEXTS_DE`.

| Baustein                                                    | Wofür                                                                                                                                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SetupFlow`, `useSetup`                                     | der Ablauf ohne React: Antworten, welcher Schritt zu sehen ist, was offen ist, das Einrichten mit seinen Stufen; übersteht ein Neuladen, Geheimnisse bleiben nur im Speicher |
| `SetupFrame`                                                | die Seite: Marke, Schritte, Titel, Hilfe; setzt den Fokus auf den Titel eines neuen Schritts                                                                                 |
| `StepBar`                                                   | die nummerierten Schritte, auch für andere Abläufe: Ein erledigter öffnet sich wieder, ein gesperrter sagt, warum; auf dem Handy trägt nur der jetzige seinen Namen          |
| `SetupForm`, `SetupField`, `SetupChoice`, `SetupProblems`   | woraus ein Schritt besteht                                                                                                                                                   |
| `LanguageStep`, `SetupCodeStep`, `StartStep`, `AccountStep` | die Schritte, die jede App braucht: Sprache, [Einrichtungscode](../../docs/guides/server.de.md), neu oder aus einer Sicherung, das erste Konto                               |
| `SetupSummaryPart`, `SetupRun`                              | ein Teil der Zusammenfassung mit „Ändern“; die Stufen, bei der fehlgeschlagenen mit „Ändern“ und „Noch einmal versuchen“                                                     |
| `SetupCodeAsk`, `SetupFileButton`, `SetupFileErrors`        | der Code, mittendrin noch einmal erfragt; eine Einrichtungsdatei laden, ihre Fehler mit Zeile und Feld                                                                       |

Wie du sie zusammensetzt: [die Anleitung zum ersten Start](../../docs/guides/setup.de.md).

## Webseiten

`import "@basis-app/ui/web.css";` (nach `tokens.css` und `parts.css`)

Statische Seiten der Familie: Produktwebseite, Übersicht der Demos und Paketkatalog. Einfaches HTML, kein React. Eine Webseite setzt ihre Marke an `:root` über `--ba-highlight` (Schrittnummern, Oberzeilen), `--ba-deep`, `--ba-deep-ink` und `--ba-deep-muted` (Fuß und dunkler Kopf).

| Klasse                                               | Wofür                                                                                                    |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ba-site`                                            | an `<body>`: Schrift, Grund und Farbe der Links                                                          |
| `ba-site-header` (`--deep`)                          | bleibt beim Scrollen oben: `ba-site-brand`, `ba-site-nav`, `__end`                                       |
| `ba-site-language`                                   | DE \| EN im Kopf: die jetzige Sprache als `<span aria-current="true">`, die anderen als Links            |
| `ba-site-band` (`--surface`, `--deep`)               | ein Abschnitt der Seite; `ba-site-wrap` hält den Inhalt auf 1200 px                                      |
| `ba-site-split` (`--flip`), `ba-site-stack`          | Bild und Text nebeneinander, auf dem Handy untereinander                                                 |
| `ba-site-title`, `-h2`, `-h3`, `-lead`, `-kicker`    | die Schriften einer Seite                                                                                |
| `ba-site-button` (`--primary`, `--small`)            | große Schaltflächen und Links, die so aussehen, mindestens 44 px hoch                                    |
| `ba-site-grid`, `ba-site-card` (`__media`, `__body`) | Karten; `--ba-site-min` setzt die kleinste Breite einer Karte                                            |
| `ba-site-chip`, `ba-site-code`, `ba-site-checks`     | Marken, ein Link oder Pfad in Festbreite, eine Liste mit Häkchen                                         |
| `ba-site-preview`, `ba-site-mosaic`                  | Vorschauen von Modellen, einzeln oder zu dritt in einer Karte                                            |
| `ba-site-persona`, `ba-site-facts`                   | eine Persona mit Zitat, Zahlen in einer Reihe                                                            |
| `ba-site-search`                                     | ein großes Suchfeld mit seiner Schaltfläche                                                              |
| `ba-site-columns`, `ba-site-tile`                    | die drei Spalten auf einer statischen Seite (links die Liste, in der Mitte Kacheln, rechts das Gewählte) |
| `ba-site-footer`                                     | der dunkle Streifen am Ende                                                                              |
