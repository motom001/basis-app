# @basis-app/tooling

**English** · [Deutsch](README.de.md)

The shared settings of the tools that check the code of the family, and the builder for the websites of its apps.

## What is in it

Settings for the tools that check the code of an app: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser and gitleaks. And the command `basis-baseline`, which keeps a list of old findings.

The part `website` builds the website of an app: the manual from Markdown, and header and footer of the family.

## What it is for

The code of all apps follows the same rules, and nobody copies settings from one repository to the next. A stricter rule reaches every app with a new version of this package.

## When you need it

- **In every repository of the family,** as a development dependency. An app made by the starter has it already.
- **`basis-baseline` only** when an older repository cannot meet a new rule at once.
- **`website`** when your app has a website with its manual, so that you build only the start page yourself.
- **Never while the app runs:** it is not part of the finished app.

## Install and use

The shared configuration of the family (Ablago, CustosHome, DomusArca, DomusPagina, DomusVigil, DomusVox, laserlog and basis-app itself). An app
keeps only thin files that extend these, so a stricter rule reaches every app through a new version of this
package. How to use it and how an app overrides one rule: [CI for an app of the family](../../docs/guides/ci.md),
section "Shared configuration".

```sh
npm install --save-dev @basis-app/tooling
```

| File                     | For                | The app's own file                                                                   |
| ------------------------ | ------------------ | ------------------------------------------------------------------------------------ |
| `oxlint.json`            | oxlint             | `.oxlintrc.json`: `{ "extends": ["./node_modules/@basis-app/tooling/oxlint.json"] }` |
| `prettier.json`          | Prettier           | `.prettierrc.json`: `"@basis-app/tooling/prettier"`                                  |
| `tsconfig.base.json`     | TypeScript         | `tsconfig.json`: `{ "extends": "@basis-app/tooling/tsconfig.base.json" }`            |
| `vitest.js`              | Vitest             | `vitest.config.ts`: `testDefaults` and `project()` from `@basis-app/tooling/vitest`  |
| `knip.json`              | knip               | `knip.config.ts`: spreads `@basis-app/tooling/knip.json`                             |
| `dependency-cruiser.cjs` | dependency-cruiser | `.dependency-cruiser.cjs`: `extends: "@basis-app/tooling/dependency-cruiser"`        |
| `gitleaks.toml`          | gitleaks           | `.gitleaks.toml`: `[extend] path = "node_modules/@basis-app/tooling/gitleaks.toml"`  |

- **oxlint:** the `correctness` category, React hooks, `prefer-const`, `eqeqeq`, `no-var`, `no-explicit-any`
  (not in tests) and `consistent-type-imports`.
- **Prettier:** 100 characters, double quotes.
- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- **Vitest:** globals and Node by default; `project(name, config)` for one project of several.
- **knip** (dead code and unused packages) is what the shared workflow `node-ci.yml` runs when an app has a
  `knip.config.ts`, and **gitleaks** (secrets) in every repository; **dependency-cruiser** (layers) is optional, for apps that have grown.

The command `basis-baseline` keeps the list of findings a repository already had when a stricter rule came
(`.github/findings-baseline.json`): new code is fully strict, and the list may only get shorter. See
[Baseline](../../docs/guides/ci.md#baseline-of-existing-findings).

## Website with manual

`buildManual` turns the Markdown files of the manual into pages, English and German (`setup.md` and `setup.de.md`). Headings get the anchors of GitHub, links to other files lead to GitHub, tables scroll on a phone, and a page, link, heading or picture that does not exist stops the build. `website` puts head, header and footer around a page, as the [guide for websites](../../docs/guides/website-and-readme.md) asks for. Writing and copying the files stays with your script:

![The manual of an app on a computer](../../docs/screenshots/website/manual.png)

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

- **Styles:** `tokens.css` and `web.css` from `@basis-app/ui`, `manual.css` from `@basis-app/tooling/website/manual.css`, then your own with the colours of the app.
- **Start page of the manual:** `start` makes it, with the search and a tile for each area. Without it the first page of `pages` is the start.
- **Areas:** `area` of each page is `learn`, `install`, `use`, `manage`, `help` or `contribute` ([what they mean](../../docs/guides/website-and-readme.md#manual)); `group` puts a heading above pages of a large area. `areas` replaces them, for a manual for developers.
- **Search:** `files` holds its script and one index for each language, in the folder `manual/`. Without them the page works, only the search field stays away.
- **Videos:** a picture that leads to an `.mp4` or `.webm` becomes a player that loads nothing before it is started.
- **A page put together by yourself** gets the same bar and navigation from `manualLayout`, as the manual of basis-app.de does.
- **Start page of the website:** your own HTML as `main` of `site.page`; `sections` shows its parts below the header.
- **More in header and footer:** `navigation` (`videos`, `packages`, `demo`, in this order whatever you write first) and `links`.
- **A website that is a part of another,** such as a package archive at its own address: `part` is the chip behind the name on every page, `home` and `manual` are whole addresses of the other website, and `sections` with `href` shows its own pages in the second row.
- **`404.html` and the package catalogue** take `base`, a whole address before every path; `site.header` and `site.footer` give the two alone.
- **A picture with a width** is written as `<img src="a.png" width="300" alt="…">`. Other HTML is shown as text unless `html` takes it over.

No code runs at install.
