# @basis-app/create

[English](README.de.md) · **Deutsch**

Legt mit einem Befehl eine neue App der Familie an.

## Was steckt drin?

- **Der Befehl `npm create @basis-app`:** schreibt eine neue App, die sofort läuft.
- **Der Befehl `basis-logo`:** macht aus einem Namen und einer Farbe ein Platzhalter-Logo.

## Wofür ist es?

Eine neue App der Familie braucht jedes Mal denselben Anfang: Anmeldung, Werkbank, Arbeitsbereich, Tests, CI, Dockerfile. Der Starter setzt das aus den Paketen zusammen, und du beginnst mit dem, was deine App besonders macht.

## Wann brauchst du es?

- **Einmal, ganz am Anfang einer neuen App.** Danach hängt deine App nicht mehr davon ab.
- **Später nur noch für das Logo,** wenn sich Name oder Farbe ändern.
- **Nicht** für eine App, die es schon gibt: Dort nimmst du die Pakete einzeln dazu ([Anleitung](../../docs/guides/build-an-app.de.md)).

## Eine App anlegen

Ein Befehl legt eine neue App der Familie an ([Anleitung](../../docs/guides/build-an-app.de.md#0-mit-einem-befehl-anfangen)):

```sh
npm create @basis-app
```

Er fragt nach dem Namen der App, dem Präfix ihrer Einstellungen (`PANTRY`) und einer Farbe, schreibt die App in einen neuen Ordner und installiert ihre Pakete. Ohne Fragen geht es so:

```sh
npm create @basis-app -- demo-pantry --name "Demo pantry" --prefix PANTRY --colour "#2f6f4f" --repository OWNER/demo-pantry
```

| Option         | Vorgabe                     |                                                                                |
| -------------- | --------------------------- | ------------------------------------------------------------------------------ |
| Ordner         | der Name in Kleinbuchstaben | neu, oder leer bis auf `.git`                                                  |
| `--name`       | wird gefragt                | Buchstaben, Ziffern, Leerzeichen, Punkte, Striche und Apostrophe, höchstens 40 |
| `--prefix`     | aus dem Namen               | Anfang der Einstellungen der App in der Umgebung, etwa `PANTRY_PORT`           |
| `--colour`     | `#2f6f4f`                   | Schaltflächen, Links und das Platzhalter-Logo                                  |
| `--repository` | `OWNER/<name>`              | für Links, Issues und die ersten Schritte im README                            |
| `--yes`        |                             | nimmt die Vorgaben, statt zu fragen; `--name` ist dann nötig                   |
| `--no-install` |                             | schreibt nur die Dateien                                                       |

## Was er schreibt

Alles, was die Apps teilen, kommt aus den Paketen. In den Dateien steht nur, was zur App gehört: ein Server, zusammengesetzt aus `@basis-app/server` und `@basis-app/workbench`, die Seite, ein kleiner eigener Arbeitsbereich neben der Werkbank (Notizen mit ausgedachten Daten, in zwei Spalten), Mein Konto als Fenster mit Passkeys, Texte auf Englisch und Deutsch, Tests, CI, ein Dockerfile mit [Etiketten, die die App benennen](../../docs/guides/container-labels.de.md), eine Compose-Datei und der Workflow für das Image, ein Platzhalter-Logo, Personas, Labels, Issue-Formulare und die ersten Schritte auf GitHub.

Die Dateien liegen in [`template/`](template), mit Lücken wie `{{name}}` und `{{prefix}}` (`src/create.ts` zählt sie auf). Eine Datei, die npm weglassen (`.gitignore`) oder ein Werkzeug hier schon lesen würde (`.oxlintrc.json`), beginnt mit `_` statt mit dem Punkt. Die Versionen für eine neue App sind die `devDependencies` dieses Pakets; Dependabot und die Releases halten sie aktuell.

`npm run starter:check` im obersten Ordner dieses Repositorys packt die Pakete, schreibt eine App, installiert sie, lässt ihre Prüfungen laufen, startet sie auf beide Arten und meldet sich an. Die CI macht vor jedem Merge dasselbe.

## Nur das Logo

```sh
npx --package @basis-app/create basis-logo --name "Demo pantry" --colour "#2f6f4f" --out public
```

Ein Platzhalter-Logo aus dem Namen der App und einer Farbe ([Anleitung](../../docs/guides/logo.de.md)). Im Code: `logoFiles({ name, colour })`, `logoSvg(…)`, `logoPng(…, size)` und `socialPreview(…)` aus `@basis-app/create/logo`.

Keine Abhängigkeiten; die App, die er schreibt, braucht Node 22.18 oder neuer.
