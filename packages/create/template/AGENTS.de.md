# Arbeitsregeln für {{name}}

[English](AGENTS.md) · **Deutsch**

Hier gelten die [Regeln der Familie](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md): Sprache, Commits und Pull Requests, Issues, persönliche Daten, CI, Betrieb. Diese Datei ergänzt nur, was für {{name}} besonders ist.

- **Was jede App hat,** bleibt: der Arbeitsbereich neben der Werkbank (nenne ihn, wie es passt, mindestens zwei Spalten), Mein Konto als Fenster, Bild oder Initialen beim Namen, die Suche über die Werkbank, Passkeys, die Kachel „Version“, die zu den Versionen führt ([Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#was-jede-app-hat)).
- **Personas:** [docs/personas.de.md](docs/personas.de.md). Jedes Issue nennt eine.
- **Wer sie erreicht:** nur zu Hause. Soll {{name}} auch von außen erreichbar sein, sage es hier und in der README, und wie es geschützt ist ([Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#betrieb-und-sicherheit)).
- **Prüfen vor einem Pull Request:** `npm run check`.
- **Einstellungen** aus der Umgebung beginnen mit `{{prefix}}_`; keine ist nötig (`server/settings.ts`).
- **Versionen** zählen wie in den [Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#releases), durch den wöchentlichen Release-PR (`.github/workflows/release.yml`); niemand erhöht sie von Hand. Ein anderer Weg ist in Ordnung: Beschreibe ihn hier.
- **Was mehr als eine App braucht,** kommt als Paket in basis-app, nicht in dieses Repository.
