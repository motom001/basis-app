# ADR 0006: Eine Tabelle für alle Berechtigungen

[English](0006-one-table-of-rights.md) · **Deutsch**

Eine Tabelle beantwortet „Was darf Claude hier?“, für jeden KI-Assistenten und jeden API-Schlüssel. Ein Klick gilt sofort und lässt sich zurücknehmen.

![Das Paket docker erlaubt R und fragt bei X nach, die Gruppe setzt nichts, also fragt das Werkzeug restart erst nach](pictures/0006.de.svg)

![Die Tabelle der Berechtigungen in der Werkbank](../screenshots/workbench/rights-de.png)

## Zielbild

- **Ein Ort.** Wer wissen will, was ein KI-Assistent darf, sieht in einer Tabelle nach und nirgends sonst.
- **Ein Klick.** Kein Entwurf, kein Speichern, keine Regeln zu pflegen.
- **Keine Überraschung.** Nichts öffnet sich von selbst, weder durch eine neue Version noch durch ein neues Werkzeug.

## Entscheidungen

### 1. Fünf Rechte: C, R, U, D und X

Anlegen, Lesen, Ändern, Löschen und Ausführen (schalten, starten, neu starten). Jedes steht auf **nein**, **mit Rückfrage** (ein Mensch bestätigt jeden Aufruf) oder **ja**. Ein Werkzeug sagt, welche es braucht, und ein Aufruf braucht alle davon. Ein Werkzeug, das etwas ändert und nicht sagt, was, braucht C, U, D und X.

**Warum:** „Darf schreiben“ ist zu grob. Einen Termin eintragen ist harmlos, den Kalender löschen nicht. Und wer nichts sagt, wird streng behandelt, weil die App nicht wissen kann, was geschieht.

### 2. Die nächste Zeile entscheidet, Recht für Recht

Zeilen sind Pakete, ihre Verbindungen, Gruppen und Werkzeuge. Was eine Zeile nicht setzt, kommt aus der Zeile darüber. Ein Klick auf eine Gruppe gilt für alles darin. Ein Werkzeug, das sein Paket für KI-Assistenten sperrt, öffnet sich nur in seiner eigenen Zeile.

**Warum:** Ein Zuhause hat Hunderte Werkzeuge, und niemand stellt sie einzeln ein. Die Sperre verhindert, dass ein Klick auf eine große Gruppe das eine gefährliche Werkzeug darin mit öffnet.

### 3. Sofort wirksam, genau zurückgenommen

Eine Schaltfläche zum Speichern gibt es nicht. Die letzten 50 Änderungen stehen in einer Liste und lassen sich zurücknehmen; dann steht genau das wieder da, was vorher dastand. Hat eine spätere Änderung dieselbe Stelle berührt, lehnt die App ab, statt zu raten. Mehr zu erlauben braucht eine frische Anmeldung, Wegnehmen nie.

**Warum:** Ein Entwurf hieße, dass die Tabelle etwas zeigt, das nicht gilt. Wegnehmen muss schnell gehen, wenn etwas schiefläuft; Geben darf einen Moment dauern.

### 4. Ein neuer Assistent beginnt mit einer Kopie

Es gibt eine Spalte für neue. Ein Assistent bekommt bei der ersten Benutzung eine Kopie davon und steht ab dann für sich. API-Schlüssel machen es genauso.

**Warum:** Folgte er der Spalte, würde ein Klick für neue still auch die alten ändern.

### 5. Frühere Rechte ziehen unverändert ein

`moveToTable` übernimmt frühere Stufen und Leseregeln einer App in die Tabelle und vergleicht für jedes Werkzeug Alt und Neu. Ein Unterschied hält den Umzug an. Was sich nicht vergleichen lässt, weil das Paket nicht geladen ist, bleibt zu und wird auf der Seite genannt.

**Warum:** Eine neue Version darf niemandem wortlos mehr oder weniger geben als vorher.

### 6. Die Seite rechnet nichts aus

Der Server sagt für jede Zelle, was am Ende gilt, mit dem Menschen hinter dem Assistenten und jeder Sperre. Die Seite zeichnet es nur.

**Warum:** Zwei Rechnungen würden früher oder später voneinander abweichen, und die Seite zeigte etwas Falsches.

### 7. Ein Werkzeug kann je Aktion andere Rechte brauchen

Ein Werkzeug, das umbenennen und entfernen kann, sagt zu jeder Aktion, was sie braucht. Ein Assistent, der nur umbenennen darf, findet nur das in der Auswahl.

**Warum:** Sonst müsste ein Paket sich allein wegen der Rechte in viele kleine Werkzeuge aufteilen, und ein Assistent arbeitet mit wenigen besser.

### 8. Eine neue Version erlaubt nie von selbst mehr

Die App merkt sich, was ein Werkzeug nach ihrem Stand braucht. Sagt eine neue Version etwas anderes, gilt beides, bis ein Admin es an der Zeile übernimmt.

**Warum:** Sonst könnte ein Paket mit einer neuen Version aus „Löschen“ ein „Ändern“ machen und dürfte damit löschen.

### 9. „Ohne Rückfrage“ in der Spalte einer App gilt auch

Eine App bekommt nie mehr als ihre Person. Dass eine Änderung einer Person bestätigt wird, ist aber nur die Vorgabe des Werkzeugs; niemand hat es gewählt. Erlaubt ein Admin einer App etwas ohne Rückfrage, weicht diese Vorgabe, nur für diese App. Sagt eine Zeile der Person oder ihrer Rolle „mit Rückfrage“, bleibt es dabei, und was die Person gar nicht darf, bleibt zu.

**Warum:** Ein Skript, das nachts läuft, kann niemanden fragen. Zählte die Vorgabe mehr als der Klick, zeigte die Tabelle eine Wahl, die nichts bewirkt.

## Was verworfen wurde

- **Regeln von oben nach unten** ([ADR 0003](0003-rights-from-rules.de.md)): Sie sind gut bei Bedingungen, aber neben einer Tabelle heißen sie, an zwei Stellen nachzusehen. „Alle außer Claude“ als ein lebendiger Satz fehlt hier; es braucht einen Klick je Spalte.
- **Stufen** (nichts, lesen, bestätigen, schreiben): Ein Wort für alles kann Eintragen nicht von Löschen unterscheiden. Als Kurzform bleiben sie für Personen, Rollen und die Vorgaben von Werkzeugen.
- **Bedingungen wie die Uhrzeit:** Sie haben in einer Tabelle keinen Platz. Werden sie gebraucht, kommen sie daneben.

## Was daraus folgt

- Ein neues Werkzeug übernimmt, was seine Gruppe erlaubt. Reicht das nicht, bleibt es zu, bis ein Admin es ansieht.
- Erlaubt eine Gruppe alles, darf ein neues Werkzeug darin sofort handeln. Die Aktualisierung, die es bringt, verlangt deshalb eine Bestätigung.
