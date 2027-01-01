# @basis-app/tooling

**English** · [Deutsch](README.de.md)

The shared settings of the tools that check the code of the family.

## What is in it

Settings for the tools that check the code of an app: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser and gitleaks. And the command `basis-baseline`, which keeps a list of old findings.

## What it is for

The code of all apps follows the same rules, and nobody copies settings from one repository to the next. A stricter rule reaches every app with a new version of this package.

## When you need it

- **In every repository of the family,** as a development dependency. An app made by the starter has it already.
- **`basis-baseline` only** when an older repository cannot meet a new rule at once.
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

No code runs at install.
