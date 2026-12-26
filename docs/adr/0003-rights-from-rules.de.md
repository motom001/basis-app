# ADR 0003: Rechte verbundener Apps kommen aus Regeln

[English](0003-rights-from-rules.md) · **Deutsch**

- **Status:** ersetzt durch [ADR 0006](0006-one-table-of-rights.de.md); Schritt 1 war gebaut, seine Regeln ziehen in die eine Tabelle um
- **Datum:** 13.12.2026
- **Baut auf:** #197 (Rechte je verbundener App), #198 (Seite Rechte-Matrix)

## Ausgangslage

Die Rechte-Matrix (#198) zeigt verbundene Apps als Spalten und Systeme → Gruppen → Werkzeuge als Zeilen; jede Zelle hat eine Stufe oder erbt sie. Mit einigen Apps und vielen Werkzeugen wird daraus ein großes Raster, bei dem niemand mehr sieht, warum eine Zelle so steht.

Ablago hat dasselbe Problem bei Mappentypen gelöst: ein **Standard** je Mappentyp, **Regeln von oben nach unten** (wenn … dann ✓/✗, wahlweise Stopp) und ein **Testlauf**, der für eine Person und eine Mappe Schritt für Schritt zeigt, was zutraf, was gesetzt wurde und wie es danach stand. Die Rechte sind die Buchstaben C, R, U, D und P (Passwort).

CustosHome braucht dieselbe Idee für die MCP-Schnittstelle: Welche verbundene App (welcher Agent) darf an welches System, welche Gruppe, welches Werkzeug. Thomas möchte klein anfangen, um ein Gefühl dafür zu bekommen.

## Entscheidung

### 1. Schritt 1: nur R, nur „welche App liest wo“

- Das einzige Recht ist **R** (lesen). Eine App ohne R an einem Werkzeug sieht es in `tools/list` nicht und kann es nicht aufrufen.
- Das einzige Subjekt ist die **verbundene App** (OAuth-Verbindung, fester Client, API-Schlüssel). „Neue App“ ist jede App, die keine Regel nennt; für sie gilt der Standard. Ein API-Schlüssel zählt als die App `key:<id>` (#321).
- C, U, D, P (sensible Inhalte) und B (nur mit Bestätigung) kommen später; das Modell unten nimmt sie ohne neues Format auf.
- Werkzeuge, die etwas ändern, behalten ihre Stufe aus #197 (`confirm`, `write`) wie heute. R ist ein zusätzliches Tor davor: ohne R kein Aufruf. Schritt 1 kann also nur Rechte wegnehmen, nie welche dazugeben.

### 2. Ein Regelwerk je System

Wie Ablagos Regeln je Mappentyp hat jedes System (Docker, Home Assistant, Omada …) sein eigenes Regelwerk. Das hält die Listen kurz, und ein Paket kann ein sinnvolles Regelwerk für sein System mitbringen.

```ts
interface RuleSet<R extends string> {
  standard: Record<R, boolean>; // gilt, solange keine Regel etwas anderes sagt
  rules: Rule<R>[]; // von oben nach unten
}
interface Rule<R extends string> {
  id: string;
  name: string;
  when: { kind: string; value: string; not?: boolean }[]; // alle müssen zutreffen; keine: immer
  does: Partial<Record<R, "grant" | "deny">>; // ein fehlendes Recht bleibt, wie es ist („–“)
  stop?: boolean; // trifft sie zu, werden die folgenden nicht geprüft
}
```

Arten von Bedingungen in Schritt 1: `app` (App ist …) und `tool` (Werkzeug ist oder liegt in einer Gruppe, über seinen Pfad `docker.containers`). Spätere Arten sind nur neue Einträge in der Tabelle der Tests: Person hat Rolle, Uhrzeit, Datum, niemand zu Hause, Raum.

### 3. Auswertung und Testlauf sind dieselbe Funktion

`evaluate(ruleSet, context, tests)` beginnt mit dem Standard, geht die Regeln von oben nach unten durch und liefert das Ergebnis **und jeden Schritt** (Bedingungen mit Ausgang, was die Regel gesetzt hat, Stand danach, „nicht geprüft“ nach einem Stopp). Der Server nutzt das Ergebnis, die Werkbank zeigt die Schritte als Testlauf. So kann der Testlauf nie etwas anderes sagen, als der Server tut.

- **Unbekannte Art von Bedingung** (ein Regelwerk aus einer neueren Version): Die Regel gilt nur für ihre ✗ als zutreffend. Eine unbekannte Bedingung gibt nie mehr Rechte.
- **Wirksames Recht** = Regeln (R) und die bestehenden Obergrenzen: die Person hinter der Verbindung und die Scopes der Verbindung (#197). Eine Verbindung bekommt nie mehr als ihre Person.

### 4. Die Matrix bleibt, als Ergebnis

Die Matrix-Seite (#198) wird zur Übersicht über das Ergebnis: Jedes Werkzeug zeigt +R (erteilt) oder −R (entzogen); offene Gruppen zeigen nichts, eine zugeklappte Gruppe fasst zusammen, was darin steckt („+R × 2“ oder „+R × 1 −R × 1“). Ein Klick auf eine Zelle öffnet den Testlauf für diese App und dieses Werkzeug. Darunter je System: Standard, Regeln, Testlauf, aufgebaut wie in Ablago.

### 5. Wo der Code liegt

- Die Engine (`evaluate`, Typen, Prüfung) ist reines TypeScript ohne Abhängigkeiten und kommt in ein neues Paket **`@basis-app/rules`**, damit Ablago und CustosHome sie teilen, im Browser wie auf dem Server. Ablago kann seine Mappentyp-Regeln später darauf umstellen (Rechte C, R, U, D, P; Bedingungen Rolle, Person, Feld der Mappe …).
- `@basis-app/server` speichert die Regelwerke je System im `Store` (`rules:<system>`, mit Formatversion), wendet sie in `authorize` und `tools/list` an, protokolliert jede Änderung und verlangt eine frische Anmeldung, um ein Regelwerk zu speichern, das mehr erlaubt.
- `@basis-app/workbench` bringt die Seitenteile (Standard, Regel-Editor, Testlauf) und stellt sie unter die Matrix.
- Schritt 1: Die Engine liegt in `packages/rules`, der Serverteil in `Rights.setReadRules` / `mayRead` mit der Route `PUT /api/rights/rules/<system>`, die Seite ist `ReadRulesPage` (Bereich `read-rules`).

### 6. „Keins“ aus der Matrix wird zu Regeln

Vor den Leseregeln war die Stufe „Keins“ in der Spalte eines Assistenten (oder im Standard neuer Assistenten) der einzige Weg, ihm ein Werkzeug zu verbergen. `Rights.moveNoneToReadRules(verbindungen)` übernimmt das einmal beim Start in die Regeln: je betroffenem System ein Block am Ende seines Regelwerks, eine Regel je Zeile mit „Stopp“, zuerst die Zeilen jedes Assistenten, dann die des Standards, jeweils die tiefste zuerst (wie `lookUp`). „Keins“ wird zu −R; eine andere Stufe, die vor einem „Keins“ steht, lässt R, wie es ist. Weil der Block am Ende steht, nimmt er nur weg: Jeder Assistent liest danach genau, was er vorher las (ein Test prüft das an vielen ausgedachten Matrizen). Danach verlassen die „Keins“-Zeilen die Matrix; die anderen Stufen bleiben, weil sie entscheiden, was ein Assistent ändern darf. Mit `hideByRules` (CustosHome) bietet die Matrix danach für Assistenten kein „Keins“ mehr an, sodass allein die Regeln einem Assistenten ein Werkzeug verbergen.

## Folgen

- Admins schreiben eine Handvoll Regeln („Claude darf alles lesen“, „Logs nur für Claude“), statt Zellen zu füllen, und sehen bei jeder Zelle, warum sie so steht.
- Ein Begriff mehr neben den Stufen aus #197. Solange es nur R gibt, überschneiden sich beide nicht: R entscheidet „darf sehen und lesen“, die Stufe „darf ändern“.
- Die Reihenfolge zählt, wie in Ablago. Testlauf und die Zeile „nicht geprüft (Stopp davor)“ machen das sichtbar.
- Die Stufen je Verbindung aus #197 (`connection-default`, `connection:*`) wandern in Regeln, wenn C/U/D kommen; bis dahin bleiben sie.

## Noch nicht

C, U, D, P und B; Bedingungen zu Person, Rolle, Uhrzeit, Datum oder Anwesenheit; Regeln in andere Systeme kopieren; Regeln, die Pakete mitbringen. Jedes davon wird ein eigenes Issue, sobald Schritt 1 läuft.
