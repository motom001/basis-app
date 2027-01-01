# Arbeitsregeln für {{name}}

[English](AGENTS.md) · **Deutsch**

Hier gelten die [Regeln der Familie](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md): Sprache, Commits und Pull Requests, Issues, persönliche Daten, CI, Betrieb. Diese Datei ergänzt nur, was für {{name}} besonders ist.

- **Was jede App hat,** bleibt: der Arbeitsbereich neben der Werkbank (nenne ihn, wie es passt, mindestens zwei Spalten), Mein Konto als Fenster, Bild oder Initialen beim Namen, „Fehler melden“ (zusammen mit dem Bereich „Fehler“, beides oder keines) und „Über“ im Menü darunter, die Standardbereiche der Werkbank (in `shared/areas.ts` ausblenden statt weglassen) und die Suche darüber, Passkeys, der Anmeldeschutz neben den Benutzern mit allen seinen Teilen, der Einrichtungsassistent beim ersten Start (kein Passwort und kein Code im Protokoll), die Kachel „Version“, die zu den Versionen führt ([Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#was-jede-app-hat)).
- **Personas:** [docs/personas.de.md](docs/personas.de.md). Jedes Issue nennt eine.
- **Das Protokoll erzählt den normalen Ablauf:** Jede Änderung und jede Arbeit im Hintergrund schreibt einen Eintrag als `info`, einzelne Schritte `debug`, nie Geheimnisse oder was Leute geschrieben haben ([was ins Protokoll gehört](https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.de.md#was-ins-protokoll-gehört)).
- **Sicher betreiben:** [docs/run-safely.de.md](docs/run-safely.de.md) sagt dem Admin, was {{name}} darf, wo die Daten liegen und wohin sie gehen und wie man die App absichert. Ändert sich daran etwas, ändert sich auch die Seite.
- **Prüfen vor einem Pull Request:** `npm run check`.
- **Einstellungen** aus der Umgebung beginnen mit `{{prefix}}_`; keine ist nötig (`server/settings.ts`).
- **Versionen** zählen wie in den [Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#releases), durch den wöchentlichen Release-PR (`.github/workflows/release.yml`); niemand erhöht sie von Hand. Ein anderer Weg ist in Ordnung: Beschreibe ihn hier.
- **Was mehr als eine App braucht,** kommt als Paket in basis-app, nicht in dieses Repository.
