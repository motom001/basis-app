# Protokolle

Jedes Protokoll sieht gleich aus, ob es zur App gehört, zu einem Paket oder zu den Aufrufen eines Assistenten: die neueste Zeile oben, die Filter darüber.

## Zeilen und Filter

<!-- example: log -->

- **Erste Zeile:** Uhrzeit, Stufe und woher es kommt. **Zweite Zeile:** was passiert ist, als Satz. **Dritte Zeile:** wer.
- Nur Warnungen und Fehler bekommen links einen Balken (`tone`). So fallen sie beim Rollen auf.
- `logTime` lässt das Datum bei heute weg und zeigt es bei jedem anderen Tag.
- Mit `href` hat eine Zeile eine Adresse und lässt sich weitergeben.

## Live

`LiveSwitch` schaltet es ein, `useLive` holt nach: Es ruft deine Funktion alle zwei Sekunden auf, solange „Live“ an ist und der Tab im Browser zu sehen ist.

```tsx
useLive(load, { on: live });
```

Den Bereich für das Protokoll der App bringt die Werkbank schon mit: [README](../../../packages/workbench/README.de.md). Was hineingehört und auf welcher Stufe, steht in der [Anleitung](../../../docs/guides/build-an-app.de.md#was-ins-protokoll-gehört).
