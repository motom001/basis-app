# basis-app

**English** · [Deutsch](README.de.md)

[![Licence](https://img.shields.io/badge/Licence-Apache--2.0-blue)](LICENSE)
[![Support the project](https://img.shields.io/badge/Support-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)

The shared base of [Ablago](https://github.com/motom001/dms), [CustosHome](https://github.com/motom001/custoshome), [DomusArca](https://github.com/motom001/domusarca), [DomusPagina](https://github.com/motom001/domuspagina), [DomusVigil](https://github.com/motom001/domusvigil) and [DomusVox](https://github.com/motom001/domusvox): building blocks, sign-in and accounts, the Workbench and the package manager, built once and used by every app. [laserlog](https://github.com/motom001/laserlog) belongs to the family too and uses no package yet.

Pictures, the apps and the handbook: **[basis-app.de](https://basis-app.de/en/)**. This page is the technical part.

## Why

Each app solved the same things on its own: columns you can resize, buttons, colours, designs, tours, backup, sign-in. A fix in one app did not reach the others. Here each piece lives once, as a package. An app pulls in a new version, and the fix is there.

This is not a template repository. Nothing is copied; every app depends on the packages and gets updates through new versions.

## See it, then build on it

- **Showcase:** an app built on basis-app that runs entirely in your browser, with made-up data: <https://basis-app.de/showcase/>. As a Docker image with real sign-in and users: `docker run --rm -p 8080:8080 -v showcase-data:/data ghcr.io/motom001/basis-app-showcase:next`. More in [`examples/showcase`](examples/showcase/README.md).
- **The family at a glance:** which apps stand on basis-app and how everything hangs together: <https://basis-app.de/en/>. Made from [`website/`](website/README.md).
- **Manual:** [Build an app on basis-app](docs/guides/build-an-app.md), step by step from an empty app to the Workbench, your own areas and the standard ones.
- **All docs at a glance:** [`docs/`](docs/README.md), with a short overview per folder (decisions, guides, manual, screenshots).
- **With accounts and an AI connector:** the [demo pantry](examples/demo/README.md), also as a Docker image.

## Packages

| Package                | What it is                                                                                                                            | Status         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `@basis-app/ui`        | Design tokens, designs, building blocks, the three-column frame                                                                       | on npm         |
| `@basis-app/workbench` | Overview, show and hide areas, package manager, tours, tips, region, language                                                         | on npm         |
| `@basis-app/packages`  | Package manager, signed catalogues, WebAssembly package runner, registry tools                                                        | on npm         |
| `@basis-app/server`    | Accounts, sign-in protection, emergency access, backup, recycle bin, e-mail, log, maintenance mode                                    | on npm         |
| `@basis-app/rules`     | Rights from rules: a standard, rules from top to bottom and a test run ([ADR 0003](docs/adr/0003-rights-from-rules.md))               | on npm         |
| `@basis-app/postgres`  | For apps that need a database server: connection, locks between processes, migrations ([ADR 0007](docs/adr/0007-postgres-package.md)) | on npm         |
| `@basis-app/licenses`  | Licence rule, reasons for the common base, notices of an app and the check of its image                                               | not on npm yet |
| `@basis-app/create`    | Starts a new app with one command: server, sign-in, Workbench, tests, CI, logo                                                        | on npm         |
| `@basis-app/tooling`   | Shared configuration: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser, gitleaks                                        | on npm         |

New versions come in three channels: `next`, `beta` and `latest` ([releases](AGENTS.md#releases)). Which app uses which package is on [basis-app.de](https://basis-app.de/en/).

The building blocks are written against the React API. Preact apps (DomusVox) use them through `preact/compat`.

## Rules

- Code and docs in English, German is the first further language of every text.
- No personal data, ever: examples use made-up data.
- Apache License 2.0.
- Every issue starts from a [persona](docs/personas.md); labels are code in `.github/labels.yml`.
- A new repository of the family is set up with the [checklist for a new repository](docs/new-repository.md).

## Licence

[Apache-2.0](LICENSE)
