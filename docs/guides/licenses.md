# Licences, SBOM and licence overview

**English** · [Deutsch](licenses.de.md)

Every repository of the family is Apache-2.0. What we take in from others has to fit that, and anyone who
uses our code should be able to see what is in it. These things make sure of it:

| What                       | When                                   | Where                                                                             |
| -------------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| Licence check              | every push and pull request with code  | `node-ci.yml`, job "Licenses", part of `CI / Gate`                                |
| Licence overview           | the same run; with every release       | job summary of "Licenses"; `<package>.licenses.md` on the GitHub release          |
| Software bill of materials | with every release; every pushed image | `<package>.sbom.cdx.json` and `.sbom.spdx.json` on the release; image attestation |

## The rule

What decides is where a licence stands: inside our own code, or as a program of its own beside it. That follows from
its kind:

| Kind                 | Licences                                                                                                   | What it asks for                                                                    | With us                                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Permissive**       | Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause, ISC, Zlib, CC0-1.0, CC-BY, OFL-1.1 for fonts and similar ones | Keep the notices                                                                    | **Allowed** everywhere, also inside our own code; the notices go along                        |
| **Weak copyleft**    | LGPL, MPL-2.0, EPL, CDDL                                                                                   | Whoever changes the part passes its source on under the same licence                | **Only beside it:** as a separate program or library of the system in an image, with a reason |
| **Strong copyleft**  | GPL                                                                                                        | Whatever is built from it falls under the GPL as a whole; the source goes along     | **Only beside it,** the same                                                                  |
| **Never**            | AGPL, SSPL, BUSL, Elastic, Commons Clause, CC licences with NC or ND                                       | Source even for use over the network, or no free use, for example none in a company | Not at all in what we pass on                                                                 |
| **No licence given** |                                                                                                            | Nobody may simply pass it on                                                        | Somebody has to look at it first                                                              |

An unchanged npm package under MPL-2.0 is fine inside an app too, because that licence works file by file. A licence
the rule does not know has to be looked at first as well.

BSD-4-Clause and BSD-3-Clause-Attribution are permissive, but ask for the authors to be named in advertising or beside
the notice too. So they do not go into our own code and stand only beside it.

### Why we decided so

- **Whoever uses our apps takes no risk,** at home or in a company. So our own code stays Apache-2.0, and only
  permissive licences go into it.
- **GPL does not go into our code.** The Free Software Foundation holds GPL-2.0 and Apache-2.0 to be
  [incompatible](https://apache.org/licenses/GPL-compatibility).
- **Beside it, GPL is fine.** BusyBox or the package manager of Alpine run as programs of their own and do not change
  the licence of the app. Whoever passes the image on also passes these parts on, with their licences.
- **We accept it on purpose instead of avoiding it.** We tried images without Alpine, and they hold GPL or LGPL parts
  too. The duties start with the first part, so three or twelve make no difference in kind. Instead we keep licence
  texts and source in one place for all apps.
- **Every exception has a reason,** so that none gets in unnoticed. Why the common base holds its parts is written down
  once for every app in `packages/licenses/src/base.ts`.

What is in each app, under which licence and why, with its software list to download, shows
[licenses.basis-app.de](https://licenses.basis-app.de/en/). A new app comes onto it with one line in `site/apps.mjs` of
[basis-app-licenses](https://github.com/motom001/basis-app-licenses).

This is a decision of the project, not legal advice. Rule, reasons and tools are the package
[`@basis-app/licenses`](../../packages/licenses/README.md).

## Licence check

`scripts/licenses.mjs` reads `package-lock.json` (nothing has to be installed) and checks **every** package in
it, runtime and build alike, against the licences that fit Apache-2.0. An SPDX expression passes when the
list satisfies it: `MIT OR GPL-3.0-only` passes, `MIT AND GPL-3.0-only` does not. A package without a
declared licence fails.

| Licence                                                                | Why it fits                                                                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Apache-2.0                                                             | Our own licence                                                                                                                |
| MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, Zlib | Permissive; keep the copyright notice                                                                                          |
| CC0-1.0, Unlicense                                                     | Public domain                                                                                                                  |
| Python-2.0, PSF-2.0                                                    | Permissive (a few JavaScript ports of Python code, for example `argparse`)                                                     |
| CC-BY-3.0, CC-BY-4.0                                                   | Data only (for example browser tables); attribution                                                                            |
| MPL-2.0                                                                | Weak copyleft per file: fine as an unmodified dependency. Changing its files would mean publishing those changes under MPL-2.0 |

The list is the same as DomusVox's. Anything else (GPL, LGPL, AGPL, SSPL, "SEE LICENSE IN …", none) fails the
gate until someone has looked at it. If a package really is fine, it goes into
`.github/license-exceptions.json`, with the licence it declares and a reason:

```json
[
  {
    "package": "some-package@1.2.3",
    "license": "LicenseRef-Custom",
    "reason": "Only used by the test runner, never shipped; licence text read on 2026-12-13"
  }
]
```

`package` is a name or `name@version`. When the declared licence changes, the exception no longer matches and
the check fails again; an exception that is no longer needed is reported, so it can be removed.

An app needs nothing for this: `node-ci.yml` runs the check. Inputs: `license-check` (default `true`),
`license-allow` (comma-separated SPDX ids, default the list above) and `license-exceptions` (default
`.github/license-exceptions.json`). The check comes from the commit of basis-app the app has pinned.

Locally: `node scripts/licenses.mjs` (in an app: `node ../basis-app/scripts/licenses.mjs`).

## Bundled code

Some packages copy other packages into their own files when they are built. The lockfile does not show
those, so neither the licence check nor `npm audit` would see them. They are listed in
`.github/license-bundled.json`, each with the carrying package and its version (`in`), and the bundled
package, version and licence:

```json
[
  {
    "in": "@modelcontextprotocol/server@2.5.0",
    "package": "ajv",
    "version": "8.18.0",
    "license": "MIT"
  }
]
```

The check treats them like any other package, and the overview lists them with "(bundled)" for the modules
that ship their carrier. When the carrier moves to another version, the check fails until someone has looked
at what the new version bundles and updated the list. To find out what a package bundles, look for
`node_modules/.pnpm/<name>@<version>` or similar source paths in its `dist` files and source maps.

## Licence texts in the packages

Every package on npm holds `LICENSE`, a copy of the one at the root of the repository, because the licence asks
for its text to go along. A package that contains the work of others also holds `THIRD-PARTY-NOTICES.txt`, with
name, licence, copyright and source of each:

| Package               | Contains                                                               |
| --------------------- | ---------------------------------------------------------------------- |
| `@basis-app/ui`       | Shapes of the Lucide icons (ISC, parts MIT)                            |
| `@basis-app/packages` | Public Suffix List (MPL-2.0), Lucide icons for the catalogue's website |

Whoever takes over code, icons, fonts or data adds them there in the same pull request. A test
(`scripts/licence-texts.test.mjs`) checks that the texts are there and are packed.

## Licences in an image

`image.yml` looks into the finished image, for amd64: every package of Alpine and every npm package is held against
the rule. What does not fit, or stands there without a reason, is listed in the job summary and as a warning. It is a
hint and never fails the run; `licence-check: false` turns it off.

An app gives reasons for what it adds itself in `.github/image-licenses.json`, in the form of
`license-exceptions.json`:

```json
[
  {
    "package": "poppler-utils",
    "license": "GPL-2.0-or-later",
    "reason": "Makes pictures of PDF pages; started as a program of its own"
  }
]
```

When the package names another licence, the reason no longer counts. AGPL and the others of the last group cannot
be settled with a reason.

## The released image

basis-app builds and checks the base of every app once: `ghcr.io/motom001/basis-app-node`, Node.js 26 on Alpine
(`images/node`). It is upgraded, holds no package manager for Node.js, and lies in one layer, so no replaced version
goes along. The licence texts and a list of its packages are in `/usr/share/licenses`; the sources stay in
[basis-app-licenses](https://github.com/motom001/basis-app-licenses/releases).

Once a day `node-image.yml` looks whether Alpine or Node.js has something new, and only then publishes a new image
after start, known holes and licences are checked. The tag `26` moves along, one such as `26-202701010341` stays.

An app takes it for the last stage of its Dockerfile and leaves out its own `apk upgrade` and the removal of npm. The
build stage stays on `node:26-alpine`, since it needs npm:

```dockerfile
FROM ghcr.io/motom001/basis-app-node:26@sha256:…
```

With the digest, Dependabot (`docker`) brings each new image as a pull request.

## Notices of an app

A build for the browser drops the comments with the licences. The plugin `licenceNotices` of `@basis-app/licenses`
writes them into `third-party-notices.txt` beside the page: name, version, licence, source and licence text of
everything that went into it. `basis-notices` writes the same for the npm packages installed on the server.

The starter has the plugin built in, and `notices` of `AboutDialog` leads to the file.

## Licence overview

`node scripts/licenses.mjs --overview LICENSES.md` writes the overview as Markdown:

- **Licences:** how many packages carry each licence, at runtime and for the build only, and why it fits.
- **Modules:** for each workspace (each package or app), how many packages it ships at runtime and under which
  licences.
- **Packages by licence:** every package with version, runtime or build, which package requires it, and which
  module needs it through which of its direct dependencies.

`--module <name>` limits it to what one module ships at runtime; that version is attached to each release.

## Software bill of materials

- **npm packages of basis-app:** each GitHub release gets `<package>.sbom.cdx.json` (CycloneDX) and
  `<package>.sbom.spdx.json` (SPDX), made by `npm sbom` from the lockfile, runtime dependencies only
  (`release.yml`).
- **Container images** (`image.yml`, for example CustosHome): every pushed image carries an SPDX SBOM of
  every npm and OS package in it and its build provenance as attestations:

  ```sh
  docker buildx imagetools inspect ghcr.io/motom001/custoshome:next --format "{{ json .SBOM }}"
  ```

## Looked at

| Package                            | Declared                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json-schema-typed`                | 8.0.2: BSD-2-Clause (package.json and LICENSE.md agree)                            | Fits. It looked unclear for two reasons: npm shows BSD-3-Clause for the newest version 9.0.0, and the licence file also names the IETF Trust as holder of the JSON Schema descriptions in its comments; those are unchanged excerpts with attribution, which the IETF Trust Legal Provisions (section 3.c) allow. Only its TypeScript types are used, so none of its code runs. `@modelcontextprotocol/server` 2.x bundles these types into its own `.d.ts` files (listed as bundled); the 1.x SDK that installed it as a package is only a dev dependency now, for the test with an older client. |
| `@modelcontextprotocol/server` 2.x | Apache-2.0, with MIT for code whose authors have not yet agreed to the relicensing | Fits. Replaced the 1.x SDK at runtime, which dropped about 90 packages (Express and its dependencies) from `@basis-app/server`. Bundles ajv, ajv-formats, @cfworker/json-schema, content-type, fast-deep-equal, json-schema-traverse (MIT), fast-uri (BSD-3-Clause) and the types of json-schema-typed; their licence texts are not in the package, the overview lists them.                                                                                                                                                                                                                       |
