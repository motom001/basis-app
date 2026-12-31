# @basis-app/tooling

[English](README.de.md) · **Deutsch**

Die gemeinsamen Einstellungen für die Werkzeuge, die den Code der Familie prüfen.

## Was steckt drin?

Einstellungen für die Werkzeuge, die den Code einer App prüfen: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser und gitleaks. Dazu der Befehl `basis-baseline`, der eine Liste alter Funde führt.

## Wofür ist es?

Der Code aller Apps folgt denselben Regeln, und niemand kopiert Einstellungen von einem Repository ins nächste. Eine strengere Regel erreicht jede App mit einer neuen Version dieses Pakets.

## Wann brauchst du es?

- **In jedem Repository der Familie,** als Abhängigkeit für die Entwicklung. Eine App vom Starter hat es schon.
- **`basis-baseline` nur,** wenn ein älteres Repository eine neue Regel nicht sofort erfüllen kann.
- **Nie, während die App läuft:** In der fertigen App steckt es nicht.

## Installieren und benutzen

Eine App behält nur schmale Dateien, die auf diesen aufbauen. Wie das geht und wie eine App eine einzelne Regel ändert: [CI für eine App der Familie](../../docs/guides/ci.de.md), Abschnitt „Gemeinsame Konfiguration“.

```sh
npm install --save-dev @basis-app/tooling
```

| Datei                    | Für                | Die eigene Datei der App                                                             |
| ------------------------ | ------------------ | ------------------------------------------------------------------------------------ |
| `oxlint.json`            | oxlint             | `.oxlintrc.json`: `{ "extends": ["./node_modules/@basis-app/tooling/oxlint.json"] }` |
| `prettier.json`          | Prettier           | `.prettierrc.json`: `"@basis-app/tooling/prettier"`                                  |
| `tsconfig.base.json`     | TypeScript         | `tsconfig.json`: `{ "extends": "@basis-app/tooling/tsconfig.base.json" }`            |
| `vitest.js`              | Vitest             | `vitest.config.ts`: `testDefaults` und `project()` aus `@basis-app/tooling/vitest`   |
| `knip.json`              | knip               | `knip.config.ts`: übernimmt `@basis-app/tooling/knip.json`                           |
| `dependency-cruiser.cjs` | dependency-cruiser | `.dependency-cruiser.cjs`: `extends: "@basis-app/tooling/dependency-cruiser"`        |
| `gitleaks.toml`          | gitleaks           | `.gitleaks.toml`: `[extend] path = "node_modules/@basis-app/tooling/gitleaks.toml"`  |

- **oxlint:** die Kategorie `correctness`, React-Hooks, `prefer-const`, `eqeqeq`, `no-var`, `no-explicit-any` (nicht in Tests) und `consistent-type-imports`.
- **Prettier:** 100 Zeichen, doppelte Anführungszeichen.
- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- **Vitest:** globale Funktionen und Node als Vorgabe; `project(name, config)` für ein Projekt von mehreren.
- **knip** (toter Code und unbenutzte Pakete) läuft im gemeinsamen Workflow `node-ci.yml`, wenn eine App eine `knip.config.ts` hat, und **gitleaks** (Geheimnisse) in jedem Repository. **dependency-cruiser** (Schichten) ist freiwillig, für Apps, die gewachsen sind.

Der Befehl `basis-baseline` führt die Liste der Funde, die ein Repository schon hatte, als eine strengere Regel kam (`.github/findings-baseline.json`): Für neuen Code gilt alles streng, und die Liste darf nur kürzer werden. Mehr dazu: [Bestand alter Funde](../../docs/guides/ci.de.md#bestand-alter-funde).

Beim Installieren läuft kein Code.
