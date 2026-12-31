# Licences, SBOM and licence overview

**English** · [Deutsch](licenses.de.md)

Every repository of the family is Apache-2.0. What we take in from others has to fit that, and anyone who
uses our code should be able to see what is in it. Three things make sure of it:

| What                       | When                                   | Where                                                                             |
| -------------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| Licence check              | every push and pull request with code  | `node-ci.yml`, job "Licenses", part of `CI / Gate`                                |
| Licence overview           | the same run; with every release       | job summary of "Licenses"; `<package>.licenses.md` on the GitHub release          |
| Software bill of materials | with every release; every pushed image | `<package>.sbom.cdx.json` and `.sbom.spdx.json` on the release; image attestation |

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
`.github/license-exceptions.json`). The check is taken from basis-app's `main`.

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
