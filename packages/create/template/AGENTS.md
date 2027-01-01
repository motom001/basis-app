# Working rules for {{name}}

**English** · [Deutsch](AGENTS.de.md)

The [rules of the family](https://github.com/motom001/basis-app/blob/main/AGENTS.md) hold here: language, commits and pull requests, issues, personal data, CI, operations. This file adds only what is special to {{name}}.

- **What every app has** stays: the work area next to the Workbench (name it as it fits, at least two columns), My account as a window, the picture or initials beside the name, "Report an error" (together with the area "Errors", both or neither) and "About" in the menu under it, the standard areas of the Workbench (hide one in `shared/areas.ts`, do not leave it out) and the search over it, passkeys, the sign-in protection next to the users with all its parts, the setup assistant on the first start (no password or code in the log), the version card that leads to the versions ([rules](https://github.com/motom001/basis-app/blob/main/AGENTS.md#what-every-app-has)).
- **Personas:** [docs/personas.md](docs/personas.md). Every issue names one.
- **The log tells the normal course:** each change and each job in the background writes an `info` entry, single steps `debug`, never secrets or what people wrote ([what belongs in the log](https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.md#what-belongs-in-the-log)).
- **Running it safely:** [docs/run-safely.md](docs/run-safely.md) tells the admin what {{name}} may do, where its data lies and goes, and how to secure it. A change to any of this changes the page too.
- **Check before a pull request:** `npm run check`.
- **Settings** from the environment start with `{{prefix}}_`; none is required (`server/settings.ts`).
- **Versions** count as in the [rules](https://github.com/motom001/basis-app/blob/main/AGENTS.md#releases), by the weekly release pull request (`.github/workflows/release.yml`); nobody raises them by hand. Another way is fine: describe it here.
- **What more than one app needs** goes into basis-app as a package, not into this repository.
