# basis-app

The shared base of [Ablago](https://github.com/motom001/dms), [DomusVox](https://github.com/motom001/domusvox) and [laserlog](https://github.com/motom001/laserlog): building blocks, the three-column frame and the Workbench, built once and used by every app.

**English** · [Deutsch](README.de.md)

## Why

Each app solved the same things on its own: columns you can resize, buttons, colours, designs, tours, backup, sign-in. A fix in one app did not reach the others. Here each piece lives once, as a package. An app pulls in a new version, and the fix is there.

This is not a template repository. Nothing is copied; every app depends on the packages and gets updates through new versions.

## Packages

| Package                | What it is                                                                                         | Status      |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ----------- |
| `@basis-app/ui`        | Design tokens, designs, building blocks, the three-column frame                                    | in progress |
| `@basis-app/workbench` | Overview, show and hide areas, package manager, tours, tips, region, language                      | planned     |
| `@basis-app/packages`  | Package manager, signed catalogues, WebAssembly package runner, registry tools                     | planned     |
| `@basis-app/server`    | Accounts, sign-in protection, emergency access, backup, recycle bin, e-mail, log, maintenance mode | planned     |

The building blocks are written against the React API. Preact apps (DomusVox) use them through `preact/compat`.

## Rules

- Code and docs in English, German is the first further language of every text.
- No personal data, ever: examples use made-up data.
- Apache License 2.0.
- Every issue starts from a [persona](docs/personas.md); labels are code in `.github/labels.yml`.
- A new repository of the family is set up with the [checklist for a new repository](docs/new-repository.md).

## Licence

[Apache-2.0](LICENSE)
