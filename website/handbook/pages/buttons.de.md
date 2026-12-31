# Schaltflächen

Eine Schaltfläche sagt mit ihrer Farbe, was passiert. Darum hat jede Art genau eine Bedeutung, und die ist in jeder App gleich.

## Arten

<!-- example: button-kinds -->

| `kind`      | Wofür                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------- |
| `primary`   | das eine, wofür man hier ist; höchstens einmal je Seite oder Fenster                         |
| `create`    | etwas Neues, immer mit einem Plus davor: „+ Raum“                                            |
| `secondary` | alles andere; das bekommst du ohne `kind`                                                    |
| `danger`    | nimmt etwas weg; rot erst beim Darüberfahren und im Fokus, damit eine Seite nicht erschreckt |
| `link`      | ein leiser Weg weiter, mitten im Text                                                        |

- **Nenn die Sache beim Namen:** „Raum löschen“ statt „Löschen“ oder „OK“. Schaltflächen werden gelesen, bevor jemand den Text drumherum liest.
- **`ButtonRow`** stellt Schaltflächen nebeneinander und bricht sie auf dem Handy um.
- **`busy`** zeigt, dass etwas läuft, und nimmt keinen zweiten Klick an.
- Ein Link, der wie eine Schaltfläche aussieht, bekommt sein Aussehen von `buttonLook()` und bleibt ein Link.

## Eine Schaltfläche, die sagt, wie es ausging

`ActionButton` nimmt dir alles rund um den Klick ab: „Läuft …“, das Ergebnis, den Fehler und den Grund, warum etwas gesperrt ist. Probier alle drei aus.

<!-- example: action-button -->

- **Ergebnis:** Gib `{ tone, text }` zurück, dann steht es unter der Schaltfläche und wird vorgelesen.
- **Fehler:** Wirf ihn, dann steht dort sein Text.
- **Mit Grund gesperrt:** Die Schaltfläche bleibt erreichbar und erklärt sich. Ist sie nur blass, müssen alle raten.
- **Erst fragen:** `confirm` stellt deine Rückfrage, bevor etwas läuft.

Alle Einstellungen stehen im [README](../../../packages/ui/README.md#actionbutton) (auf Englisch).

## Mehrere Handlungen hinter einer Schaltfläche

Bietet eine Zeile oder Seite mehr als zwei oder drei Handlungen, dann gehören die selteneren in ein Menü.

<!-- example: menu -->

- **Ein gesperrter Eintrag sagt, warum,** direkt darunter. Fehlte er ganz, würden alle danach suchen.
- **Was etwas löscht, steht am Ende und fragt immer erst:** `danger` ist die Rückfrage. Dafür braucht deine App einmal `<Questions />` ([Fenster](dialogs.de.md#fragen-bevor-etwas-passiert)).
- **Gruppen** mit Überschrift (`group`) helfen ab etwa sechs Einträgen.
- **`control`** öffnet dasselbe Menü von außen, zum Beispiel mit einem Rechtsklick auf die Zeile.
- Auf dem Handy ist das Menü ein Blatt am unteren Rand.
