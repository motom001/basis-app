# Fenster

Ein Fenster über der Seite ist für etwas, das ein Ende hat: ein Ablauf mit wenigen Schritten und einer Entscheidung. Wohin man immer wieder zurückkommt, um nach und nach etwas zu ändern, das bleibt eine Seite.

## Schritte zu einer Entscheidung

<!-- example: dialog -->

- **Nur einsetzen, solange es offen ist.** Es öffnet sich, sobald es auf der Seite steht, und schließt sich, wenn es geht.
- **Fokus, Esc und die Zurück-Taste** sind schon geregelt. Danach ist der Fokus wieder auf der Schaltfläche, die es geöffnet hat.
- **Die Schaltflächen stehen immer am selben Platz:** erst Abbrechen, ganz rechts geht es weiter.
- Auf dem Handy füllt das Fenster den Bildschirm.

Dazu gehört `@basis-app/ui/dialog.css`. Wann ein Fenster passt und wann nicht, mit allen Einstellungen: [die Anleitung zum Fenster](../../../docs/guides/dialog.de.md).

## Fragen, bevor etwas passiert

`ask()` wartet auf die Antwort, egal wo du im Code bist. Dafür steht `<Questions />` einmal in deiner App, nahe an der Wurzel.

<!-- example: question -->

- **Der Titel ist die Frage, die Schaltfläche das Verb:** „Raum löschen?“ und „Raum löschen“, nie „Bist du sicher?“ und „OK“.
- **`danger`** färbt die Schaltfläche rot und beginnt auf der sicheren, damit Enter nichts zerstört.
- **`askReason()`** fragt auch nach dem Warum und gibt dir den Grund, zum Beispiel fürs Protokoll.
- **`typeToConfirm`** lässt erst ein Wort eintippen. Heb dir das auf für Dinge, die gar nicht zurückzuholen sind.
- **`instead`** bietet einen milderen Weg an, etwa „Abschalten“ statt „Löschen“.
- **`tell()`** sagt nur etwas, mit einer einzigen Schaltfläche.

Frag nicht bei Dingen, die man rückgängig machen kann: Dann ist ein Weg zurück besser als eine Frage. `useDraft` und das Menü fragen über dasselbe Fenster. Die Werkbank bringt ihr eigenes `<Questions />` mit. Steht keins auf der Seite, fragt der Browser.
