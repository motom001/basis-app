# Der Rahmen einer App

Jede App hat denselben Rahmen: oben eine Leiste, darunter der Arbeitsbereich oder die Werkbank in Spalten. Der Starter (`npm create @basis-app`) legt das alles an. Selbst zusammensetzen musst du es selten.

## Die Leiste oben

<!-- example: app-bar -->

- Die App benennt ihren Arbeitsbereich („Räume“, „Ablage“ …). Die Werkbank heißt überall Werkbank, und nur wer etwas verwaltet, sieht sie.
- „/“ springt von überall in die Suche (im Beispiel abgeschaltet, weil dieses Handbuch die Taste selbst nutzt).
- **`scope`** zeigt, worin gesucht wird, und lässt es ändern. Die erste Wahl ist die weiteste; die Rücktaste im leeren Feld führt dorthin zurück.
- Mit `account` steht rechts der Name mit einem kleinen runden Bild und öffnet das Menü.

Dazu gehört `@basis-app/ui/app-bar.css`. Einstellungen: [README](../../../packages/ui/README.md#appbar) (auf Englisch).

## Spalten

![Links die Ansichten, in der Mitte eine Liste von Räumen, rechts der gewählte Raum](../../../docs/screenshots/showcase/rooms-en.png)

`ThreeColumns` hält Ansichten, Liste und den gewählten Eintrag. Man zieht die Linien dazwischen oder klappt eine Spalte weg, und die App merkt sich das je Person und Gerät. Auf dem Handy stehen die Spalten untereinander. In der [Vorführung](https://basis-app.de/showcase/rooms) kannst du es ausprobieren. Einstellungen: [README](../../../packages/ui/README.md#threecolumns) (auf Englisch).

## Die Werkbank

![Die Übersicht der Werkbank in der Vorführung](../../../docs/screenshots/workbench/overview-direct-de.png)

In der Werkbank wird eine App betrieben: Benutzer, Rechte, Pakete, Sicherung, Protokoll. Sie kommt als Ganzes aus `@basis-app/workbench`, deine App fügt eigene Bereiche hinzu. Wie das geht, steht in [Eine App bauen](../../../docs/guides/build-an-app.de.md#2-bereiche-und-texte), alle Bereiche stehen im [README](../../../packages/workbench/README.md) (auf Englisch).
