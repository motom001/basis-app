# Werte auf einen Blick

Für eine Schnellübersicht: Wie ist es jetzt, wie war es vorher, und wann wird es knapp? Keines dieser Elemente weiß, was es zeigt. Deine App gibt ihre Daten, die Einheit und die Grenzen hinein. Der Systemzustand in der Werkbank besteht daraus, und deine Übersicht über Temperaturen, Solarstrom oder Vorräte kann es auch.

## Ein Wert mit seinem Verlauf

Fahr über eine Kurve oder geh mit Tab darauf und nimm die Pfeiltasten: Oben rechts stehen Zeit und Wert dieser Stelle.

<!-- example: trends -->

- **`format`** schreibt einen Wert mit seiner Einheit. Jede Zahl an der Kurve geht hindurch.
- **`from` und `to`** legen den Bereich fest. Prozente gehen bis 100, sonst sehen ruhige 3 % wie ein Gebirge aus. Ohne Angabe beginnt die Kurve bei 0 und endet etwas über dem höchsten Wert.
- **`null`** ist ein Wert, der nicht gemessen wurde. Dort hat die Kurve eine Lücke; füll sie nicht mit einer 0 oder einer Schätzung.
- **`now`**, wenn du einen neueren Wert hast als den letzten Punkt.
- **`Trends`** stellt mehrere nebeneinander und auf dem Handy untereinander. Eine Kurve zeigt eine Sache: Zwei Einheiten gehören in zwei Kurven.

## Wie voll etwas ist

<!-- example: fill-levels -->

- **`marks`** zeigen, wo die Warnung beginnt und wo die Grenze liegt.
- **`tone`** färbt den Balken, wenn sein Zustand gut oder schlecht ist. Sag dasselbe in `state` mit einem Wort, denn nicht alle sehen die Farbe. Ohne `tone` hat der Balken die Akzentfarbe und wertet nicht.
- **Die Zahlen stehen darunter.** Ein Balken allein sagt nicht, ob 7 % nun 2 GB oder 2 TB sind.
- **`share={null}`**, wenn es sich nicht messen lässt: kein Balken, und dein Text sagt, warum.

## Eine Tabelle nur zum Lesen

Hinter Messwerten liegt oft keine Seite. Lass `href` weg, dann führen die Zeilen nirgendwohin.

<!-- example: table-to-read -->

Auf dem Handy bleibt jede Spalte, jeder Wert mit seinem Titel, denn keine andere Seite zeigt den Rest. Führen die Zeilen doch irgendwohin, nimm [eine Tabelle mit Links](tables.de.md#eine-tabelle).
