# @basis-app/create

**English** · [Deutsch](README.de.md)

Starts a new app of the family with one command.

## What is in it

- **The command `npm create @basis-app`:** writes a new app that runs at once.
- **The command `basis-logo`:** makes a placeholder logo from a name and a colour.

## What it is for

A new app of the family needs the same start every time: sign-in, Workbench, work area, tests, CI, Dockerfile. The starter puts it together from the packages, so you begin with what makes your app special.

## When you need it

- **Once, at the very beginning of a new app.** After that your app does not depend on it.
- **Again only for the logo,** when name or colour change.
- **Not** for an app that exists already: there you add the packages one by one ([guide](../../docs/guides/build-an-app.md)).

## Start an app

One command writes a new app of the family ([guide](../../docs/guides/build-an-app.md#0-start-with-one-command)):

```sh
npm create @basis-app
```

It asks for the app's name, the prefix of its settings (`PANTRY`) and one colour, writes the app into a new folder and installs its packages. Without questions:

```sh
npm create @basis-app -- demo-pantry --name "Demo pantry" --prefix PANTRY --colour "#2f6f4f" --repository OWNER/demo-pantry
```

| Option         | Default                |                                                                       |
| -------------- | ---------------------- | --------------------------------------------------------------------- |
| folder         | the name in lower case | new, or empty except for `.git`                                       |
| `--name`       | asked                  | letters, digits, spaces, dots, dashes and apostrophes, at most 40     |
| `--prefix`     | from the name          | start of the app's settings in the environment, such as `PANTRY_PORT` |
| `--colour`     | `#2f6f4f`              | buttons, links and the placeholder logo                               |
| `--repository` | `OWNER/<name>`         | for links, issues and the first steps in the README                   |
| `--yes`        |                        | take the defaults instead of asking; `--name` is needed               |
| `--no-install` |                        | only write the files                                                  |

## What it writes

Everything the apps share comes from the packages; the files are only what belongs to the app: a server put together from `@basis-app/server` and `@basis-app/workbench`, the page, one small work area of its own next to the Workbench (notes, with made-up data, in two columns), My account as a window with passkeys, texts in English and German, tests, CI, a Dockerfile with [labels that name the app](../../docs/guides/container-labels.md), a compose file and the workflow for the image, a placeholder logo, personas, labels, issue forms and the first steps on GitHub.

The files are in [`template/`](template), with `{{name}}`, `{{prefix}}` and the like as blanks (`src/create.ts` lists them). A file that npm would leave out (`.gitignore`) or that a tool would read here (`.oxlintrc.json`) starts with `_` instead of the dot. The versions a new app gets are the `devDependencies` of this package, so Dependabot and the releases keep them fresh.

`npm run starter:check` in the root of this repository packs the packages, writes an app, installs it, runs its checks, starts it both ways and signs in; CI does the same before a merge.

## Only the logo

```sh
npx --package @basis-app/create basis-logo --name "Demo pantry" --colour "#2f6f4f" --out public
```

A placeholder logo from the app's name and one colour ([guide](../../docs/guides/logo.md)). In code: `logoFiles({ name, colour })`, `logoSvg(…)`, `logoPng(…, size)`, `socialPreview(…)` from `@basis-app/create/logo`.

No dependencies; Node 22.18 or later for the app it writes.
