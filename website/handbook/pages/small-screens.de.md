# Kleine Bildschirme

Viele öffnen eine App zuerst auf dem Handy, mit einer Hand und einem Daumen, der breiter ist als ein Mauszeiger. Diese Seite sagt, was dort gilt, für die Bedienelemente aus diesem Paket und für alles, was deine App dazubringt.

Zwei Fragen entscheiden, und sie sind nicht dasselbe:

- **Wird mit dem Finger bedient?** Dann wird alles zum Antippen größer: `@media (pointer: coarse)`. Das gilt auch für ein großes Tablet.
- **Ist wenig Platz?** Dann ändert sich die Anordnung: nach der Breite. Das gilt auch für ein schmales Fenster am Rechner.

## Die Regel auf einen Blick

| Was                    | Mindestens                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Kleinste Breite        | **320 Pixel:** Alles ist lesbar und bedienbar, und die Seite lässt sich nie seitlich schieben                       |
| Fläche zum Antippen    | **44 × 44 Pixel** auf einem Touchbildschirm                                                                         |
| Abstand                | **8 Pixel** zwischen zwei Schaltflächen; die Flächen zum Antippen überlappen sich nie                               |
| Schrift in einem Feld  | **16 Pixel** auf einem Touchbildschirm, sonst zoomt ein iPhone in die Seite                                         |
| Darüberfahren          | nie der einzige Weg: Was unter der Maus erscheint, gibt es auch beim Antippen                                       |
| Vergrößern             | immer erlaubt: kein `user-scalable=no` und kein `maximum-scale`                                                     |
| Ränder des Bildschirms | Leisten und Schaltflächen am Rand halten Abstand zu Kamera und Bedienstrich, etwa mit `env(safe-area-inset-bottom)` |

44 Pixel und 320 Pixel nennen auch die Richtlinien für barrierefreie Webseiten ([Fläche zum Antippen](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html), [kleinste Breite](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), auf Englisch).

**Ein Element darf kleiner aussehen, als es ist.** Es zählt die Fläche, die auf das Antippen reagiert: Ein Pfeil mit 28 Pixeln ist in Ordnung, wenn ein unsichtbarer Rand um ihn herum mitzählt. Ein Häkchen zählt zusammen mit seiner Beschriftung. Nur ein Link mitten im Satz darf so niedrig sein wie seine Zeile, und ein Tag im Kalender so schmal, wie es sieben oder acht Spalten verlangen.

## Wie sich Schaltflächen verhalten

1. **Nebeneinander, solange sie passen, dann untereinander.** Das macht `ButtonRow`. Schaltflächen in einer Reihe sind gleich hoch ([Arten](buttons.de.md#arten)).
2. **Die Beschriftung bleibt ganz.** Sie wird nie mit „…“ abgeschnitten. Passt sie bei 320 Pixeln nicht, such eine kürzere; gibt es keine, bekommt sie eine zweite Zeile.
3. **Nur das Symbol** bleibt, wo für das Wort kein Platz ist und man das Symbol auch so kennt, etwa bei „Neu laden“ im Kopf einer Liste oder „Löschen“ in der Speicherleiste. Der Name bleibt für Bildschirmleser. Die Hauptschaltfläche einer Seite behält immer ihr Wort.
4. **Die volle Breite** gehört den Schaltflächen am Fuß eines Fensters und in der Speicherleiste: Sie teilen sie sich. Auf einer Seite bleibt eine Schaltfläche so breit wie ihre Beschriftung.
5. **Bei mehr als drei Handlungen** kommen die selteneren in ein [Menü](buttons.de.md#mehrere-handlungen-hinter-einer-schaltfläche).

## Wie sich der Rest verhält

- **Fenster** füllen den Bildschirm, ihre Schaltflächen bleiben unten in Sicht. Eine kurze Rückfrage bleibt ein kleines Fenster.
- **Menüs** öffnen sich als Blatt am unteren Rand, dort, wo der Daumen ist.
- **Spalten** kommen einzeln: erst die Liste, dann der Eintrag, mit einem Weg zurück darüber.
- **Tabellen** werden zur Liste mit den ersten beiden Spalten. Eine, die man nur liest, lässt sich in ihrem eigenen Rahmen schieben, nie die ganze Seite.
- **Ziehen und Wischen** haben immer einen zweiten Weg, etwa zwei Schaltflächen oder einen Eintrag im Menü.

## Ab welcher Breite

| Bis       | Was sich ändert                                                                             |
| --------- | ------------------------------------------------------------------------------------------- |
| 767 Pixel | die Seite: eine Spalte auf einmal                                                           |
| 600 Pixel | das einzelne Element: Fenster füllen den Bildschirm, Menüs werden zum Blatt am unteren Rand |

Nimm für das Handy in deinen eigenen Stilen nur diese beiden. Ein Teil, das in einer Spalte steht, fragt stattdessen nach der Breite seiner Spalte (`@container`), denn eine Spalte kann auch auf einem großen Bildschirm schmal sein.

## Was für dich bleibt

Die Bedienelemente sollen das alles mitbringen; fehlt es bei einem, ist das ein Fehler in basis-app, den du bitte [meldest](https://github.com/motom001/basis-app/issues). In deiner App kümmerst du dich um das, was du selbst baust: eigene Links und Zeilen zum Antippen, die Länge der Beschriftungen und Seiten, die nicht breiter werden als der Bildschirm.

**Probier es aus** in den Entwicklerwerkzeugen des Browsers, mit eingeschaltetem Touch, bei 390 Pixeln (ein übliches Handy) und bei 320 (das schmalste), auch auf Deutsch, denn dort sind die Wörter länger. Die [Prüfliste](../../../docs/guides/app-audit.de.md) fragt dasselbe.
