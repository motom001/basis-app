# @basis-app/tooling

[English](README.de.md) · **Deutsch**

Die gemeinsamen Einstellungen für die Werkzeuge, die den Code der Familie prüfen, und der Baukasten für die Webseiten ihrer Apps.

## Was steckt drin?

Einstellungen für die Werkzeuge, die den Code einer App prüfen: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser und gitleaks. Dazu der Befehl `basis-baseline`, der eine Liste alter Funde führt.

Der Teil `website` baut die Webseite einer App: das Handbuch aus Markdown sowie Kopf- und Fußzeile der Familie.

## Wofür ist es?

Der Code aller Apps folgt denselben Regeln, und niemand kopiert Einstellungen von einem Repository ins nächste. Eine strengere Regel erreicht jede App mit einer neuen Version dieses Pakets.

## Wann brauchst du es?

- **In jedem Repository der Familie,** als Abhängigkeit für die Entwicklung. Eine App vom Starter hat es schon.
- **`basis-baseline` nur,** wenn ein älteres Repository eine neue Regel nicht sofort erfüllen kann.
- **`website`,** wenn deine App eine Webseite mit Handbuch hat; dann baust du nur die Startseite selbst.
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

## Webseite mit Handbuch

`buildManual` macht aus den Markdown-Dateien des Handbuchs Seiten, auf Deutsch und Englisch (`setup.de.md` und `setup.md`). Überschriften bekommen die Sprungmarken von GitHub, Links zu anderen Dateien führen zu GitHub, Tabellen lassen sich auf dem Handy schieben, und eine fehlende Seite, Überschrift oder Datei, ein Link ins Leere oder ein fehlendes Bild hält den Bau an. `website` setzt Kopf- und Fußzeile um eine Seite, wie es der [Leitfaden für Webseiten](../../docs/guides/website-and-readme.de.md) verlangt. Dateien schreiben und kopieren bleibt bei deinem Skript:

![Das Handbuch einer App am Rechner](../../docs/screenshots/website/manual-de.png)

```ts
import { buildManual, website } from "@basis-app/tooling/website";

const repository = "https://github.com/OWNER/REPO";
const site = website({
  app: { id: "pantry", name: "Pantry" },
  address: "https://pantry.example.org/",
  repository,
  home: { de: "de/", en: "en/" },
  manual: { de: "de/manual/", en: "en/manual/" },
  styles: ["tokens.css", "web.css", "manual.css", "site.css"],
});
const page = (id, source, area) => ({
  id,
  source,
  area,
  path: { de: `de/manual/${id}/`, en: `en/manual/${id}/` },
});
const { pages, pictures, files } = buildManual({
  root: process.cwd(),
  repository,
  start: {
    path: { de: "de/manual/", en: "en/manual/" },
    title: { de: "Handbuch für Pantry", en: "Manual of Pantry" },
    lead: {
      de: "Vom ersten Glas bis zum vollen Regal.",
      en: "From the first jar to a full shelf.",
    },
    example: { de: "Vorrat, Docker", en: "stock, Docker" },
  },
  pages: [page("setup", "docs/setup", "install"), page("stock", "docs/stock", "use")],
});
for (const page of pages) write(page.path, site.page({ ...page, current: "manual" }));
for (const { from, to } of pictures) copy(from, to);
for (const { path, content } of files) write(path, content);
```

- **Stile:** `tokens.css` und `web.css` aus `@basis-app/ui`, `manual.css` aus `@basis-app/tooling/website/manual.css`, danach deine eigenen mit den Farben der App.
- **Startseite des Handbuchs:** `start` macht sie, mit der Suche und einer Kachel je Bereich. Ohne sie ist die erste Seite von `pages` der Anfang.
- **Bereiche:** `area` jeder Seite ist `learn`, `install`, `use`, `manage`, `help` oder `contribute` ([was sie bedeuten](../../docs/guides/website-and-readme.de.md#handbuch)); `group` setzt in einem großen Bereich eine Überschrift über Seiten. `areas` ersetzt sie, für ein Handbuch für Entwickler.
- **Suche:** `files` enthält ihr Skript und einen Index je Sprache, im Ordner `manual/`. Ohne sie funktioniert die Seite, nur das Suchfeld bleibt weg.
- **Videos:** Aus einem Bild, das zu einer `.mp4` oder `.webm` führt, wird ein Player, der vor dem Start nichts lädt.
- **Eine selbst zusammengesetzte Seite** bekommt dieselbe Leiste und Navigation von `manualLayout`, so wie das Handbuch von basis-app.de.
- **Startseite der Webseite:** dein eigenes HTML als `main` von `site.page`; `sections` zeigt ihre Abschnitte unter der Kopfzeile.
- **Mehr in Kopf- und Fußzeile:** `navigation` (`videos`, `packages`, `demo`, in dieser Reihenfolge, egal was du zuerst schreibst) und `links`.
- **Eine Webseite, die Teil einer anderen ist,** etwa ein Paketarchiv unter eigener Adresse: `part` ist der Chip hinter dem Namen auf jeder Seite, `home` und `manual` sind ganze Adressen der anderen Webseite, und `sections` mit `href` zeigt ihre eigenen Seiten in der zweiten Zeile.
- **`404.html` und der Paketkatalog** nehmen `base`, eine ganze Adresse vor jedem Pfad; `site.header` und `site.footer` geben die beiden einzeln.
- **Ein Bild mit einer Breite** schreibst du als `<img src="a.png" width="300" alt="…">`. Anderes HTML erscheint als Text, außer `html` übernimmt es.

Bei der Installation läuft kein Code.
