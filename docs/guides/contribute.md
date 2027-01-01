# Contribute to basis-app

**English** · [Deutsch](contribute.de.md)

You use an app of the family, build one yourself, or simply noticed something: help is welcome, and it does not have to be code. This guide goes from the smallest contribution to a change in a package.

## What helps

| You …                    | Do this                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| found a bug              | [Open an issue](https://github.com/motom001/basis-app/issues/new): what you did, what happened, what you expected, which version        |
| found a security hole    | **Not** as an issue. [Report it privately](../../SECURITY.md)                                                                           |
| miss something           | Open an issue that says who needs it and what for. The [personas](../personas.md) help with that                                        |
| stumbled over a sentence | Every page of the handbook has the link "Improve this page on GitHub" at its end. Change the German page (`.de.md`) and the English one |
| want to change code      | Read on. For more than a small fix open an issue first, so nobody builds something that does not fit                                    |

Never put real names, addresses, device ids, keys or pictures of a home into issues, examples and tests. Made-up data only.

## Set up the repository

You need Git and Node.js 22 or later. Fork the repository on GitHub, then:

```sh
git clone https://github.com/<you>/basis-app.git
cd basis-app
npm ci
npm run dev -w examples/showcase    # the showcase, with every change at once
```

The showcase runs in your browser with made-up data and needs no server. It is the best place to see a change of a control or of the Workbench. The part with sign-in runs in the demo: `npm run demo`.

## Where things are

| Folder               | What is in it                                                         |
| -------------------- | --------------------------------------------------------------------- |
| `packages/ui`        | colours, controls, the frame with its columns                         |
| `packages/workbench` | the Workbench with its standard areas                                 |
| `packages/server`    | accounts, sign-in, rights, backup, the connection for AI assistants   |
| `packages/packages`  | the package manager and the sandbox packages run in                   |
| `packages/…`         | `rules`, `postgres`, `tooling` and `create`, the starter for new apps |
| `examples/`          | the showcase and the demo with accounts                               |
| `docs/`              | guides, manual, decisions and the glossary                            |
| `website/`           | the website, and under `handbook/` this handbook with its examples    |

**Does it belong here at all?** What more than one app needs belongs in basis-app. What only one app needs stays in that app.

## A change, step by step

1. **An issue** says what is missing and for whom. New issues start as Draft; once the maintainer has approved one, it is ready to build ([the way of an issue](issue-lifecycle.md)).
2. **A branch** starts with the number of the issue and a few words: `123-wider-picker`.
3. **The change,** with a test that would fail without it. Texts people see come in German and English, both complete. For a new word look into the [glossary](../glossary.md) first: one word per thing.
4. **The checks** on your computer, the same as on GitHub:

   ```sh
   npm run lint
   npm run check    # format, types, tests and build
   ```

   While you work, one test is enough: `npx vitest run packages/ui/src/picker`.

5. **A pull request,** as a draft first, with `Closes #123` in its text. The title follows [Conventional Commits](https://www.conventionalcommits.org): `feat(ui): …` for something new, `fix(server): …` for a bug, `docs: …` for texts. Versions and changelogs are made from it, so leave those alone. When a screen changes, add pictures made with the demo data.
6. **Ready for review:** now the large checks run. When they are green and the review is done, the change is merged. It is in `next` the night after, in `beta` on Monday and in `latest` after seven days at the earliest ([releases](ci.md#releases)).

## A new control

1. **Look first:** is there one that can do it with one more option? The [overview of the controls](../../website/handbook/pages/controls.md) and the [README of `@basis-app/ui`](../../packages/ui/README.md) list them all.
2. **Build it in `packages/ui/src`:** a React component without a library of its own, colours only from `tokens.css`, class names starting with `ba-`. Export it from `src/index.ts`.
3. **It works without a mouse:** reachable with Tab, usable with the keyboard, with a name for screen readers, readable in light and dark, at least 44 × 44 pixels to tap on a phone ([small screens](../../website/handbook/pages/small-screens.md)).
4. **Test it** next to the component (`….test.tsx`), above all the keyboard.
5. **Show it:** describe it in the README of the package (`README.md` and `README.de.md`), put it on the page of building blocks in the showcase, and add an example to this handbook: a file in `website/handbook/controls/` and the line `<!-- example: name -->` on a page in `website/handbook/pages/`. The code beside the example is made from the file.

## Look at the handbook

```sh
node website/build.mjs    # into website/dist, then open handbuch/index.html
```

The handbook is made from the Markdown files of this repository. Which file stands where is in `website/handbook/contents.mjs`. A link that leads nowhere stops the build.

## The rules in full

This guide is the short version. The [working rules](../../AGENTS.md) of the family hold for every repository, also for contributions made with an AI assistant: the author of a commit is always a human, the assistant appears as co-author. Your change is published under the [Apache License 2.0](../../LICENSE); with your first pull request you agree to that once, with one sentence as a comment ([contributor terms](../contributor-terms.md)).
