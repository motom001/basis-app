# ADR 0003: Regeln, die sich selbst erklären

[English](0003-rights-from-rules.md) · **Deutsch**

Hängt ein Recht von Bedingungen ab, steht es in Regeln von oben nach unten, und die Seite zeigt zu jeder Antwort, wie sie zustande kam. Was KI-Assistenten und API-Schlüssel dürfen, steht nicht in Regeln, sondern in einer Tabelle: [ADR 0006](0006-one-table-of-rights.de.md).

![Standard, Regel 1, Regel 2 mit Stopp, Regel 3 nicht geprüft; evaluate gibt Ergebnis und Schritte an Server und Seite](pictures/0003.de.svg)

## Zielbild

- **Sagen, wie man es laut sagen würde:** „In diesem Ordner lesen alle, nur die Buchhaltung ändert etwas.“
- **Sehen, warum.** Für eine Person und einen Eintrag zeigt die Seite Schritt für Schritt, was gegriffen hat.
- **Eine Form für jede App.** Ablagos Rechte je Mappentyp und Bedingungen in anderen Apps sind dieselbe Sache.

## Entscheidungen

### 1. Ein Standard, dann Regeln von oben nach unten

Zuerst steht, was ohne jede Regel gilt. Dann kommen die Regeln der Reihe nach; jede hat Bedingungen und sagt zu jedem Recht ja, nein oder nichts. „Stopp“ beendet die Prüfung.

**Warum:** Eine Tabelle aller Personen und aller Einträge hat bald Tausende Zellen. Ein paar Sätze in einer Reihenfolge sagen dasselbe und lassen sich lesen. Filter für E-Mails arbeiten genauso, man kennt das also.

### 2. Ein Regelsatz je Sache

Jeder Mappentyp, jedes System hat seine eigene kurze Liste.

**Warum:** In einer langen Liste findet niemand die Regel, auf die es ankommt, und eine Änderung an einer Stelle würde an einer anderen wirken.

### 3. Auswertung und Probelauf sind dieselbe Funktion

`evaluate` liefert das Ergebnis **und jeden Schritt**. Der Server nimmt das Ergebnis, die Seite zeigt die Schritte.

**Warum:** Ein Probelauf mit eigenem Code würde früher oder später etwas anderes sagen, als der Server tut. So kann das nicht passieren.

### 4. Im Zweifel wird nichts zusätzlich erlaubt

Kennt eine App eine Art von Bedingung nicht, etwa weil eine neuere Version sie geschrieben hat, nimmt die Regel nur weg. Und keine Regel gibt einem KI-Assistenten mehr, als der Mensch dahinter hat.

**Warum:** Ein Fehler darf jemanden aussperren, aber keine Tür öffnen.

### 5. Ein kleines Paket ohne Abhängigkeiten

Der Code steckt in [`@basis-app/rules`](../../packages/rules/README.de.md) und läuft im Browser und auf dem Server. Die App benennt ihre Rechte und ihre Arten von Bedingungen.

**Warum:** Nur so können beide Seiten dieselbe Funktion nutzen, und das Paket muss nichts von Ordnern oder Geräten wissen.

## Warum KI-Assistenten stattdessen eine Tabelle haben

Bei ihnen ist die Frage eine andere: „Was darf Claude hier?“ Die Antwort soll auf einen Blick zu sehen und mit einem Klick zu ändern sein. Bedingungen braucht man dort kaum, und Regeln neben einer Tabelle hießen, an zwei Stellen nachzusehen. Die Tabelle erklärt [ADR 0006](0006-one-table-of-rights.de.md).

## Was daraus folgt

- Auf die Reihenfolge der Regeln kommt es an. Der Probelauf zeigt sie, mit „nicht geprüft“ für alles nach einem Stopp.
- Eine neue Art von Bedingung ist ein weiterer Eintrag in der Liste der App; die Form der Regeln bleibt.
