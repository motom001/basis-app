# Das Fenster: ein Ort für einen Ablauf, der Aufmerksamkeit braucht

[English](dialog.md) · **Deutsch**

Manche Abläufe haben mehrere Schritte und eine Entscheidung: alle Pakete aktualisieren, ein Paket aus einem Hinweis installieren, einen Neuaufbau bestätigen, Demodaten laden. Auf einer langen Seite rücken Schritte, Haken und der Knopf, der alles startet, auseinander, und man verliert den Überblick. `Dialog` aus `@basis-app/ui` legt so einen Ablauf in ein ruhiges Fenster über der Seite.

![Das Fenster mit Schritten im Showcase](images/dialog.png)

## Wann es passt

| Passt         | Abläufe                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| sehr gut      | alle Pakete aktualisieren, aus einem Hinweis installieren, ein Paket aktualisieren oder installieren, Neuaufbau bestätigen, Demodaten |
| gut           | vollständiger Export, Auskunft ausliefern, Wartung in Mengen                                                                          |
| Größe `large` | Mein Konto (Gerät verbinden, Passwort, Passkey, zweiter Faktor, Abwesenheit, Export), Dokumentansicht                                 |
| **nicht**     | Wiederherstellen (läuft lange, eigene Seite), einfache Einstellungsseiten (die haben die Speicherleiste)                              |

Faustregel: Ein Fenster ist für etwas, das endet. Was man immer wieder aufsucht und Stück für Stück ändert, bleibt eine Seite.

## Wie es sich verhält

- Die Seite darunter ist verschwommen und abgedunkelt und solange nicht bedienbar (ein modales `<dialog>`).
- Titel oben, ein X oben rechts; Esc schließt. Tab bleibt im Fenster, und der Fokus geht zurück zum Knopf, der es geöffnet hat.
- Der Fokus beginnt bei dem, was die App mit `autoFocus` markiert, sonst beim ersten Bedienelement im Inhalt, sonst beim X, nie beim Hauptknopf, damit Enter nichts aus Versehen bestätigt.
- Der Inhalt scrollt, der Fuß bleibt unten. Ein `hint` steht in einer eigenen Zeile über den Knöpfen; die Knöpfe stehen zusammen rechts, der Hauptknopf zuletzt.
- **Die Knöpfe eines Schritts stehen immer an derselben Stelle.** Ein Ablauf im Fenster schreibt seine Knöpfe als `StepActions`: Sie erscheinen im Fuß, egal wo im Inhalt sie stehen. Die Reihenfolge ist überall gleich: zuerst Zurück oder Abbrechen, dann weitere Wege, der Knopf zum Weitergehen ganz rechts. Entweder `actions` oder `StepActions`, nicht beides. Außerhalb eines Fensters klebt dieselbe Leiste unten an dem, was scrollt.
- **Jeder Schritt beginnt oben.** `const start = useStepStart(step)` mit `<div ref={start} tabIndex={-1}>` um den Schritt scrollt an den Anfang und setzt den Fokus dorthin, sobald sich `step` ändert.
- Auf dem Handy (bis 600 px) füllt das Fenster den Bildschirm, die Knöpfe teilen sich die Breite.
- Die Zurück-Taste des Browsers schließt es. Mit `address` zeigt die Adresszeile diese Adresse, solange es offen ist; so kann ein Link es öffnen (die App liest die Adresse und öffnet das Fenster).
- Ohne `onClose` gibt es kein X und Esc tut nichts: nur, solange etwas läuft, das nicht abgebrochen werden darf; danach `onClose` wieder mitgeben.

## Im Code

Das Beispiel steht in der [englischen Fassung](dialog.md#in-code). Das Fenster nur rendern, solange es offen ist: Es öffnet sich beim Einhängen und schließt sich beim Aushängen.

Zustände von `DialogStep`: `done`, `running`, `waiting`, `failed` und `ask` für die eine Entscheidung, die die Person treffen muss (eine Karte mit Nummer). Gefragt wird nur, was die eigenen Rechte-Einstellungen der App nicht schon erlauben.

## Ausprobieren

Der Showcase zeigt es unter Werkbank → Bausteine → Fenster.
