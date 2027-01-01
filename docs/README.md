# Docs of basis-app

**English** · [Deutsch](README.de.md)

Everything written about basis-app, in short, so you find the right page quickly. Every page exists in English and German (`*.de.md`). The packages explain their own API in their READMEs under [`packages/`](../packages); the [showcase](../examples/showcase/README.md) and the [demo](../examples/demo/README.md) show them working.

## Folders

| Folder                                  | What is in it                                                                                               | Read it when                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [`adr/`](adr/README.md)                 | Architecture decisions: why the server, the Workbench, rights, connections and the REST API look as they do | you want to know why something is built this way      |
| [`guides/`](guides/README.md)           | Guides for developers: build an app, add the server, CI, licences, start page and status                    | you build or maintain an app of the family            |
| [`manual/`](manual/README.md)           | The manual for the people of an app: backup, encryption, sign-in, maintenance, recycle bin …                | you look up how a feature behaves, or write help text |
| [`screenshots/`](screenshots/README.md) | Pictures for the READMEs, guides and pull requests, made with demo data                                     | you need a picture or replace one                     |

## Pages at the top

| Page                                      | In short                                                                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Glossary](glossary.md)                   | One word per thing for every app, German and English, with meaning and how plain it is. Written from [`glossary.yml`](glossary.yml) by `node scripts/glossary.mjs`; change the YAML, not the page. |
| [Personas](personas.md)                   | Who every issue starts from: Dana (app developer), Sam (admin of an app), Lea (a person with an account), the AI assistant, Mo (maintainer). Each has a `persona:` label.                          |
| [New repository](new-repository.md)       | Checklist for setting up a new repository of the family: create, first commit, settings, protect `main`, security, Actions, workflows and labels, check.                                           |
| [Contributor terms](contributor-terms.md) | What you confirm once with your first pull request: Apache License 2.0 and Developer Certificate of Origin.                                                                                        |

## Where to start

- **New to basis-app:** the [README](../README.md), then [Build an app on basis-app](guides/build-an-app.md).
- **Adding accounts and an AI connector:** [Add `@basis-app/server`](guides/server.md), then [ADR 0001](adr/0001-server-technology.md).
- **Writing an issue:** [personas](personas.md) and the [glossary](glossary.md).
- **A question from a person using an app:** the [manual](manual/README.md).

The rules for all repositories of the family are in [`AGENTS.md`](../AGENTS.md).
