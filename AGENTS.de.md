# Arbeitsregeln für Ablago, DomusVox, laserlog und basis-app

Diese Regeln gelten in jedem Repository der Familie. Jede App verweist aus ihrer eigenen `AGENTS.md` hierher und ergänzt nur, was nur für sie gilt (Personas, Meilensteine, Prüfungen). Wo eine App etwas anderes sagt, gilt für diese App die App.

## Sprache

- Code, Commit-Nachrichten, Pull Requests und Doku auf **Englisch**. Deutsch ist die erste weitere Sprache: Jeder Text, den ein Mensch sieht, gibt es auch vollständig auf Deutsch.
- Mit Thomas wird **Deutsch** gesprochen.

## Commits und Pull Requests

- **Autor** jedes Commits ist ein Mensch (Thomas, `motom001`). Claude steht nur als Co-Autor da, mit genau einer Zeile am Ende: `Co-Authored-By: Claude …`.
- **Keine Session-Links** und keine anderen Verweise auf Claude-Sitzungen, Chats oder Artefakte: nicht in Commits, Pull Requests, Issues oder Code. Einzige Ausnahme ist die eine automatische Fußzeile „Generated with Claude Code“ am Ende einer PR-Beschreibung.
- Commit-Nachrichten folgen **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:` …); Versionen und Änderungslisten entstehen daraus.
- **Squash-Merge** mit einer eigens geschriebenen Nachricht: kurze Zusammenfassung, genau **eine** `Co-Authored-By`-Zeile ganz unten, keine aneinandergehängten Einzel-Commits, keine doppelten Co-Autor-Zeilen.
- Pull Requests der Entwicklung (Claude) **dürfen nach grüner CI gemergt werden**, wenn diese Regeln erfüllt sind.
- **Branch-Namen** beginnen mit der Nummer oder den Nummern der Issues, die sie bearbeiten, dann ein paar Wörter: `50-workbench-frame`, `33-34-backup-recycle-bin`. Ein Branch ohne Issue nennt sein Thema (`docs-branch-names`). Keine erzeugten Namen wie `claude/project-thread-…`.
- Ein Pull Request ist ein **Entwurf**, solange noch gepusht wird; fertig wird er als bereit markiert. Kleine Änderungen zum selben Thema kommen in einen Pull Request.
- Pull Requests, die eine Oberfläche ändern, zeigen Bildschirmfotos mit Demodaten.

## Issues

- **Titel:** kurz und knackig, den Kern benennen („Spalten lassen sich nicht verschieben“, „Mit Home Assistant verbinden“).
- **Inhalt** in einer von zwei Formen:
  - „Als <Persona> habe ich <Bedarf oder Problem>, damit ich <…>, und dabei ist mir <…> wichtig.“
  - „Als <Persona> wünsche ich mir <…>, damit ich <…>.“
- **Immer taggen:** Persona, Art, Umfang (bei Fehlern auch Schwere), Meilenstein. Die Labels jeder App stehen als Code in ihrer `.github/labels.yml`.

## Personas

Jede Funktion und jedes Issue beginnt bei einer Persona der App: wer es braucht, in welcher Lage. Jede App führt ihre Personas in ihrer eigenen Doku (Ablago: `motom001/dms-grundlagen/personas`, DomusVox: `docs/concept/02-personas-use-cases.md`).

## Releases

Releases laufen automatisch in drei Kanälen:

- `next`: bei jedem Merge (oder nächtlich gebündelt),
- `beta`: wöchentlich, der Release-PR wird automatisch gemergt, sobald seine Prüfungen grün sind,
- `latest`: nach mindestens 7 Tagen ohne kritischen Fehler.

## Niemals personenbezogene Daten

Keine echten Adressen, Namen, Fotos, Grundrisse, Scans, Geräte-IDs, Tokens oder Schlüssel: nicht in Code, Issues, Bildschirmfotos, Beispielen oder Testdaten. Erfundene Daten verwenden (Ablagos Demodaten, DomusVox' Demohaus).

## Kosten

Kein zusätzliches Geld. Die Repositories bleiben öffentlich, damit die GitHub-Actions-Minuten frei sind; die CI bleibt schlank (überholte Läufe abbrechen, Code-Prüfungen bei reinen Doku-Änderungen überspringen).

## Gemeinsame Grundlage

Was mehr als eine App braucht (Bausteine, dreispaltige Ansicht, Werkbank, Konten, Sicherung …), kommt als Paket in `basis-app`, nicht in eine App. Eine Korrektur dort erreicht jede App über eine neue Version; Code wird nie zwischen den Apps kopiert.
