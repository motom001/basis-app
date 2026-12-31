# basis-app

The shared base of [Ablago](https://github.com/motom001/dms), [DomusVox](https://github.com/motom001/domusvox) and [laserlog](https://github.com/motom001/laserlog): building blocks, the three-column frame and the Workbench, built once and used by every app.

**English** · [Deutsch](README.de.md)

## Why

Each app solved the same things on its own: columns you can resize, buttons, colours, designs, tours, backup, sign-in. A fix in one app did not reach the others. Here each piece lives once, as a package. An app pulls in a new version, and the fix is there.

This is not a template repository. Nothing is copied; every app depends on the packages and gets updates through new versions.

## See it, then build on it

- **Showcase:** an app built on basis-app that runs entirely in your browser, with made-up data: <https://basis-app.de/showcase/>. As a Docker image with real sign-in and users: `docker run --rm -p 8080:8080 -v showcase-data:/data ghcr.io/motom001/basis-app-showcase:next`. More in [`examples/showcase`](examples/showcase/README.md).
- **The family at a glance (draft):** which apps stand on basis-app and how everything hangs together: <https://basis-app.de/en/>. Made from [`website/`](website/README.md).
- **Manual:** [Build an app on basis-app](docs/guides/build-an-app.md), step by step from an empty app to the Workbench, your own areas and the standard ones.
- **All docs at a glance:** [`docs/`](docs/README.md), with a short overview per folder (decisions, guides, manual, screenshots).
- **With accounts and an AI connector:** the [demo pantry](examples/demo/README.md), also as a Docker image.

## Packages

| Package                | What it is                                                                                                                            | Status      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `@basis-app/ui`        | Design tokens, designs, building blocks, the three-column frame                                                                       | in progress |
| `@basis-app/workbench` | Overview, show and hide areas, package manager, tours, tips, region, language                                                         | planned     |
| `@basis-app/packages`  | Package manager, signed catalogues, WebAssembly package runner, registry tools                                                        | planned     |
| `@basis-app/server`    | Accounts, sign-in protection, emergency access, backup, recycle bin, e-mail, log, maintenance mode                                    | planned     |
| `@basis-app/rules`     | Rights from rules: a standard, rules from top to bottom and a test run ([ADR 0003](docs/adr/0003-rights-from-rules.md))               | in progress |
| `@basis-app/postgres`  | For apps that need a database server: connection, locks between processes, migrations ([ADR 0007](docs/adr/0007-postgres-package.md)) | in progress |
| `@basis-app/licenses`  | Licence rule, reasons for the common base, notices of an app and the check of its image                                               | in progress |
| `@basis-app/create`    | Starts a new app with one command: server, sign-in, Workbench, tests, CI, logo                                                        | in progress |
| `@basis-app/tooling`   | Shared configuration: oxlint, Prettier, TypeScript, Vitest, knip, dependency-cruiser, gitleaks                                        | in progress |

The building blocks are written against the React API. Preact apps (DomusVox) use them through `preact/compat`.

## Rules

- Code and docs in English, German is the first further language of every text.
- No personal data, ever: examples use made-up data.
- Apache License 2.0.
- Every issue starts from a [persona](docs/personas.md); labels are code in `.github/labels.yml`.
- A new repository of the family is set up with the [checklist for a new repository](docs/new-repository.md).

## Licence

[Apache-2.0](LICENSE)
