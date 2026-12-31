# @basis-app/rules

[English](README.de.md) · **Deutsch**

Rechte aus Regeln, für den Browser und den Server.

## Was steckt drin?

- **`evaluate`:** geht Regeln von oben nach unten durch und sagt, was erlaubt ist, mit jedem Schritt, der dahin geführt hat.
- **`parseRuleSet`:** prüft Regeln, die aus einem Browser oder einem Speicher kommen.
- **Funktionen für Automatisierungen** aus Karten: einen Satz zerlegen, Karten verschieben, kopieren und entfernen.

## Wofür ist es?

Manche Rechte passen nicht in ein Häkchen: „Dieser KI-Assistent darf die Kamera lesen, aber nur nachts.“ Aus so einem Satz wird eine Regel. Server und Seite nutzen dieselbe Funktion. Ein Probelauf auf der Seite zeigt also genau das, was der Server entscheiden wird.

## Wann brauchst du es?

- **Wenn Rechte in deiner App von Bedingungen abhängen,** etwa von Zeit, Ort oder Art eines Eintrags.
- **Wenn Leute Automatisierungen aus Karten bauen,** mit `CardFlow` aus [`@basis-app/ui`](../ui/README.de.md#automatisierungen-als-karten).
- **Nicht** für die übliche Frage, wer welches Werkzeug nutzen darf. Die beantwortet die Tabelle der Berechtigungen in [`@basis-app/server`](../server/README.de.md).

## Regeln auswerten

Rechte aus Regeln: erst ein **Standard**, dann **Regeln von oben nach unten**. Jede Regel, die zutrifft, setzt ihre Rechte (`grant` erlaubt, `deny` verbietet; ein Recht, das sie nicht nennt, bleibt, wie es ist), und eine Regel mit `stop` beendet die Prüfung. `evaluate` liefert das Ergebnis **und jeden Schritt**. So entscheidet ein Server mit derselben Funktion, die eine Seite als Probelauf zeigt.

```ts
import { evaluate, inPath, type RuleSet, type Tests } from "@basis-app/rules";

const tests: Tests<{ app: string; tool: string }> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => inPath(value, c.tool),
};
const docker: RuleSet<"R"> = {
  standard: { R: false },
  rules: [
    {
      id: "r1",
      name: "Claude reads",
      when: [{ kind: "app", value: "claude" }],
      does: { R: "grant" },
    },
  ],
};
evaluate(docker, { app: "claude", tool: "docker.containers.list" }, tests).result.R; // true
```

- Die App benennt ihre Rechte (CustosHome: `R`; Ablago: C, R, U, D, P) und ihre Arten von Bedingungen.
- Kennt die App die Art einer Bedingung nicht, wirkt von der Regel nur, was sie wegnimmt: Sie erlaubt nie mehr.
- `parseRuleSet(value, rights)` prüft Regeln aus einem Browser oder einem Speicher und gibt null zurück, wenn etwas nicht passt.

## Automatisierungen als Karten

Für Automatisierungen aus Karten, die sich wie Sätze lesen (`CardFlow` aus `@basis-app/ui`), der Teil ohne Oberfläche:

```ts
import { moveCard, sentenceParts } from "@basis-app/rules";

sentenceParts("Give {who} the task {text}.");
// [{ text: "Give " }, { value: "who" }, { text: " the task " }, { value: "text" }, { text: "." }]

moveCard({ do: ["a", "b"], else: [] }, { lane: "do", index: 0 }, { lane: "else", index: 0 });
// { do: ["b"], else: ["a"] }
```

- `sentenceParts` lässt den Satz in den Sprachdateien ganz, sodass jede Sprache ihre Werte so anordnet, wie sie es braucht.
- `insertCard`, `removeCard`, `moveCard` und `duplicateCard` arbeiten mit Karten jeder Form, verändern nie, was sie bekommen haben, und lassen alles, wie es ist, wenn es die Stelle nicht gibt. Die Zielposition zählt ohne die verschobene Karte.

Keine Abhängigkeiten; läuft im Browser und auf dem Server.
