# Symbole

Die Familie nutzt die Formen von [Lucide](https://lucide.dev), und nur die, die gebraucht werden. Ein Symbol ist so hoch wie der Text daneben und übernimmt dessen Farbe.

```tsx
import { Icon } from "@basis-app/ui";

<Icon name="archive" />;
```

## Alle auf einen Blick

<!-- drawn: all-icons -->

- **Ein Symbol steht nie allein.** Bildschirmleser sehen es nicht, darum steht das Wort daneben, oder die Schaltfläche bekommt ein `aria-label`.
- **Eine Bedeutung je Symbol,** in jeder App dieselbe.
- **Eines fehlt?** Trag seinen Namen in `scripts/icons.mjs` ein, starte das Skript und öffne einen Pull Request ([wie du etwas beiträgst](../../../docs/guides/contribute.de.md)).
